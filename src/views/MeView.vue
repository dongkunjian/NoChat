<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { listRelays, putRelay, getProfile } from '../core/db'
import { checkUpdate, VERSION, type UpdateInfo } from '../core/update'
import type { RelayConfig } from '../core/types'
import { getInstallState, subscribeInstall, doInstall } from '../core/install'

const store = useAppStore()
const router = useRouter()
const relays = ref<RelayConfig[]>([])
const newRelay = ref('')
const relaysOpen = ref(false)
const checking = ref(false)
const updateInfo = ref<UpdateInfo | null>(null)
const toast = ref('')
const aboutOpen = ref(false)
const recoveryInfoOpen = ref(false)
const myName = ref('')
const notifyState = ref('')

function refreshNotifyState() {
  if (typeof Notification === 'undefined') { notifyState.value = '这个浏览器不支持消息提醒'; return }
  notifyState.value = Notification.permission === 'granted' ? '已开启'
    : Notification.permission === 'denied' ? '浏览器里已关闭' : '开启后，新消息会提醒你'
}

async function enableNotify() {
  // 必须由用户手势触发：浏览器不允许自动申请
  const ok = await store.requestNotifyPermission()
  refreshNotifyState()
  flash(ok ? '消息提醒已开启' : '没拿到提醒权限，可在浏览器设置里打开')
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
  updateInfo.value = await checkUpdate()
  checking.value = false
  if (!updateInfo.value) flash('暂时没联系上新版本，稍后再试试')
}

onMounted(() => {
  loadRelays()
  refreshNotifyState()
  getProfile(store.myPub).then(p => { myName.value = p?.displayName || '' }).catch(() => { /* 还没资料 */ })
  const s = getInstallState()
  installed.value = s.installed
  canInstall.value = s.prompt !== null
  unsubInstall = subscribeInstall(() => {
    const cur = getInstallState()
    installed.value = cur.installed
    canInstall.value = cur.prompt !== null
  })
})
onUnmounted(() => { unsubInstall?.() })
</script>

<template>
  <section class="nc-page nc-page--list">
    <header class="nc-header nc-header--center"><span class="nc-header__title">我</span></header>

    <div class="nc-page__body nc-page__scroll">
      <div class="nc-card nc-u-flex nc-u-gap-4 nc-u-mx-4 nc-u-mt-4 nc-u-cursor" @click="router.push('/profile/edit')">
        <span class="nc-avatar nc-avatar--lg">我</span>
        <div class="nc-u-flex-1">
          <div class="nc-u-title-lg">{{ myName || '给自己起个名字' }}</div>
          <p class="nc-hint nc-u-hint-flush">点这里，让大家更认识你</p>
        </div>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-secondary)" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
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
        <li class="nc-list-item" @click="enableNotify">
          <div class="nc-list-item__body">
            <div class="nc-list-item__title">开启消息提醒</div>
            <div class="nc-list-item__desc">{{ notifyState }}</div>
          </div>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>
        </li>
        <li class="nc-list-item" @click="recoveryInfoOpen = true">
          <div class="nc-list-item__body"><div class="nc-list-item__title">关于恢复码</div></div>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </li>
        <li class="nc-list-item" @click="relaysOpen = !relaysOpen">
          <div class="nc-list-item__body"><div class="nc-list-item__title">转话站设置</div></div>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </li>
        <li class="nc-list-item" @click="doCheck">
          <div class="nc-list-item__body"><div class="nc-list-item__title">看看有没有新版</div></div>
          <span class="nc-list-item__aside">{{ checking ? '正在看…' : '' }}</span>
        </li>
        <li class="nc-list-item" @click="aboutOpen = true">
          <div class="nc-list-item__body"><div class="nc-list-item__title">关于 NoChat</div></div>
          <span class="nc-list-item__aside">v{{ VERSION }}</span>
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

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
