<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from './stores/app'
import { createIdentity } from './core/identity'
import { setRecoveryConfirmed } from './core/db'

const store = useAppStore()
const router = useRouter()
const route = useRoute()

const booting = ref(true)
const creating = ref(false)
const phrase = ref('')
const confirmed = ref(false)
const showPhrase = ref(false)
const copied = ref(false)
const error = ref('')

const phraseWords = computed(() => (phrase.value ? phrase.value.split(/\s+/).filter(Boolean) : []))

const tabs = [
  { path: '/messages', label: '消息', icon: 'chat' },
  { path: '/contacts', label: '通讯录', icon: 'contacts' },
  { path: '/me', label: '我', icon: 'me' }
] as const

const showRecovery = computed(() => route.path.startsWith('/recovery'))
// 主界面需要：有身份 + 已确认恢复码（或恢复流程已走完）
const inMain = computed(() => !!store.myPub && (store.recoveryConfirmed || showRecovery.value))
const needConfirm = computed(() => !!store.myPub && !store.recoveryConfirmed && !showRecovery.value)

async function start() {
  if (creating.value) return
  creating.value = true
  error.value = ''
  try {
    const { phrase: p } = await createIdentity()
    phrase.value = p
    sessionStorage.setItem('nochat_pending_phrase', p) // 刷新后仍能显示，确认后清除
    showPhrase.value = true
    await store.init()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '启动失败，请重试'
  } finally {
    creating.value = false
  }
}

async function copyPhrase() {
  try {
    await navigator.clipboard.writeText(phrase.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    error.value = '复制失败，请手动抄写上面的恢复码'
  }
}

async function enterMain() {
  if (!confirmed.value) return
  await setRecoveryConfirmed(true)
  store.recoveryConfirmed = true
  sessionStorage.removeItem('nochat_pending_phrase')
  showPhrase.value = false
  // 若是扫码进来（URL 带邀请码），进主界面后直接去完成加好友
  const invite = new URLSearchParams(location.hash.split('?')[1] || '').get('c')
  router.replace(invite ? `/invite?c=${encodeURIComponent(invite)}` : '/messages')
}

function goTab(path: string) { router.push(path) }

onMounted(async () => {
  try {
    await store.init()
    if (store.myPub && !store.recoveryConfirmed) {
      phrase.value = sessionStorage.getItem('nochat_pending_phrase') || ''
      showPhrase.value = true
    }
    if (store.myPub) store.startListening()
  } finally {
    booting.value = false
  }
})
</script>

<template>
  <div v-if="booting" class="nc-loading">正在打开…</div>

  <!-- 首次启动引导（恢复流程页面本身独立渲染） -->
  <div v-else-if="!store.myPub && !showRecovery" class="nc-onboard">
    <div class="nc-onboard__brand">NoChat</div>
    <div class="nc-onboard__slogan">只和自己认识的人聊天 · 没人能审你、管你</div>
    <div class="nc-onboard__card">
      <div style="font-size:22px;font-weight:800;margin-bottom:8px">欢迎使用 NoChat</div>
      <p class="nc-hint" style="margin:0 0 24px">
        你的身份会自动生成在本机，不需要手机号、注册或登录。开始后会给你一组<strong>恢复码</strong>，请务必抄好。
      </p>
      <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="creating" @click="start">
        {{ creating ? '正在准备…' : '开始' }}
      </button>
      <button class="nc-btn nc-btn--ghost nc-btn--block" style="margin-top:12px" @click="router.push('/recovery')">
        我有恢复码，恢复身份
      </button>
      <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
    </div>
  </div>

  <!-- 强制展示 12 词恢复码（生成这一刻唯一一次） -->
  <div v-else-if="!showRecovery && (showPhrase || needConfirm)" class="nc-onboard">
    <div class="nc-onboard__brand" style="font-size:24px">抄好你的恢复码</div>
    <div class="nc-onboard__slogan">这是唯一一次展示，之后不再显示</div>
    <div class="nc-onboard__card">
      <div class="nc-warning-box" style="margin-bottom:16px">
        这是唯一恢复凭据，抄下来，丢了找不回。不要发到微信或任何群聊；换手机时凭它找回身份和通讯录（聊天记录不恢复）。
      </div>
      <div class="nc-phrase">
        <div v-for="(w, i) in phraseWords" :key="i" class="nc-phrase__word">
          <span class="nc-phrase__no">{{ String(i + 1).padStart(2, '0') }}</span><span>{{ w }}</span>
        </div>
      </div>
      <button class="nc-btn nc-btn--secondary nc-btn--block" @click="copyPhrase">
        {{ copied ? '已复制到剪贴板' : '复制恢复码' }}
      </button>
      <label class="nc-check">
        <input type="checkbox" v-model="confirmed" /> 我已抄好并安全保存
      </label>
      <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="!confirmed" @click="enterMain">
        我已抄好，进入
      </button>
      <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
    </div>
  </div>

  <!-- 主界面 -->
  <div v-else class="nc-shell">
    <!-- PC 左侧导航条 -->
    <nav class="nc-nav-rail">
      <div class="nc-avatar" title="我">我</div>
      <button v-for="t in tabs" :key="t.path" class="nc-tab"
        :class="{ 'nc-tab--active': route.path.startsWith(t.path) }" @click="goTab(t.path)">
        <!-- 线性图标 -->
        <svg v-if="t.icon === 'chat'" class="nc-tab__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z"/></svg>
        <svg v-else-if="t.icon === 'contacts'" class="nc-tab__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14c1.8.9 3 2.7 3 4.8"/></svg>
        <svg v-else class="nc-tab__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20c0-4 3.4-7 7.5-7s7.5 3 7.5 7"/></svg>
        <span>{{ t.label }}</span>
      </button>
    </nav>

    <div class="nc-shell__main">
      <div class="nc-shell__mobile">
        <router-view />
      </div>
      <!-- 手机底部 TabBar -->
      <nav class="nc-tabbar nc-tabbar--desktop">
        <button v-for="t in tabs" :key="t.path" class="nc-tab"
          :class="{ 'nc-tab--active': route.path.startsWith(t.path) }" @click="goTab(t.path)">
          <svg v-if="t.icon === 'chat'" class="nc-tab__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z"/></svg>
          <svg v-else-if="t.icon === 'contacts'" class="nc-tab__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14c1.8.9 3 2.7 3 4.8"/></svg>
          <svg v-else class="nc-tab__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20c0-4 3.4-7 7.5-7s7.5 3 7.5 7"/></svg>
          <span>{{ t.label }}</span>
        </button>
      </nav>
    </div>
  </div>
</template>
