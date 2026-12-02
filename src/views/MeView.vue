<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, onActivated } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { listRelays, putRelay, getProfile, getMsgBackupEnabled, setMsgBackupEnabled } from '../core/db'
import { checkUpdate, VERSION, type UpdateInfo } from '../core/update'
import { probeNetworkVersion } from '../core/version-beacon'
import type { RelayConfig, DeviceInfo } from '../core/types'
import { getInstallState, subscribeInstall, doInstall } from '../core/install'
import { getIdentity } from '../core/db'
import { fromHex } from '../core/crypto'
import { bytesToPhrase } from '../core/mnemonic'
import { pairingUrl } from '../core/config'
import { makeNCNumber } from '../core/nc-number'
import { devicePairingQr } from '../core/device-pairing'
import { relay } from '../core/relay'
import * as biometric from '../core/biometric'
import { getThemePref, setThemePref, type ThemePref } from '../core/theme'
import QRCode from 'qrcode'

const store = useAppStore()
const router = useRouter()
const relays = ref<RelayConfig[]>([])
const newRelay = ref('')
const relaysOpen = ref(false)
const checking = ref(false)
const updateInfo = ref<UpdateInfo | null>(null)
const toast = ref('')
const aboutOpen = ref(false)
const logoutOpen = ref(false)
const addDevQr = ref('')
const addDevPhrase = ref('')
const addDevBusy = ref(false)
const addDevError = ref('')
const logoutBusy = ref(false)
const recoveryInfoOpen = ref(false)
const myName = ref('')
const myBio = ref('')
const myAvatar = ref('')
const notifyState = ref('')
const pairOpen = ref(false)
const pairQr = ref('')
const pairError = ref('')
const pairBusy = ref(false)
const devicesOpen = ref(false)
const confirmDeviceId = ref('')
const revokeBusy = ref(false)
const faceBusy = ref(false)
const msgBackup = ref(false)
const msgBackupBusy = ref(false)
const themePref = ref<ThemePref>('system')
const themeOptions: { value: ThemePref; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' }
]
function chooseTheme(v: ThemePref) { setThemePref(v); themePref.value = v }
const ncName = ref('')
const ncPreview = ref('')
const ncBusy = ref(false)
const displayNC = computed(() => store.myNC || ncPreview.value)
const relayStatus = ref(relay.getStatus())
const relayCounts = ref(relay.getStatusCounts())
let relayTimer: ReturnType<typeof setInterval> | null = null

function onNCNameInput() {
  if (!store.myNC && store.myPub) ncPreview.value = makeNCNumber(ncName.value.trim() || '我', store.myPub)
}

async function setMyNC() {
  const name = ncName.value.trim()
  if (!/^[A-Za-z0-9]{2,16}$/.test(name)) { flash('名字请用 2-16 位字母或数字'); return }
  ncBusy.value = true
  try {
    const number = await store.setNCNumber(name)
    ncPreview.value = number
    flash('我的 NC号已设置')
  } catch (e) {
    flash(e instanceof Error ? e.message : '没能公布出去，请检查网络或转话站')
  } finally { ncBusy.value = false }
}

async function copyNC() {
  if (!displayNC.value) return
  try { await navigator.clipboard.writeText(displayNC.value); flash('NC号已复制') }
  catch { flash('复制没成功，请手动复制') }
}

async function doLogout() {
  logoutBusy.value = true
  try {
    await store.logout()
    logoutOpen.value = false
    router.replace('/')
  } catch { flash('退出没成功，再试一次') }
  finally { logoutBusy.value = false }
}

async function openDevices() {
  devicesOpen.value = true
  confirmDeviceId.value = ''
  await store.refresh()
}

async function doRevoke(d: DeviceInfo) {
  if (confirmDeviceId.value !== d.id) { confirmDeviceId.value = d.id; return }
  revokeBusy.value = true
  try {
    const ok = await store.revokeDevice(d.id)
    if (ok) { flash('已把这台设备移出'); confirmDeviceId.value = '' }
    else flash('没能把设备移出，稍后再试')
  } finally { revokeBusy.value = false }
}

async function toggleFace(e: Event) {
  const on = (e.target as HTMLInputElement).checked
  faceBusy.value = true
  try {
    if (on) {
      const ok = await store.enableFace()
      flash(ok ? '刷脸进入已开启' : '没能用上刷脸，稍后再试')
    } else {
      store.disableFace()
      flash('刷脸进入已关闭')
    }
  } finally { faceBusy.value = false }
}

async function toggleMsgBackup(e: Event) {
  const on = (e.target as HTMLInputElement).checked
  msgBackupBusy.value = true
  try {
    await setMsgBackupEnabled(on)
    msgBackup.value = on
    flash(on ? '聊天记录自备份已开启，之后换设备能带回聊天' : '聊天记录自备份已关闭')
  } finally { msgBackupBusy.value = false }
}

function deviceTime(ts: number) {
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

async function openPair() {
  // 老板决策：展示恢复码前，开了刷脸的设备要刷一次脸确认是本人（脸只做门禁，不派生密钥）。
  // 没开刷脸的设备照常显示，避免把自己锁死。
  if (store.faceEnabled) {
    const ok = await biometric.unlockWithBiometric()
    if (!ok) { flash('刷脸没通过，恢复码不显示'); return }
  }
  // 出二维码：另一台设备扫一下，同一身份继续用（不带聊天记录）
  pairOpen.value = true
  addDevError.value = ''
  addDevQr.value = ''
  addDevPhrase.value = ''
  addDevBusy.value = true
  try {
    const { url, phrase } = await devicePairingQr()
    addDevQr.value = await QRCode.toDataURL(url, { width: 220, margin: 1, color: { dark: '#2E3A8C', light: '#FFFFFF' } })
    addDevPhrase.value = phrase
  } catch (e) {
    addDevError.value = e instanceof Error ? e.message : '没能生成配对码，稍后再试'
  } finally { addDevBusy.value = false }
}

async function copyAddDevPhrase() {
  if (!addDevPhrase.value) return
  try { await navigator.clipboard.writeText(addDevPhrase.value); flash('恢复码已复制') }
  catch { flash('复制没成功，请手动抄写') }
}

function refreshNotifyState() {
  if (typeof Notification === 'undefined') { notifyState.value = '这个浏览器不支持消息提醒'; return }
  notifyState.value = Notification.permission === 'granted' ? '打开应用时有新消息提醒'
    : Notification.permission === 'denied' ? '浏览器里已关闭' : '开启后，打开应用时能收到新消息提醒'
}

async function enableNotify() {
  // 浏览器要求用户手势触发；点了立刻给反馈，避免"没反应"的错觉
  if (typeof Notification === 'undefined') {
    flash('这个浏览器不支持消息提醒，换 Chrome / Edge 或手机浏览器试试')
    return
  }
  if (Notification.permission === 'denied') {
    flash('浏览器里已关闭提醒，请到浏览器设置 → 通知里打开 NoChat')
    return
  }
  if (Notification.permission === 'granted') {
    flash('消息提醒已经开着')
    return
  }
  notifyState.value = '正在申请提醒权限…'
  try {
    const ok = await store.requestNotifyPermission()
    refreshNotifyState()
    flash(ok ? '消息提醒已开启' : '没拿到提醒权限，可在浏览器设置里打开')
  } catch {
    refreshNotifyState()
    flash('提醒权限申请失败，可在浏览器设置里手动打开')
  }
}

// ---- PWA 安装（事件由 App.vue 全局捕获，这里读取状态） ----
const canInstall = ref(getInstallState().prompt !== null)
const installed = ref(getInstallState().installed)
const installBusy = ref(false)
let unsubInstall: (() => void) | null = null

async function installApp() {
  installBusy.value = true
  const outcome = await doInstall()
  installBusy.value = false
  if (outcome === 'accepted') flash('正在装到桌面')
  else if (outcome === 'none') flash('这个浏览器暂时装不了，用下方方法就好')
}

function flash(msg: string) { toast.value = msg; setTimeout(() => (toast.value = ''), 3000) }

async function loadRelays() {
  relays.value = await listRelays()
}

async function addRelay() {
  const url = newRelay.value.trim()
  if (!/^wss?:\/\/\S+$/.test(url)) { flash('请填写有效的转话地址（wss 开头）'); return }
  await putRelay({ url, enabled: true })
  newRelay.value = ''
  await loadRelays()
  store.configureRelay()
  flash('已添加转话站')
}

async function toggleRelay(r: RelayConfig) {
  await putRelay({ ...r, enabled: !r.enabled })
  await loadRelays()
  store.configureRelay()
}

async function doCheck() {
  checking.value = true
  // 1) 先看站点自带的版本清单（能联网时最快）
  updateInfo.value = await checkUpdate()
  // 2) 没结果（比如离线种子 file:// 或 GitHub 挂了）→ 从用户网里问活着的种子
  if (!updateInfo.value) {
    updateInfo.value = await new Promise<UpdateInfo | null>(resolve => {
      let done = false
      probeNetworkVersion(info => {
        if (done) return
        done = true
        resolve({ current: VERSION, latest: info.version, url: info.url, hasUpdate: true, source: `用户网（${info.signals} 个种子确认）` })
      }, 7000)
      setTimeout(() => { if (!done) { done = true; resolve(null) } }, 8000)
    })
  }
  checking.value = false
  if (!updateInfo.value) flash('暂时没联系上新版本，稍后再试试')
}

function loadMyProfile() {
  if (!store.myPub) return
  getProfile(store.myPub).then(p => {
    myName.value = p?.displayName || ''
    myAvatar.value = p?.avatar || ''
    myBio.value = p?.bio || ''
    if (!store.myNC && !ncPreview.value && store.myPub) {
      ncName.value = myName.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 16) || 'ME'
      onNCNameInput()
    }
  }).catch(() => { /* 还没资料 */ })
}
onMounted(() => {
  loadRelays()
  refreshNotifyState()
  loadMyProfile()
  getMsgBackupEnabled().then(v => { msgBackup.value = v })
  themePref.value = getThemePref()
  const s = getInstallState()
  installed.value = s.installed
  canInstall.value = s.prompt !== null
  unsubInstall = subscribeInstall(() => {
    const cur = getInstallState()
    installed.value = cur.installed
    canInstall.value = cur.prompt !== null
  })
  relayTimer = setInterval(() => { relayStatus.value = relay.getStatus(); relayCounts.value = relay.getStatusCounts() }, 2000)
})
onUnmounted(() => { unsubInstall?.(); if (relayTimer) clearInterval(relayTimer) })
// 从编辑页返回时刷新资料（keep-alive 场景兜底）
onActivated(() => { loadMyProfile() })
</script>

<template>
  <section class="nc-page nc-page--list">
    <header class="nc-header nc-header--center"><span class="nc-header__title">我</span></header>

    <div class="nc-page__body nc-page__scroll">
      <div class="nc-card nc-u-flex nc-u-gap-4 nc-u-mx-4 nc-u-mt-4 nc-u-cursor" @click="router.push('/profile/edit')">
        <span class="nc-avatar nc-avatar--lg">
          <img v-if="myAvatar" :src="myAvatar" alt="我的头像" />
          <template v-else>{{ myName ? myName.slice(0,1) : '我' }}</template>
        </span>
        <div class="nc-u-flex-1">
          <div class="nc-u-title-lg">{{ myName || '给自己起个名字' }}</div>
          <p v-if="myBio" class="nc-hint nc-u-hint-flush">{{ myBio }}</p>
          <p v-else class="nc-hint nc-u-hint-flush">点这里，让大家更认识你</p>
        </div>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-secondary)" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
      </div>

      <!-- 我的 NC号 -->
      <div class="nc-card nc-u-mx-4 nc-u-mt-4">
        <h2 class="nc-add__section-title">我的 NC号</h2>
        <div v-if="displayNC" class="nc-nc-number">{{ displayNC }}</div>
        <p class="nc-hint nc-u-hint-flush nc-u-mb-3">把这个号告诉别人，他们就能请求加你；通不通过你说了算。</p>
        <div class="nc-field">
          <label class="nc-label">给自己定个名字（2-16 位字母或数字）</label>
          <input v-model="ncName" class="nc-input" placeholder="例如：XIAOWANG" maxlength="16" @input="onNCNameInput" />
        </div>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-3" :disabled="ncBusy" @click="setMyNC">
          {{ ncBusy ? '正在公布…' : '设置我的号' }}
        </button>
        <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-2" :disabled="!displayNC" @click="copyNC">复制我的号</button>
        <p class="nc-hint nc-add__safe">后缀跟着你的身份走，别人改不了；只有你能决定谁加上你。</p>
      </div>

      <!-- 安装到桌面 -->
      <div class="nc-u-mx-4 nc-u-mt-4">
        <div v-if="installed" class="nc-install nc-install--done">
          <span class="nc-install__icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
          </span>
          <div class="nc-install__body">
            <div class="nc-install__title">已安装到桌面</div>
            <div class="nc-install__desc">从桌面图标打开，和 App 一样顺手</div>
          </div>
        </div>

        <div v-else-if="canInstall" class="nc-install">
          <span class="nc-install__icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M10 18h4M12 6v8m0 0 3-3m-3 3-3-3"/></svg>
          </span>
          <div class="nc-install__body">
            <div class="nc-install__title">安装到桌面</div>
            <div class="nc-install__desc">放在手边，一点就开，离线也能用</div>
          </div>
          <button class="nc-install__btn" :disabled="installBusy" @click="installApp">{{ installBusy ? '安装中' : '安装' }}</button>
        </div>

        <div v-else class="nc-install nc-install--manual">
          <span class="nc-install__icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M10 18h4"/></svg>
          </span>
          <div class="nc-install__body">
            <div class="nc-install__title">放到手机桌面</div>
            <div class="nc-install__desc">用浏览器打开 NoChat 时，点分享按钮 → 添加到主屏幕，就像装了个 App。</div>
          </div>
        </div>
      </div>

      <ul class="nc-list nc-u-mt-4">
        <li class="nc-list-item" @click="enableNotify" role="button" tabindex="0">
          <div class="nc-list-item__body">
            <div class="nc-list-item__title">开启消息提醒</div>
            <div class="nc-list-item__desc">{{ notifyState }}</div>
          </div>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>
        </li>
        <li v-if="store.isMain" class="nc-list-item" @click="openDevices" role="button" tabindex="0">
          <div class="nc-list-item__body">
            <div class="nc-list-item__title">管理我的设备</div>
            <div class="nc-list-item__desc">看看哪些设备在用，随时移出</div>
          </div>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </li>
        <li class="nc-list-item">
          <div class="nc-list-item__body">
            <div class="nc-list-item__title">外观</div>
            <div class="nc-list-item__desc">浅色、深色，或跟着系统走</div>
          </div>
        </li>
        <div class="nc-theme-picker">
          <button v-for="o in themeOptions" :key="o.value"
            class="nc-theme-picker__btn" :class="{ 'nc-theme-picker__btn--on': themePref === o.value }"
            @click="chooseTheme(o.value)">{{ o.label }}</button>
        </div>
        <li v-if="store.faceAvailable" class="nc-list-item nc-list-item--switch">
          <div class="nc-list-item__body">
            <div class="nc-list-item__title">刷脸进入</div>
            <div class="nc-list-item__desc">刷脸快速进入，展示恢复码时再刷一次确认本人；脸不参与你的号。</div>
          </div>
          <label class="nc-switch" @click.stop>
            <input type="checkbox" :checked="store.faceEnabled" :disabled="faceBusy" @change="toggleFace" />
            <span class="nc-switch__track"></span>
          </label>
        </li>
        <li class="nc-list-item nc-list-item--switch">
          <div class="nc-list-item__body">
            <div class="nc-list-item__title">聊天记录自备份</div>
            <div class="nc-list-item__desc">默认关。开启后聊天记录加密备份到转话站，换设备能带回；不开则只留本机。</div>
          </div>
          <label class="nc-switch" @click.stop>
            <input type="checkbox" :checked="msgBackup" :disabled="msgBackupBusy" @change="toggleMsgBackup" />
            <span class="nc-switch__track"></span>
          </label>
        </li>
        <li class="nc-list-item" @click="openPair" role="button" tabindex="0">
          <div class="nc-list-item__body">
            <div class="nc-list-item__title">在别的设备上继续用</div>
            <div class="nc-list-item__desc">新设备出码，用这台设备扫码确认后交接身份</div>
          </div>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </li>
        <li class="nc-list-item" @click="recoveryInfoOpen = true" role="button" tabindex="0">
          <div class="nc-list-item__body"><div class="nc-list-item__title">关于恢复码</div></div>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </li>
        <li class="nc-list-item" @click="relaysOpen = !relaysOpen" role="button" tabindex="0">
          <div class="nc-list-item__body">
            <div class="nc-list-item__title">转话站设置</div>
            <div class="nc-list-item__desc">
              <span v-if="relayStatus === 'connected'" class="nc-relay-dot nc-relay-dot--ok"></span>
              <span v-if="relayStatus === 'partial'" class="nc-relay-dot nc-relay-dot--wait"></span>
              <span v-else-if="relayStatus === 'connecting'" class="nc-relay-dot nc-relay-dot--wait"></span>
              <span v-else class="nc-relay-dot nc-relay-dot--off"></span>
              {{ relayStatus === 'connected' ? `已连通（${relayCounts.online}/${relayCounts.total} 条转话站）` : relayStatus === 'partial' ? `部分连通（${relayCounts.online}/${relayCounts.total} 条），消息照常收发` : relayStatus === 'connecting' ? '正在连接转话站…' : '没连上——点这里换国内可用的转话站' }}
            </div>
          </div>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </li>
        <li class="nc-list-item" @click="doCheck" role="button" tabindex="0">
          <div class="nc-list-item__body"><div class="nc-list-item__title">看看有没有新版</div></div>
          <span class="nc-list-item__aside">{{ checking ? '正在看…' : '' }}</span>
        </li>
        <li class="nc-list-item" @click="aboutOpen = true" role="button" tabindex="0">
          <div class="nc-list-item__body"><div class="nc-list-item__title">关于 NoChat</div></div>
          <span class="nc-list-item__aside">v{{ VERSION }}</span>
        </li>
        <li class="nc-list-item nc-list-item--danger" @click="logoutOpen = true" role="button" tabindex="0">
          <div class="nc-list-item__body">
            <div class="nc-list-item__title">退出登录</div>
            <div class="nc-list-item__desc">清空这台设备上的全部数据，恢复码可以找回身份</div>
          </div>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>
        </li>
      </ul>

      <!-- 升级提示 -->
      <div v-if="updateInfo" class="nc-card nc-u-mx-4 nc-u-mt-4">
        <template v-if="updateInfo.hasUpdate">
          <div class="nc-u-title-primary">有新版本 v{{ updateInfo.latest }}</div>
          <p class="nc-hint">你现在用的是 v{{ updateInfo.current }}。要不要升级，由你说了算，我们不会替你动手。</p>
          <a :href="updateInfo.url" target="_blank" rel="noopener">看看更新了什么 →</a>
        </template>
        <template v-else>
          <div class="nc-u-success nc-u-strong">已经是最新版本（v{{ updateInfo.current }}）</div>
        </template>
      </div>

      <!-- 转话站设置展开 -->
      <div v-if="relaysOpen" class="nc-u-mx-4 nc-u-mb-4 nc-u-mt-4">
        <div class="nc-card">
          <div class="nc-u-title-primary nc-u-mb-2">默认转话站</div>
          <p class="nc-hint nc-u-hint-flush nc-u-mb-3">消息在手机上就锁好了，转话站只负责传递，看不到内容。</p>
          <div v-for="r in relays" :key="r.url" class="nc-u-relay-row">
            <span class="nc-u-relay-url">{{ r.url }}</span>
            <button class="nc-btn nc-btn--sm" :class="r.enabled ? 'nc-btn--secondary' : 'nc-btn--ghost'" @click="toggleRelay(r)">
              {{ r.enabled ? '已启用' : '已停用' }}
            </button>
          </div>
          <div class="nc-field nc-u-mt-4 nc-u-mb-0">
            <label class="nc-label">添加自己的转话站（wss 地址）</label>
            <input v-model="newRelay" class="nc-input" placeholder="wss://example.com" />
            <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-2" @click="addRelay">添加</button>
          </div>
        </div>
      </div>
    </div>

    <!-- 添加设备 / 在别的设备上继续用：出码，另一台设备扫 -->
    <div v-if="pairOpen" class="nc-overlay" @click.self="pairOpen = false">
      <div class="nc-sheet nc-u-center">
        <div class="nc-sheet__title">在别的设备上继续用</div>
        <p class="nc-hint nc-u-hint-flush nc-u-mb-3">用另一台设备打开 NoChat，扫码即可——同一身份、同一通讯录，聊天记录不带走。</p>
        <div v-if="addDevBusy" class="nc-empty nc-empty--guide"><div class="nc-empty__title">正在生成…</div></div>
        <div v-else-if="addDevError" class="nc-warning-box">{{ addDevError }}</div>
        <template v-else-if="addDevQr">
          <img :src="addDevQr" alt="添加设备二维码" class="nc-qr--lock" />
          <div class="nc-warning-box nc-u-mt-3">
            恢复码等于身份，<strong>只扫自己设备的码，别给别人</strong>。
            手机扫不了？把下面这 12 个词抄到新设备的恢复页。
          </div>
          <p class="nc-phrase nc-u-mt-2 nc-u-strong">{{ addDevPhrase }}</p>
          <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-2" @click="copyAddDevPhrase">复制恢复码</button>
        </template>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-3" @click="pairOpen = false">完成</button>
      </div>
    </div>

    <!-- 设备管理（仅主设备可见） -->
    <div v-if="devicesOpen" class="nc-overlay" @click.self="devicesOpen = false">
      <div class="nc-sheet">
        <div class="nc-sheet__title">管理我的设备</div>
        <p class="nc-hint nc-u-hint-flush nc-u-mb-3">这些都是用同一份身份在你自己设备上打开的。不认识的，直接移出。</p>
        <div v-if="!store.devices.length" class="nc-empty nc-empty--guide">
          <div class="nc-empty__title">还没有别的设备</div>
          <p class="nc-empty__desc">用「在别的设备上继续用」添加。</p>
        </div>
        <div v-for="d in store.devices" :key="d.id" class="nc-device">
          <span class="nc-device__icon">
            <svg v-if="d.type === 'phone'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/></svg>
            <svg v-else-if="d.type === 'tablet'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="2" width="16" height="20" rx="3"/><path d="M11 18h2"/></svg>
            <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>
          </span>
          <div class="nc-device__body">
            <div class="nc-device__name">{{ d.name }}</div>
            <div class="nc-device__time">最近上线 {{ deviceTime(d.ts) }}</div>
          </div>
          <template v-if="confirmDeviceId === d.id">
            <button class="nc-btn nc-btn--sm nc-btn--danger" :disabled="revokeBusy" @click="doRevoke(d)">确认移出</button>
            <button class="nc-btn nc-btn--sm nc-btn--ghost" @click="confirmDeviceId = ''">取消</button>
          </template>
          <button v-else class="nc-btn nc-btn--sm nc-btn--ghost" @click="doRevoke(d)">移出</button>
        </div>
        <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-4" @click="openPair">添加设备</button>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-2" @click="devicesOpen = false">知道了</button>
      </div>
    </div>

    <!-- 恢复码规则说明 -->
    <div v-if="recoveryInfoOpen" class="nc-overlay" @click.self="recoveryInfoOpen = false">
      <div class="nc-sheet">
        <div class="nc-sheet__title">关于恢复码</div>
        <div class="nc-warning-box">
          恢复码只在初次生成时露面一次，之后再不会显示。请把你当初抄好的那组词收好。
        </div>
        <p class="nc-hint">用它换设备时，<strong>只带回身份和通讯录</strong>，<strong>不带回聊天记录</strong>。聊过的字句，只留在当时那台设备上。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-2" @click="recoveryInfoOpen = false">知道了</button>
      </div>
    </div>

    <!-- 关于 -->
    <div v-if="aboutOpen" class="nc-overlay" @click.self="aboutOpen = false">
      <div class="nc-sheet nc-u-center">
        <div class="nc-onboard__brand nc-u-title-primary">NoChat 无聊</div>
        <p class="nc-hint">版本 {{ VERSION }}</p>
        <p class="nc-hint">只和自己认识的人自由聊天。<br/>没人能审你、管你、拿走你的关系。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-2" @click="aboutOpen = false">关闭</button>
      </div>
    </div>

    <!-- 退出确认 -->
    <div v-if="logoutOpen" class="nc-overlay" @click.self="logoutOpen = false">
      <div class="nc-sheet nc-u-center">
        <div class="nc-sheet__title">退出登录</div>
        <div class="nc-warning-box nc-u-mb-4">
          退出会清空这台设备上的身份、通讯录和聊天记录，<strong>不可恢复</strong>。
          想以后回来，先用你的 12 个恢复词（或先把身份迁到别的设备）。
        </div>
        <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="logoutBusy" @click="doLogout">
          {{ logoutBusy ? '正在退出…' : '确认退出' }}
        </button>
        <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-2" :disabled="logoutBusy" @click="logoutOpen = false">先不退</button>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
