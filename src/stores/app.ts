// Pinia store：UI 与核心层的桥梁。所有页面通过它读写数据，不直接碰 core。
//
// 多端（方案 §4 C1-15~C1-18）：三端平等，每端都持同一份身份。
//  - deviceList  = 本号设备清单（含已移出项，status 显示灰字「已移出」）
//  - deviceRemoved = 本机被移出（软下线）：只显示顶部提示条，不全屏锁死
//  - syncReady / lastSyncAt = 同步通道状态，UI 可据此提示「正在同步…」
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Message, Contact, Group, Profile, FriendRequest, DeviceInfo } from '../core/types'
import { EVENT_KIND } from '../core/types'
import * as db from '../core/db'
import * as identity from '../core/identity'
import * as chat from '../core/chat'
import * as contacts from '../core/contacts'
import { relay } from '../core/relay'
import { parseCard, makeMyCard } from '../core/friend'
import * as friendReq from '../core/friend-request'
import * as device from '../core/device'
import * as ncnum from '../core/nc-number'
import * as biometric from '../core/biometric'
import * as direct from '../core/direct'
import * as sync from '../core/sync'
import * as handoff from '../core/handoff'
import type { HandoffClaim, HandoffMeta } from '../core/handoff'
import { saveAndPublishProfile } from '../core/identity'
import { publishBackup, restoreBackupFromRelay } from '../core/backup'
import { RELAY_PRESETS, defaultRelays, hasDomesticRelay, nextRelay, relayPoolGap, mirrorPoolGap } from '../core/config'
import { phraseToBytes, bytesToPhrase } from '../core/mnemonic'
import { deriveIdentity, fromHex } from '../core/crypto'

// ---- 本地偏好（localStorage，读写全程容错，无存储环境静默降级） ----
const FONT_SCALE_KEY = 'nochat_font_scale'
const NC_NAME_KEY = 'nochat_nc_name'

export type FontScalePref = 'small' | 'normal' | 'large'
/** 三档档位 → CSS 变量值；theme.css 已用 --font-scale 缩放整站字号。 */
export const FONT_SCALE_VALUES: Record<FontScalePref, string> = {
  small: '0.9',
  normal: '1',
  large: '1.15'
}

function readLocal(key: string): string {
  try { return typeof localStorage !== 'undefined' ? (localStorage.getItem(key) || '') : '' } catch { return '' }
}
function writeLocal(key: string, value: string): void {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(key, value) } catch { /* 无存储环境忽略 */ }
}
function removeLocal(key: string): void {
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(key) } catch { /* 忽略 */ }
}
function normalizeFontScale(raw: string): FontScalePref {
  return raw === 'small' || raw === 'large' ? raw : 'normal'
}

export const useAppStore = defineStore('app', () => {
  const ready = ref(false)
  const myPub = ref('')
  const recoveryConfirmed = ref(false)
  const messages = ref<Message[]>([])
  const contactList = ref<Contact[]>([])
  const groupList = ref<Group[]>([])
  const activeConv = ref('')
  const unread = ref<Record<string, number>>({})
  const requests = ref<FriendRequest[]>([])
  /** 本号设备清单（三端平等；含已移出项） */
  const deviceList = ref<DeviceInfo[]>([])
  /** 本机 deviceId（"我的设备"列表里标"本机"用） */
  const deviceMe = ref('')
  /** 本机已被移出（软下线）：只显示顶部提示条 */
  const deviceRemoved = ref(false)
  /** 同步通道就绪（首发 snapshot 之后 true） */
  const syncReady = ref(false)
  /** 最近一次应用同步包的时间戳（0=从未） */
  const lastSyncAt = ref(0)
  const faceEnabled = ref(false)
  const faceAvailable = ref(false)
  const myNC = ref('')
  /** 退出登录的原因：自己点的 / 被移出的（UI 文案不同） */
  const logoutReason = ref<'self' | 'removed'>('self')
  /** 界面已锁（A-3：锁界面 ≠ 删数据）。锁着的时候数据一条不动，身份还在本机。 */
  const locked = ref(false)
  /** 本机数据已被用户手动清空（唯一删数据入口跑过一次）。 */
  const cleared = ref(false)
  /** 字体大小偏好：只存档位，实际缩放由 documentElement 上的 --font-scale 承担。 */
  const fontScale = ref<FontScalePref>(normalizeFontScale(readLocal(FONT_SCALE_KEY)))

  /** 把当前档位应用到根节点；App.vue 启动时经 store.init() 调用即可，无需改 App.vue。 */
  function applyFontScale() {
    if (typeof document === 'undefined') return
    document.documentElement.style.setProperty('--font-scale', FONT_SCALE_VALUES[fontScale.value])
  }
  function setFontScale(v: FontScalePref) {
    fontScale.value = normalizeFontScale(v)
    writeLocal(FONT_SCALE_KEY, fontScale.value)
    applyFontScale()
  }

  const identityError = ref('')

  async function init() {
    identityError.value = ''
    applyFontScale()
    // 冷启动先恢复锁状态：刷新页面不能把锁"刷没"（A-3 只锁界面，但锁必须真的锁住）
    try { locked.value = sessionStorage.getItem('nochat_locked') === '1' } catch { /* 无 sessionStorage 环境忽略 */ }
    try { await db.runMigrations() } catch { /* 迁移失败不拦截启动，UI 有字段兜底 */ }
    try { await db.purgeLegacyControlKeys() } catch { /* 旧控制密钥清理失败不影响使用 */ }
    let id
    try {
      id = await db.getIdentity()
    } catch (e) {
      // 种子完整性校验失败：身份被篡改，绝不能用假身份继续。给出中文指引，让用户恢复。
      identityError.value = '本机的身份信息好像不对劲，可能被改动过。请用身份码找回，或在另一台设备上把这台设备添加进来。'
      ready.value = true
      return
    }
    if (id) {
      myPub.value = id.edPubHex
      recoveryConfirmed.value = id.recoveryConfirmed
      // NC号刷新后回显：号码本身可由「名字 + 身份公钥」确定性重建，本地只存名字。
      const savedNcName = readLocal(NC_NAME_KEY)
      if (savedNcName && /^[A-Za-z0-9]{2,16}$/.test(savedNcName)) {
        myNC.value = ncnum.makeNCNumber(savedNcName, myPub.value)
      }
    }
    await refresh()
    if (id) configureRelay()
    if (id) {
      const me = await device.initMyDevice()
      deviceMe.value = me.id
      deviceRemoved.value = await device.amIRemoved()
      faceEnabled.value = biometric.biometricEnabled()
      faceAvailable.value = await biometric.biometricAvailable()
      lastSyncAt.value = await db.getLastSyncAt()
      await refresh()
    }
    ready.value = true
  }

  function configureRelay() {
    db.listRelays().then(rs => relay.configure(myPub.value, rs, contactList.value.map(c => c.pubkey)))
  }

  // 国内可达（02 篇 §8.4 / 05 篇 §7.9）：「设置 → 转话站」页要展示的默认池与体检结果。
  // 视图不许 import core，所以这几项由 store 出。
  /** 默认转话站池（境内优先，已启用项 ≥3）。 */
  function relayPool() { return defaultRelays() }
  /** 默认池里是否已有可用的境内/近场路由；分布式可达，与 ICP 无关。 */
  function domesticRelayReady() { return hasDomesticRelay() }
  /** 当前节点挂了换下一个（不重复、不返回自己）。 */
  function failoverRelay(currentUrl: string, tried: string[] = []) { return nextRelay(currentUrl, tried) }
  /** 全部预置条目（含未上线的境内占位，UI 灰显用）。 */
  function relayPresets() { return RELAY_PRESETS }
  /** 发版体检：默认池还差什么（空数组 = 达标）。分布式口径只查路由冗余，不设 ICP 门槛。 */
  function relayGaps() { return relayPoolGap() }
  /** 镜像侧体检：≥3 入口、≥2 境内可达。 */
  function mirrorGaps() { return mirrorPoolGap() }

  async function refresh() {
    contactList.value = await db.listContacts()
    groupList.value = await db.listGroups()
    requests.value = await db.listRequests()
    deviceList.value = await device.pairedDevices()
  }

  async function loadMessages(convId: string) {
    activeConv.value = convId
    messages.value = await chat.listMessages(convId)
    unread.value[convId] = 0
  }

  /** 同步包应用后的收尾：刷新列表、记录时间、通知 UI（window 事件，UI 可选用）。 */
  async function afterSyncApplied(op: string) {
    lastSyncAt.value = Date.now()
    await refresh()
    try {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('nochat:sync-applied', { detail: { op, at: lastSyncAt.value } }))
      }
    } catch { /* 无 window 环境忽略 */ }
  }

  // 中继事件统一入口，由 App.vue 注册一次
  function startListening() {
    relay.onEvent(async ev => {
      // 好友请求/通过：先拦下来走握手流程，不进消息管道
      if (ev.kind === EVENT_KIND.FRIEND_REQUEST) {
        const ok = await friendReq.receiveFriendRequest(ev)
        if (ok) { await refresh(); await notifyNewMessage('有人想加你为好友') }
        return
      }
      if (ev.kind === EVENT_KIND.FRIEND_ACCEPT) {
        const ok = await friendReq.receiveFriendAccept(ev)
        if (ok) { await refresh(); configureRelay(); publishBackup(); await notifyNewMessage('对方通过了你的好友请求') }
        return
      }
      // 设备事件：上线广播（互相补快照）/ 被移出（软下线）/ 已废除的 GRANT·ROTATE（忽略）
      if (ev.kind === EVENT_KIND.DEVICE_ANNOUNCE || ev.kind === EVENT_KIND.DEVICE_REVOKE ||
          ev.kind === EVENT_KIND.DEVICE_GRANT || ev.kind === EVENT_KIND.DEVICE_ROTATE) {
        const r = await device.handleDeviceEvent(ev)
        if (r === 'device') await refresh()
        if (r === 'removed') {
          // 软下线：停订阅、停同步，UI 只显示顶部提示条（方案 §6.2）
          deviceRemoved.value = true
          try { relay.closeSubscription('nochat-sub') } catch { /* 未连接忽略 */ }
          await refresh()
        }
        return
      }
      // 同一 WiFi 直连信令
      if (ev.kind === EVENT_KIND.DIRECT_SIGNAL) {
        await direct.handleDirectSignal(ev)
        return
      }
      // 多端同步包：消息副本走 chat.receiveEvent；通讯录/群/设置/设备清单/快照走 sync.receiveSyncPacket
      if (ev.kind === EVENT_KIND.SELF_SYNC) {
        if (ev.pub !== myPub.value) return
        const packet = await sync.openSelfSync(ev)
        if (packet) {
          if (packet.op === 'msg' || packet.op === 'note') {
            const msg = await chat.receiveEvent(ev)
            if (msg) {
              if (msg.convId === activeConv.value) messages.value.push(msg)
              else unread.value[msg.convId] = (unread.value[msg.convId] || 0) + 1
              await afterSyncApplied(packet.op)
            }
            return
          }
          const changed = await sync.receiveSyncPacket(packet)
          syncReady.value = true
          lastSyncAt.value = Date.now()
          if (changed) await afterSyncApplied(packet.op)
          else await refresh()
          return
        }
      }
      const msg = await chat.receiveEvent(ev)
      if (msg) {
        if (msg.convId === activeConv.value) messages.value.push(msg)
        else unread.value[msg.convId] = (unread.value[msg.convId] || 0) + 1
        await notifyNewMessage()
      }
    })
    relay.connect()
    // 连上中继后：补发离线队列 + 发一次全量快照（新设备/离线端借此一次补齐）
    const pump = async () => {
      if (!relay.hasConnection()) return
      try {
        await sync.syncOnOnline()
        syncReady.value = true
      } catch { /* 同步失败不影响聊天 */ }
    }
    void pump()
    setInterval(pump, 60000)
  }

  async function send(convId: string, body: { type: 'text'|'voice'|'image'|'emoji'; text?: string; media?: any }) {
    if (convId === chat.SELF_CONV) {
      const msg = await chat.sendSelfNote(body)
      messages.value.push(msg)
      return msg
    }
    // 中继刚启动可能还没连上，短暂等待，避免首条消息丢失
    for (let i = 0; i < 10 && !relay.hasConnection(); i++) await new Promise(r => setTimeout(r, 200))
    const g = groupList.value.find(x => x.id === convId)
    const msg = g ? await chat.sendGroup(convId, body) : await chat.sendDM(convId, body)
    if (convId === activeConv.value) messages.value.push(msg)
    return msg
  }

  async function myCard(displayName: string) { return makeMyCard(displayName) }

  // 「拨号」：扫码/贴链接后发好友请求，不直接进通讯录，等对方通过。
  async function sendFriendRequest(cardJson: string, greeting = ''): Promise<Profile> {
    const p = await parseCard(cardJson)
    await friendReq.sendFriendRequest(p, greeting)
    return p
  }
  // 「接听」：通过请求，双方互进通讯录。
  async function acceptRequest(pub: string) {
    const ok = await friendReq.acceptRequest(pub)
    if (ok) { await refresh(); configureRelay(); publishBackup() }
    return ok
  }
  async function ignoreRequest(pub: string) { await friendReq.ignoreRequest(pub); await refresh() }

  // ---------- 设备（三端平等，方案 §3.4） ----------
  async function announceDevice() { await device.announceDevice() }
  /** 移出某台设备（任何一端都能做）。成功返回 true。 */
  async function removeDevice(id: string) {
    const ok = await device.revokeDevice(id)
    await refresh()
    return ok
  }
  /** 兼容旧名：移出设备。 */
  async function revokeDevice(id: string) { return removeDevice(id) }
  /** 给设备改名（同步给其他端）。 */
  async function renameDevice(id: string, name: string) {
    await device.renameDevice(id, name)
    await refresh()
  }
  /** 新设备：生成一次性「添加设备」二维码（TTL 180s，不含任何身份信息）。 */
  async function addDeviceClaim(): Promise<HandoffClaim> { return handoff.createClaim() }
  /** 老设备：批准交接（任何一端都能批准）。 */
  async function approveAddDevice(sessionId: string, newXPubB64url: string, phrase: string): Promise<boolean> {
    const ok = await handoff.approveHandoff(sessionId, newXPubB64url, phrase)
    if (ok) await refresh()
    return ok
  }
  /** 新设备：等待老设备批准；cb(phrase, fromPub, meta)。返回 cancel()。 */
  function waitAddDevice(claim: HandoffClaim, cb: (phrase: string, fromPub: string, meta: HandoffMeta) => void): () => void {
    return handoff.waitForHandoff(claim.sessionId, claim.xSeedHex, cb)
  }

  async function enableFace() { const ok = await biometric.enableBiometric(); faceEnabled.value = ok; return ok }
  function disableFace() { biometric.disableBiometric(); faceEnabled.value = false }
  async function unlockFace() { return biometric.unlockWithBiometric() }

  // NC号：设置并公布我的号；别人按号找到我后发请求，通过与否我说了算。
  async function setNCNumber(name: string) {
    const n = await ncnum.publishNCNumber(name)
    myNC.value = n
    // 只存用户选的名字（2-16 位字母数字），完整号码刷新后按身份重建
    const clean = name.trim()
    if (/^[A-Za-z0-9]{2,16}$/.test(clean)) writeLocal(NC_NAME_KEY, clean)
    return n
  }
  async function resolveNCNumber(input: string) { return ncnum.resolveNCNumber(input) }
  async function addByNCNumber(input: string, greeting = '') {
    const r = await ncnum.resolveNCNumber(input)
    if (!r) throw new Error('没找到这个 NC号')
    await friendReq.sendFriendRequest(r.card, greeting)
    return r.card
  }

  // 同一 WiFi 直连（LocalSend 式）：文件走点对点，不经中继、不限大小。
  async function directSendFile(file: Blob & { name?: string }, toDeviceId: string) { return direct.directSend(file, toDeviceId) }
  function onDirectFile(h: (blob: Blob, meta: direct.DirectFile) => void) { direct.onDirectFile(h) }
  function onDirectState(h: (s: string) => void) { direct.onDirectState(h as any) }
  function resetDirect() { direct.reset() }
  const directAvailable = direct.directAvailable()

  async function updateProfile(p: { displayName: string; realName: string; avatar: string; bio: string }) {
    return saveAndPublishProfile(p)
  }

  // ---------------------------------------------------------------------------
  // 锁屏 / 退出 / 清数据 —— A-3 硬红线（02 篇 §3.2 第 11 条 / 04 篇 §7.2）
  //
  //   退出、锁屏、切号、重置：**只锁界面**。身份、通讯录、聊天记录一条都不删，
  //   只把明文从内存里赶出去（S-7.2-1：锁屏时 DOM/内存里不许留明文）。
  //   唯一会删数据的入口是 clearData()，只由 /settings/clear-data 调用。
  // ---------------------------------------------------------------------------

  /** 锁界面：停同步、清内存明文，落一个会话级标记给路由守卫。绝不碰 IndexedDB。 */
  function lockUI(reason: 'self' | 'removed' = 'self') {
    try { relay.disconnect() } catch { /* 未连接时忽略 */ }
    logoutReason.value = reason
    locked.value = true
    // 内存里的明文全部丢掉（锁屏期间 DOM 里不许出现任何会话内容）
    messages.value = []
    contactList.value = []
    groupList.value = []
    requests.value = []
    deviceList.value = []
    activeConv.value = ''
    unread.value = {}
    syncReady.value = false
    try {
      sessionStorage.setItem('nochat_locked', '1')
      // 锁上以后必须重新验证，不能沿用本次会话的刷脸豁免
      sessionStorage.removeItem('nochat_face_bypass')
    } catch { /* 无 sessionStorage 环境忽略 */ }
  }

  /** 退出登录：A-3 —— 只锁界面，保留记录与身份。 */
  async function logout(reason: 'self' | 'removed' = 'self') {
    lockUI(reason)
  }

  /** 锁屏（PC 离开工位自动锁 / 手动锁）。与 logout 同义，命名更贴语义。 */
  function lockNow(reason: 'self' | 'removed' = 'self') {
    lockUI(reason)
  }

  /** 解锁成功：撤掉锁标记，把数据重新读回内存。 */
  async function markUnlocked() {
    locked.value = false
    try { sessionStorage.removeItem('nochat_locked') } catch { /* 忽略 */ }
    try {
      await refresh()
      if (myPub.value) configureRelay()
    } catch { /* 读回失败不阻断解锁，页面自己会重试 */ }
  }

  /**
   * 用身份码解锁（04 篇 S-7.5-1）：只比对派生出的公钥，**绝不比对种子明文**。
   * 返回 true = 是本号的码，已解锁。
   */
  async function unlockByPhrase(input: string): Promise<boolean> {
    const want = myPub.value
    if (!want) return false
    let seed: Uint8Array
    try { seed = phraseToBytes(input) } catch { return false }
    try {
      const keys = await deriveIdentity(seed)
      if (keys.edPubHex !== want) return false
    } catch {
      return false
    } finally {
      seed.fill(0) // S-7.5-2：比对完立刻抹掉临时种子
    }
    await markUnlocked()
    return true
  }

  /** 取本机 12 词身份码（只在已验证的页面临时显示，离开即丢）。 */
  async function revealPhrase(): Promise<string> {
    const id = await db.getIdentity()
    if (!id) throw new Error('本机还没有身份')
    return bytesToPhrase(fromHex(id.seedHex))
  }

  /**
   * 唯一会删数据的动作（A-3）：清本机全部数据并回到首次启动状态。
   * 调用方（ClearDataView）必须先让用户抄下 12 词身份码 + 二次确认。
   */
  async function clearData() {
    try { relay.disconnect() } catch { /* 未连接时忽略 */ }
    await db.clearAll()
    sync._resetSyncQueue()
    sync.resetDeviceIdCache()
    myPub.value = ''
    recoveryConfirmed.value = false
    messages.value = []
    contactList.value = []
    groupList.value = []
    activeConv.value = ''
    unread.value = {}
    requests.value = []
    deviceList.value = []
    deviceMe.value = ''
    deviceRemoved.value = false
    syncReady.value = false
    lastSyncAt.value = 0
    faceEnabled.value = false
    faceAvailable.value = false
    myNC.value = ''
    removeLocal(NC_NAME_KEY)
    locked.value = false
    cleared.value = true
    // 会话级标记也要清：否则清完重新建号会跳过刷脸门 / 显示上一个号的身份码
    try {
      sessionStorage.removeItem('nochat_locked')
      sessionStorage.removeItem('nochat_face_bypass')
      sessionStorage.removeItem('nochat_pending_phrase')
      sessionStorage.removeItem('nochat_pair_notice')
    } catch { /* 无 sessionStorage 环境忽略 */ }
    ready.value = false
  }

  async function createGroup() { const id = await chat.createGroup(); await refresh(); publishBackup(); return id }
  async function invite(groupId: string, pubkey: string) { await chat.inviteToGroup(groupId, pubkey); await refresh(); publishBackup() }
  async function kick(groupId: string, pubkey: string) { const ok = await chat.kickFromGroup(groupId, pubkey); await refresh(); publishBackup(); return ok }
  async function renameGroup(groupId: string, name: string) { await chat.renameGroup(groupId, name); await refresh(); publishBackup() }
  async function setGroupAnnouncement(groupId: string, text: string) { await chat.setGroupAnnouncement(groupId, text); await refresh(); publishBackup() }
  async function leaveGroup(groupId: string) { await chat.leaveGroup(groupId); await refresh(); publishBackup() }
  async function rotateGroupKey(groupId: string) { const ok = await chat.rotateGroupKey(groupId); return ok }
  async function setRemark(pubkey: string, remark: string) { await contacts.setRemark(pubkey, remark); await refresh(); publishBackup() }
  async function removeFriend(pubkey: string) { await contacts.removeContact(pubkey); await refresh(); publishBackup() }

  // 恢复流程里调用：从中继取回自备份的通讯录/群。
  async function restoreBackup() {
    const res = await restoreBackupFromRelay()
    if (res) await refresh()
    return res
  }

  async function requestNotifyPermission(): Promise<boolean> {
    if (typeof Notification === 'undefined') return false
    if (Notification.permission === 'granted') return true
    if (Notification.permission === 'denied') return false
    try { return (await Notification.requestPermission()) === 'granted' } catch { return false }
  }

  async function notifyNewMessage(body = '你有新消息') {
    // 用 Service Worker 发通知：点通知能跳回应用（new Notification 在部分 PWA 里点了没反应）。
    // 提醒只带文字不带内容——内容始终只在本机，不经过任何推送服务。
    try {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready.catch(() => null)
        if (reg) {
          await reg.showNotification('NoChat', {
            body, tag: 'nochat-msg', icon: './nc-round-v5.png', badge: './nc-round-v5.png',
            data: { url: location.href.split('#')[0] }
          } as NotificationOptions)
          return
        }
      }
      // 没有 SW（离线种子 file://）时退回普通通知
      new Notification('NoChat', { body })
    } catch { /* ignore */ }
  }

  return {
    ready, myPub, recoveryConfirmed, messages, contactList, groupList, activeConv, unread, requests,
    deviceList, deviceMe, deviceRemoved, syncReady, lastSyncAt, logoutReason,
    // A-3：locked = 只锁了界面；cleared = 用户真的清过数据（两者语义不同，UI 别混用）
    locked, cleared,
    // 兼容期别名：devices 与 deviceList 指向同一个 ref，旧 .vue 不会崩
    devices: deviceList,
    faceEnabled, faceAvailable, myNC, identityError,
    fontScale, setFontScale, applyFontScale,
    init, refresh, loadMessages, startListening, send, myCard,
    sendFriendRequest, acceptRequest, ignoreRequest,
    announceDevice, removeDevice, revokeDevice, renameDevice,
    addDeviceClaim, approveAddDevice, waitAddDevice,
    enableFace, disableFace, unlockFace,
    setNCNumber, resolveNCNumber, addByNCNumber,
    directSendFile, onDirectFile, onDirectState, resetDirect, directAvailable,
    updateProfile, logout, createGroup, invite, kick, setRemark, removeFriend,
    lockNow, markUnlocked, unlockByPhrase, revealPhrase, clearData,
    renameGroup, setGroupAnnouncement, leaveGroup, rotateGroupKey,
    requestNotifyPermission, restoreBackup,
    configureRelay,
    relayPool, domesticRelayReady, failoverRelay, relayPresets, relayGaps, mirrorGaps,
    SELF_CONV: chat.SELF_CONV
  }
})
