<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, onActivated } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { listRelays, putRelay, getProfile } from '../core/db'
import { checkUpdate, VERSION, type UpdateInfo } from '../core/update'
import { probeNetworkVersion } from '../core/version-beacon'
import type { RelayConfig } from '../core/types'
import { makeNCNumber } from '../core/nc-number'
import { relay } from '../core/relay'
import { getThemePref, setThemePref, type ThemePref } from '../core/theme'
import { useI18n } from '../i18n/composables/useI18n'

const store = useAppStore()
const router = useRouter()
const { t, locale, setLocale } = useI18n()
// 语言设置（提到「我」一级，原地展开，不跳三级页）
const langOpen = ref(false)
const langOptions: { value: 'zh-CN' | 'en'; label: string }[] = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en', label: 'English' }
]
const langLabel = computed(() => locale.value === 'en' ? 'English' : '简体中文')
function chooseLang(v: 'zh-CN' | 'en') { setLocale(v); langOpen.value = false }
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

function refreshNotifyState() {
  if (typeof Notification === 'undefined') { notifyState.value = t('me.notify.unsupportedShort'); return }
  notifyState.value = Notification.permission === 'granted' ? t('me.notify.onDevice')
    : Notification.permission === 'denied' ? t('me.notify.browserOff') : '未开启'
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
  themePref.value = getThemePref()
  relayTimer = setInterval(() => { relayStatus.value = relay.getStatus(); relayCounts.value = relay.getStatusCounts() }, 2000)
})
onUnmounted(() => { if (relayTimer) clearInterval(relayTimer) })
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
          <div class="nc-profile-hero__id">{{ displayNC ? `NC号：${displayNC}` : (myBio || t('profile.edit.title')) }}</div>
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

      <!-- 安装卡片已移除：安装引导只在首次使用的欢迎页提供 -->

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
        <!-- 语言：提到一级，原地切换，避免三级菜单 -->
        <div class="nc-cell" @click="langOpen = !langOpen" role="button" tabindex="0">
          <span class="nc-cell__label">{{ t('settings.language') }}</span>
          <span class="nc-cell__value">{{ langLabel }}</span>
          <svg class="nc-cell__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </div>
        <div v-if="langOpen" class="nc-theme-picker">
          <button v-for="o in langOptions" :key="o.value"
            class="nc-theme-picker__btn" :class="{ 'nc-theme-picker__btn--on': locale === o.value }"
            @click="chooseLang(o.value)">{{ o.label }}</button>
        </div>
        <div class="nc-cell" @click="router.push('/me/phrase')" role="button" tabindex="0">
          <span class="nc-cell__label">{{ t('me.identityCode') }}</span>
          <svg class="nc-cell__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </div>
        <div class="nc-cell" @click="router.push('/me/qr')" role="button" tabindex="0">
          <span class="nc-cell__label">{{ t('me.myQr') }}</span>
          <svg class="nc-cell__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </div>
        <div class="nc-cell" @click="router.push('/add-friend/scan')" role="button" tabindex="0">
          <span class="nc-cell__label">扫一扫</span>
          <svg class="nc-cell__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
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
          <div class="nc-u-title-primary">{{ t('about.check.available', { version: updateInfo.latest }) }}</div>
          <p class="nc-hint">当前版本 v{{ updateInfo.current }}。</p>
          <a :href="updateInfo.url" target="_blank" rel="noopener">{{ t('about.download', { version: updateInfo.latest }) }}</a>
        </template>
        <template v-else>
          <div class="nc-u-success nc-u-strong">{{ t('about.check.latest') }}（v{{ updateInfo.current }}）</div>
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
        <p class="nc-hint">换设备时只恢复身份和通讯录，不恢复聊天记录。聊天记录仅保存在原设备。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-2" @click="recoveryInfoOpen = false">{{ t('common.close') }}</button>
      </div>
    </div>

    <!-- 关于 -->
    <div v-if="aboutOpen" class="nc-overlay" @click.self="aboutOpen = false">
      <div class="nc-sheet nc-u-center">
        <div class="nc-onboard__brand nc-u-title-primary">{{ t('settings.about') }}</div>
        <p class="nc-hint">{{ t('about.version') }} {{ VERSION }}</p>
        <p class="nc-hint">{{ t('about.e2ee') }} · {{ t('about.e2ee.desc') }}</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-2" @click="aboutOpen = false">{{ t('common.close') }}</button>
      </div>
    </div>

    <!-- 退出确认 -->
    <div v-if="logoutOpen" class="nc-overlay" @click.self="logoutOpen = false">
      <div class="nc-sheet nc-u-center">
        <div class="nc-sheet__title">{{ t('me.logout.confirmTitle') }}</div>
        <div class="nc-warning-box nc-u-mb-4">
          退出仅锁定本机界面，不删除数据。身份、通讯录和聊天记录均保留在本机；再次进入需验证身份。
        </div>
        <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="logoutBusy" @click="doLogout">
          {{ logoutBusy ? t('lock.logout.busy') : t('lock.logout.confirm') }}
        </button>
        <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-2" :disabled="logoutBusy" @click="logoutOpen = false">{{ t('common.cancel') }}</button>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
