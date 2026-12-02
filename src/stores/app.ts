// Pinia store：UI 与核心层的桥梁。所有页面通过它读写数据，不直接碰 core。
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Message, Contact, Group, Profile, FriendRequest } from '../core/types'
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
import type { DeviceInfo } from '../core/types'
import { saveAndPublishProfile } from '../core/identity'
import { publishBackup, restoreBackupFromRelay } from '../core/backup'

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
  const devices = ref<DeviceInfo[]>([])
  const revoked = ref(false)
  const isMain = ref(false)
  const faceEnabled = ref(false)
  const faceAvailable = ref(false)
  const myNC = ref('')

  const identityError = ref('')

  async function init() {
    identityError.value = ''
    try { await db.runMigrations() } catch { /* 迁移失败不拦截启动，UI 有字段兜底 */ }
    let id
    try {
      id = await db.getIdentity()
    } catch (e) {
      // 种子完整性校验失败：身份被篡改，绝不能用假身份继续。给出中文指引，让用户恢复。
      identityError.value = '本机身份数据校验失败，可能已损坏或被改动。请用恢复码找回身份，或添加设备重新配对。'
      ready.value = true
      return
    }
    if (id) {
      myPub.value = id.edPubHex
      recoveryConfirmed.value = id.recoveryConfirmed
    }
    await refresh()
    if (id) configureRelay()
    if (id) {
      await device.initMyDevice()
      isMain.value = await device.iAmMain()
      revoked.value = await device.amIRevoked()
      faceEnabled.value = biometric.biometricEnabled()
      faceAvailable.value = await biometric.biometricAvailable()
    }
    ready.value = true
  }

  function configureRelay() {
    db.listRelays().then(rs => relay.configure(myPub.value, rs, contactList.value.map(c => c.pubkey)))
  }

  async function refresh() {
    contactList.value = await db.listContacts()
    groupList.value = await db.listGroups()
    requests.value = await db.listRequests()
    devices.value = await device.pairedDevices()
  }

  async function loadMessages(convId: string) {
    activeConv.value = convId
    messages.value = await chat.listMessages(convId)
    unread.value[convId] = 0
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
      // 设备控制：撤销/授权/上线广播/控制权转移
      if (ev.kind === EVENT_KIND.DEVICE_ANNOUNCE || ev.kind === EVENT_KIND.DEVICE_REVOKE ||
          ev.kind === EVENT_KIND.DEVICE_GRANT || ev.kind === EVENT_KIND.DEVICE_ROTATE) {
        const r = await device.handleDeviceEvent(ev)
        if (r) {
          await refresh()
          if (r === 'revoked') revoked.value = true
          if (r === 'granted') { revoked.value = false; await notifyNewMessage('已在这台设备重新上线') }
        }
        return
      }
      // 同一 WiFi 直连信令
      if (ev.kind === EVENT_KIND.DIRECT_SIGNAL) {
        await direct.handleDirectSignal(ev)
        return
      }
      const msg = await chat.receiveEvent(ev)
      if (msg) {
        if (msg.convId === activeConv.value) messages.value.push(msg)
        else unread.value[msg.convId] = (unread.value[msg.convId] || 0) + 1
        await notifyNewMessage()
      }
    })
    relay.connect()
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

  // 设备控制（手机=主设备）
  async function announceDevice() { await device.announceDevice() }
  async function revokeDevice(id: string) { const ok = await device.revokeDevice(id); await refresh(); return ok }
  async function myLoginCode() { return device.myLoginCode() }
  async function grantLogin(id: string, nonce: string) { return device.grantLogin(id, nonce) }
  async function takeControl() { await device.takeControl(); isMain.value = true }
  async function trustControlPub(pub: string) { await device.trustControlPub(pub) }
  async function becomeSecondary(pub: string) { await device.becomeSecondary(pub); isMain.value = false }
  async function myControlPub() { return device.myControlPub() }
  async function enableFace() { const ok = await biometric.enableBiometric(); faceEnabled.value = ok; return ok }
  function disableFace() { biometric.disableBiometric(); faceEnabled.value = false }
  async function unlockFace() { return biometric.unlockWithBiometric() }

  // NC号：设置并公布我的号；别人按号找到我后发请求，通过与否我说了算。
  async function setNCNumber(name: string) { const n = await ncnum.publishNCNumber(name); myNC.value = n; return n }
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

  // 退出登录：清空本机所有数据（身份、通讯录、消息），回到首次启动欢迎页
  async function logout() {
    try { relay.disconnect() } catch { /* 未连接时忽略 */ }
    await db.clearAll()
    myPub.value = ''
    recoveryConfirmed.value = false
    messages.value = []
    contactList.value = []
    groupList.value = []
    activeConv.value = ''
    unread.value = {}
    requests.value = []
    devices.value = []
    revoked.value = false
    isMain.value = false
    faceEnabled.value = false
    faceAvailable.value = false
    myNC.value = ''
    // 会话级标记也要清：否则退出后重新建号会跳过刷脸门 / 显示上一个号的恢复码
    try {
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
    devices, revoked, isMain, faceEnabled, faceAvailable, myNC, identityError,
    init, refresh, loadMessages, startListening, send, myCard,
    sendFriendRequest, acceptRequest, ignoreRequest,
    announceDevice, revokeDevice, myLoginCode, grantLogin, takeControl, trustControlPub, becomeSecondary, myControlPub,
    enableFace, disableFace, unlockFace,
    setNCNumber, resolveNCNumber, addByNCNumber,
    directSendFile, onDirectFile, onDirectState, resetDirect, directAvailable,
    updateProfile, logout, createGroup, invite, kick, setRemark, removeFriend,
    renameGroup, setGroupAnnouncement, leaveGroup, rotateGroupKey,
    requestNotifyPermission, restoreBackup,
    configureRelay,
    SELF_CONV: chat.SELF_CONV
  }
})
