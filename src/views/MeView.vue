<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, onActivated } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { listRelays, putRelay, getProfile, getMsgBackupEnabled, setMsgBackupEnabled } from '../core/db'
import { checkUpdate, VERSION, type UpdateInfo } from '../core/update'
import { probeNetworkVersion } from '../core/version-beacon'
import type { RelayConfig } from '../core/types'
import { getInstallState, subscribeInstall, doInstall } from '../core/install'
import { makeNCNumber } from '../core/nc-number'
import { relay } from '../core/relay'
import { getThemePref, setThemePref, type ThemePref } from '../core/theme'
import { useI18n } from '../i18n/composables/useI18n'

const store = useAppStore()
const router = useRouter()
const { t, locale } = useI18n()
const relays = ref<RelayConfig[]>([])
const newRelay = ref('')
const relaysOpen = ref(false)
const checking = ref(false)
const updateInfo = ref<UpdateInfo | null>(null)
const toast = ref('')
const aboutOpen = ref(false)
const logoutOpen = ref(false)
const logoutBusy = ref(false)
const recoveryInfoOpen = ref(false)
const myName = ref('')
const myBio = ref('')
const myAvatar = ref('')
const notifyState = ref('')
const faceBusy = ref(false)
const msgBackup = ref(false)
const msgBackupBusy = ref(false)
const themePref = ref<ThemePref>('system')
const themeOptions: { value: ThemePref; label: string }[] = [
  { value: 'system', label: t('welcome.theme.system') },
  { value: 'light', label: t('settings.theme.light') },
  { value: 'dark', label: t('settings.theme.dark') }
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
  if (!store.myNC && store.myPub) ncPreview.value = makeNCNumber(ncName.value.trim() || t('me.title'), store.myPub)
}

async function setMyNC() {
  const name = ncName.value.trim()
  if (!/^[A-Za-z0-9]{2,16}$/.test(name)) { flash(t('me.nc.nameFormat')); return }
  ncBusy.value = true
  try {
    const number = await store.setNCNumber(name)
    ncPreview.value = number
    flash(t('me.nc.set'))
  } catch (e) {
    flash(e instanceof Error ? e.message : t('me.nc.publishFail'))
  } finally { ncBusy.value = false }
}

async function copyNC() {
  if (!displayNC.value) return
  try { await navigator.clipboard.writeText(displayNC.value); flash(t('me.nc.copied')) }
  catch { flash(t('about.repo.copyFailed')) }
}

async function doLogout() {
  logoutBusy.value = true
  try {
    await store.logout()
    logoutOpen.value = false
    router.replace('/')
  } catch { flash(t('me.logoutFail')) }
  finally { logoutBusy.value = false }
}

async function toggleFace(e: Event) {
  const on = (e.target as HTMLInputElement).checked
  faceBusy.value = true
  try {
    if (on) {
      const ok = await store.enableFace()
      flash(ok ? t('me.faceOn') : t('me.faceFail'))
    } else {
      store.disableFace()
      flash(t('me.faceOff'))
    }
  } finally { faceBusy.value = false }
}

async function toggleMsgBackup(e: Event) {
  const on = (e.target as HTMLInputElement).checked
  msgBackupBusy.value = true
  try {
    await setMsgBackupEnabled(on)
    msgBackup.value = on
    flash(on ? t('me.backupOn') : t('me.backupOff'))
  } finally { msgBackupBusy.value = false }
}

function refreshNotifyState() {
  if (typeof Notification === 'undefined') { notifyState.value = t('me.notify.unsupportedShort'); return }
  notifyState.value = Notification.permission === 'granted' ? t('me.notify.onDevice')
    : Notification.permission === 'denied' ? t('me.notify.browserOff') : '开启后，打开应用时能收到新消息提醒'
}

async function enableNotify() {
  // 浏览器要求用户手势触发；点了立刻给反馈，避免"没反应"的错觉
  if (typeof Notification === 'undefined') {
    flash(t('settings.notify.unsupported'))
    return
  }
  if (Notification.permission === 'denied') {
    flash(t('settings.notify.deniedHint'))
    return
  }
  if (Notification.permission === 'granted') {
    flash(t('me.notify.alreadyOn'))
    return
  }
  notifyState.value = t('me.notify.applying')
  try {
    const ok = await store.requestNotifyPermission()
    refreshNotifyState()
    flash(ok ? t('settings.notify.on') : t('settings.notify.noPermission'))
  } catch {
    refreshNotifyState()
    flash(t('settings.notify.permissionError'))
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
  if (outcome === 'accepted') flash(t('me.install.busy'))
  else if (outcome === 'none') flash(t('me.install.unsupported'))
}

function flash(msg: string) { toast.value = msg; setTimeout(() => (toast.value = ''), 3000) }

async function loadRelays() {
  relays.value = await listRelays()
}

async function addRelay() {
  const url = newRelay.value.trim()
  if (!/^wss?:\/\/\S+$/.test(url)) { flash(t('me.relay.invalid')); return }
  await putRelay({ url, enabled: true })
  newRelay.value = ''
  await loadRelays()
  store.configureRelay()
  flash(t('me.relay.added'))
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
  if (!updateInfo.value) flash(t('about.check.fail'))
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
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--top"><span class="nc-header__title">{{ t('me.title') }}</span></header>

    <div class="nc-page__body nc-page__scroll nc-me__body">
      <div class="nc-profile-hero nc-u-cursor" @click="router.push('/profile/edit')">
        <span class="nc-avatar nc-avatar--lg">
          <img v-if="myAvatar" :src="myAvatar" alt="我的头像" />
          <template v-else>{{ myName ? myName.slice(0,1) : t('me.title') }}</template>
        </span>
        <div class="nc-profile-hero__meta">
          <div class="nc-profile-hero__name">{{ myName || t('me.title') }}</div>
          <!-- 画布 .pid：NC号：wo.nchat（没有号时才退回签名/提示） -->
          <div class="nc-profile-hero__id">{{ displayNC ? `NC号：${displayNC}` : (myBio || '点这里，让大家更认识你') }}</div>
        </div>
      </div>

      <!-- 画布 #my-profile：我的资料展示入口（NC号/身份码/二维码） -->
      <div class="nc-cellgrp nc-u-mt-3">
        <div class="nc-cell" role="button" tabindex="0" @click="router.push('/me/profile')">
          <span class="nc-cell__label">{{ t('me.profile.title') }}</span>
          <span class="nc-cell__chev">›</span>
        </div>
      </div>

      <!-- 我的NC号：画布 .cellgrp 口径（白卡 radius 10、无描边） -->
      <div class="nc-card">
        <h2 class="nc-add__section-title">{{ t('me.myNC') }}</h2>
        <div v-if="displayNC" class="nc-nc-number">{{ displayNC }}</div>
        <p class="nc-hint nc-u-hint-flush nc-u-mb-3">{{ t('me.nc.desc') }}</p>
        <div class="nc-field">
          <label class="nc-label">{{ t('me.nc.nameLabel') }}</label>
          <input v-model="ncName" class="nc-input" :placeholder="t('me.nc.namePlaceholder')" maxlength="16" @input="onNCNameInput" />
        </div>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-3" :disabled="ncBusy" @click="setMyNC">
          {{ ncBusy ? t('me.nc.publishing') : t('me.nc.setCta') }}
        </button>
        <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-2" :disabled="!displayNC" @click="copyNC">{{ t('me.nc.copy') }}</button>
        <p class="nc-hint nc-add__safe">{{ t('me.nc.suffixHint') }}</p>
      </div>

      <!-- 安装到桌面 -->
      <div class="nc-u-mt-4">
        <div v-if="installed" class="nc-install nc-install--done">
          <span class="nc-install__icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
          </span>
          <div class="nc-install__body">
            <div class="nc-install__title">{{ t('welcome.installed') }}</div>
            <div class="nc-install__desc">{{ t('me.install.desc') }}</div>
          </div>
        </div>

        <div v-else-if="canInstall" class="nc-install">
          <span class="nc-install__icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M10 18h4M12 6v8m0 0 3-3m-3 3-3-3"/></svg>
          </span>
          <div class="nc-install__body">
            <div class="nc-install__title">{{ t('me.install.title') }}</div>
            <div class="nc-install__desc">{{ t('me.install.benefit') }}</div>
          </div>
          <button class="nc-install__btn" :disabled="installBusy" @click="installApp">{{ installBusy ? t('me.install.installing') : t('me.install.install') }}</button>
        </div>

        <div v-else class="nc-install nc-install--manual">
          <span class="nc-install__icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M10 18h4"/></svg>
          </span>
          <div class="nc-install__body">
            <div class="nc-install__title">{{ t('me.install.manualTitle') }}</div>
            <div class="nc-install__desc">{{ t('me.install.manualDesc') }}</div>
          </div>
        </div>
      </div>

      <div class="nc-cellgrp">
        <div class="nc-cell" @click="enableNotify" role="button" tabindex="0">
          <span class="nc-cell__label">{{ t('me.notify.title') }}</span>
          <span class="nc-cell__value">{{ notifyState }}</span>
          <svg class="nc-cell__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </div>
        <!-- 设备入口：任何一端都能进，不再有主副判断（方案 §3.4） -->
        <div class="nc-cell" @click="router.push('/devices')" role="button" tabindex="0">
          <span class="nc-cell__label">{{ t('me.devices.title') }}</span>
          <span class="nc-cell__value">{{ t('me.devices.desc') }}</span>
          <svg class="nc-cell__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </div>
        <div class="nc-cell">
          <span class="nc-cell__label">{{ t('me.theme.title') }}</span>
          <span class="nc-cell__value">{{ t('me.theme.desc') }}</span>
        </div>
        <div class="nc-theme-picker">
          <button v-for="o in themeOptions" :key="o.value"
            class="nc-theme-picker__btn" :class="{ 'nc-theme-picker__btn--on': themePref === o.value }"
            @click="chooseTheme(o.value)">{{ o.label }}</button>
        </div>
        <div v-if="store.faceAvailable" class="nc-cell nc-cell--switch">
          <span class="nc-cell__label">{{ t('me.face.title') }}</span>
          <label class="nc-switch" @click.stop>
            <input type="checkbox" :checked="store.faceEnabled" :disabled="faceBusy" @change="toggleFace" />
            <span class="nc-switch__track"></span>
          </label>
        </div>
        <div class="nc-cell nc-cell--switch">
          <span class="nc-cell__label">{{ t('me.backup.title') }}</span>
          <label class="nc-switch" @click.stop>
            <input type="checkbox" :checked="msgBackup" :disabled="msgBackupBusy" @change="toggleMsgBackup" />
            <span class="nc-switch__track"></span>
          </label>
        </div>
        <div class="nc-cell" @click="router.push('/add-device')" role="button" tabindex="0">
          <span class="nc-cell__label">{{ t('device.title') }}</span>
          <svg class="nc-cell__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </div>
        <div class="nc-cell" @click="recoveryInfoOpen = true" role="button" tabindex="0">
          <span class="nc-cell__label">{{ t('me.about.identityCode') }}</span>
          <svg class="nc-cell__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </div>
        <div class="nc-cell" @click="relaysOpen = !relaysOpen" role="button" tabindex="0">
          <span class="nc-cell__label">{{ t('settings.relayStation') }}</span>
          <span class="nc-cell__value">
            <span v-if="relayStatus === 'connected'" class="nc-relay-dot nc-relay-dot--ok"></span>
            <span v-else-if="relayStatus === 'partial' || relayStatus === 'connecting'" class="nc-relay-dot nc-relay-dot--wait"></span>
            <span v-else class="nc-relay-dot nc-relay-dot--off"></span>
            {{ relayStatus === 'connected' ? `已连通（${relayCounts.online}/${relayCounts.total}）` : relayStatus === 'partial' ? `部分连通（${relayCounts.online}/${relayCounts.total}）` : relayStatus === 'connecting' ? t('network.status.connecting') : t('network.status.offline') }}
          </span>
          <svg class="nc-cell__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </div>
        <div class="nc-cell" @click="doCheck" role="button" tabindex="0">
          <span class="nc-cell__label">{{ t('me.update.check') }}</span>
          <span class="nc-cell__value">{{ checking ? t('about.check.checking') : '' }}</span>
        </div>
        <div class="nc-cell" @click="aboutOpen = true" role="button" tabindex="0">
          <span class="nc-cell__label">{{ t('settings.about') }}</span>
          <span class="nc-cell__value">v{{ VERSION }}</span>
        </div>
      </div>

      <div class="nc-cellgrp">
        <div class="nc-cell nc-cell--danger" @click="logoutOpen = true" role="button" tabindex="0">
          <span class="nc-cell__label">{{ t('me.logout.title') }}</span>
        </div>
      </div>

      <p class="nc-hint nc-u-mb-4">{{ t('me.logout.lead') }}</p>

      <!-- 升级提示 -->
      <div v-if="updateInfo" class="nc-card nc-u-mt-4">
        <template v-if="updateInfo.hasUpdate">
          <div class="nc-u-title-primary">有新{{ t('about.version') }} v{{ updateInfo.latest }}</div>
          <p class="nc-hint">你现在用的是 v{{ updateInfo.current }}。要不要升级，由你说了算，{{ t('me.title') }}们不会替你动手。</p>
          <a :href="updateInfo.url" target="_blank" rel="noopener">{{ t('me.update.whatsNew') }}</a>
        </template>
        <template v-else>
          <div class="nc-u-success nc-u-strong">{{ t('about.check.latest') }}本（v{{ updateInfo.current }}）</div>
        </template>
      </div>

      <!-- 转话站设置展开 -->
      <div v-if="relaysOpen" class="nc-u-mb-4 nc-u-mt-4">
        <div class="nc-card">
          <div class="nc-u-title-primary nc-u-mb-2">{{ t('me.relay.default') }}</div>
          <p class="nc-hint nc-u-hint-flush nc-u-mb-3">{{ t('me.relay.honest') }}</p>
          <div v-for="r in relays" :key="r.url" class="nc-u-relay-row">
            <span class="nc-u-relay-url">{{ r.url }}</span>
            <button class="nc-btn nc-btn--sm" :class="r.enabled ? 'nc-btn--secondary' : 'nc-btn--ghost'" @click="toggleRelay(r)">
              {{ r.enabled ? t('network.domestic.enabled') : t('me.relay.disabled') }}
            </button>
          </div>
          <div class="nc-field nc-u-mt-4 nc-u-mb-0">
            <label class="nc-label">{{ t('me.relay.custom') }}</label>
            <input v-model="newRelay" class="nc-input" placeholder="wss://example.com" />
            <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-2" @click="addRelay">{{ t('friend.add.cta') }}</button>
          </div>
        </div>
      </div>
    </div>

    <!-- 身份码规则说明 -->
    <div v-if="recoveryInfoOpen" class="nc-overlay" @click.self="recoveryInfoOpen = false">
      <div class="nc-sheet">
        <div class="nc-sheet__title">{{ t('me.about.identityCode') }}</div>
        <div class="nc-warning-box">
          {{ t('me.identityCode.hint') }}
        </div>
        <p class="nc-hint">用它换{{ t('device.fallbackName') }}时，<strong>只带回身份和{{ t('home.tab.contacts') }}</strong>，<strong>不带回{{ t('search.chatFallback') }}记录</strong>。聊过的字句，只留在当时那台{{ t('device.fallbackName') }}上。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-2" @click="recoveryInfoOpen = false">{{ t('me.gotIt') }}</button>
      </div>
    </div>

    <!-- 关于 -->
    <div v-if="aboutOpen" class="nc-overlay" @click.self="aboutOpen = false">
      <div class="nc-sheet nc-u-center">
        <div class="nc-onboard__brand nc-u-title-primary">{{ t('me.about.tagline') }}</div>
        <p class="nc-hint">{{ t('about.version') }} {{ VERSION }}</p>
        <p class="nc-hint">只和自己认识的人自由{{ t('search.chatFallback') }}。<br/>没人能审你、管你、拿走你的关系。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-2" @click="aboutOpen = false">{{ t('common.close') }}</button>
      </div>
    </div>

    <!-- 退出确认 -->
    <div v-if="logoutOpen" class="nc-overlay" @click.self="logoutOpen = false">
      <div class="nc-sheet nc-u-center">
        <div class="nc-sheet__title">{{ t('me.logout.confirmTitle') }}</div>
        <div class="nc-warning-box nc-u-mb-4">
          退出只锁界面，不删{{ t('device.thisDevice') }}数据；身份、{{ t('home.tab.contacts') }}和{{ t('search.chatFallback') }}记录都保留在{{ t('grant.thisDevice') }}上。
          再次进入需刷脸，或输入当初抄{{ t('common.ok') }} 12 词{{ t('security.identityCode.label') }}验证。
        </div>
        <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="logoutBusy" @click="doLogout">
          {{ logoutBusy ? t('lock.logout.busy') : t('lock.logout.confirm') }}
        </button>
        <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-2" :disabled="logoutBusy" @click="logoutOpen = false">{{ t('me.logout.stay') }}</button>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
