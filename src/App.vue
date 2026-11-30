<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from './stores/app'
import { createIdentity } from './core/identity'
import { setRecoveryConfirmed } from './core/db'
import { startInstallWatch } from './core/install'
import MessagesView from './views/MessagesView.vue'
import ContactsView from './views/ContactsView.vue'

const store = useAppStore()
const router = useRouter()
const route = useRoute()
const logoSrc = import.meta.env.BASE_URL + 'icon.png'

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

// PC 三栏：中栏按“频道”常驻，右栏跟随路由渲染详情
const section = computed(() => {
  const p = route.path
  if (p.startsWith('/contacts')) return 'contacts'
  if (p === '/me' || p.startsWith('/profile') || p === '/add-friend' || p === '/invite') return 'me'
  return 'messages'
})
const isListRoute = computed(() => route.path === '/messages' || (route.path === '/contacts' && !route.query.c))
const detailProps = computed<Record<string, unknown>>(() =>
  route.path === '/contacts' && route.query.c ? { pane: 'detail' } : {}
)
const detailCentered = computed(() => section.value === 'me' || route.path === '/add-friend' || route.path === '/invite')
function tabActive(path: string) {
  return section.value === (path === '/contacts' ? 'contacts' : path === '/me' ? 'me' : 'messages')
}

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
    setTimeout(() => (copied.value = false), 3000)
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
  // 若是扫码进来（URL 带邀请码），进主界面后直接去完成加好友；
  // 否则新用户第一步就是加好友——不能丢到一个空荡荡的消息页让人无从下手。
  const invite = new URLSearchParams(location.hash.split('?')[1] || '').get('c')
  router.replace(invite ? `/invite?c=${encodeURIComponent(invite)}` : '/add-friend')
}

function goTab(path: string) { router.push(path) }

onMounted(async () => {
  startInstallWatch()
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
    <div class="nc-onboard__grid"></div>

    <aside class="nc-onboard__aside">
      <h1 class="nc-onboard__aside-title">聊点什么，<br/><em>不必向谁解释。</em></h1>
      <p class="nc-onboard__aside-desc">
        NoChat 没有主人，也没有总部。它不属于任何公司，不设在任何国家——
        装在每台用它的设备上，由使用它的人共同撑起来。
      </p>
      <ul class="nc-onboard__aside-points">
        <li><strong>没有中心</strong><span>：没有谁能关掉它、审查你，或拿走你的关系</span></li>
        <li><strong>消息只在你和好友之间</strong><span>：离开手机前就已锁好，中途只传密文</span></li>
        <li><strong>你自己做主</strong><span>：只收通讯录里的人说的话，每人守自己那道门</span></li>
        <li><strong>源码公开可查</strong><span>：完整代码放在 github.com/dongkunjian/NoChat，谁都能看</span></li>
      </ul>
      <p class="nc-onboard__aside-note">代码摆在明处，用不用、信不信，你自己判断。</p>
    </aside>

    <div class="nc-onboard__stage">
      <img class="nc-onboard__logo" :src="logoSrc" alt="NoChat" />
      <div class="nc-onboard__brand">NoChat</div>
      <div class="nc-onboard__slogan">无聊一点，自由一点 · 只和自己认识的人聊天</div>
      <div class="nc-onboard__card">
        <div class="nc-onboard__title">欢迎来到 NoChat</div>
        <p class="nc-onboard__intro">
          你的身份会在本机悄悄生成，不用留手机号，也不用谁来批准你。
          开始后，我们会给你一组<strong>恢复码</strong>——它是你在这里唯一的凭据，请抄好。
        </p>
        <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="creating" @click="start">
          {{ creating ? '正在为你准备…' : '开始' }}
        </button>
        <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-3" @click="router.push('/recovery')">
          我有恢复码，找回身份
        </button>
        <div class="nc-onboard__manifesto">
          <div class="nc-onboard__manifesto-title">关于 NoChat</div>
          <p>没有主人，也没有中心。它装在每台用它的设备上，由使用它的人共同撑起来——没有谁能关掉它，或拿走你的关系。</p>
          <p>消息离开你的手机前就已锁好，中途只传密文。完整代码公开在 github.com/dongkunjian/NoChat，谁都能查看。</p>
        </div>
        <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
      </div>
    </div>
  </div>

  <!-- 强制展示 12 词恢复码（生成这一刻唯一一次） -->
  <div v-else-if="!showRecovery && (showPhrase || needConfirm)" class="nc-onboard">
    <div class="nc-onboard__grid"></div>

    <aside class="nc-onboard__aside">
      <h1 class="nc-onboard__aside-title">这 12 个词，<br/><em>就是你在这里的身份。</em></h1>
      <p class="nc-onboard__aside-desc">
        它只出现这一次。抄在纸上、收好，就是给自己留了一条回去的路。
        换设备时凭它找回身份和通讯录——聊过的字句，只留在当时那台设备上。
      </p>
      <ul class="nc-onboard__aside-points">
        <li>只展示这一次，之后不再显示</li>
        <li>别发给任何人，也别发到任何群聊</li>
        <li>丢了它，好友也找不回来</li>
      </ul>
    </aside>

    <div class="nc-onboard__stage">
      <img class="nc-onboard__logo nc-onboard__logo--sm" :src="logoSrc" alt="NoChat" />
      <div class="nc-onboard__brand nc-u-title-lg">抄好你的恢复码</div>
      <div class="nc-onboard__slogan">只展示这一次，收好它，就收好了你的身份</div>
      <div class="nc-onboard__card">
        <div class="nc-warning-box nc-u-mb-4">
          这 12 个词就是你在这里的身份。抄在纸上，别发给任何人，也别发到任何群聊。
          换设备时凭它找回身份和通讯录；聊天记录只留在当时那台设备上。
        </div>
        <div class="nc-phrase">
          <div v-for="(w, i) in phraseWords" :key="i" class="nc-phrase__word">
            <span class="nc-phrase__no">{{ String(i + 1).padStart(2, '0') }}</span><span>{{ w }}</span>
          </div>
        </div>
        <button class="nc-btn nc-btn--secondary nc-btn--block" @click="copyPhrase">
          {{ copied ? '已复制，记得收好' : '复制恢复码' }}
        </button>
        <label class="nc-check">
          <input type="checkbox" v-model="confirmed" /> 我已抄好，并放到了安全的地方
        </label>
        <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="!confirmed" @click="enterMain">
          收好了，开始聊天
        </button>
        <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
      </div>
    </div>
  </div>

  <!-- 主界面：≥1024px 三栏，手机单栏 -->
  <div v-else class="nc-shell">
    <!-- 左栏：导航聚拢在顶部 -->
    <nav class="nc-nav-rail">
      <div class="nc-nav-rail__brand">
        <img class="nc-nav-rail__logo" :src="logoSrc" alt="NoChat" />
        <span>NoChat</span>
      </div>
      <div class="nc-nav-rail__me" @click="goTab('/me')">
        <span class="nc-avatar">我</span>
        <span class="nc-nav-rail__me-name">我的资料</span>
      </div>
      <div class="nc-nav-rail__group">
        <button v-for="t in tabs" :key="t.path" class="nc-tab"
          :class="{ 'nc-tab--active': tabActive(t.path) }" @click="goTab(t.path)">
          <svg v-if="t.icon === 'chat'" class="nc-tab__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z"/></svg>
          <svg v-else-if="t.icon === 'contacts'" class="nc-tab__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14c1.8.9 3 2.7 3 4.8"/></svg>
          <svg v-else class="nc-tab__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20c0-4 3.4-7 7.5-7s7.5 3 7.5 7"/></svg>
          <span>{{ t.label }}</span>
        </button>
      </div>
      <div class="nc-nav-rail__foot">只和自己认识的人聊天<br/>没有中心，也没有谁能关掉它。</div>
    </nav>

    <!-- 中栏：会话 / 通讯录 / 设置导航（手机隐藏） -->
    <div class="nc-shell__list">
      <MessagesView v-if="section === 'messages'" />
      <ContactsView v-else-if="section === 'contacts'" />
      <div v-else class="nc-page nc-page--list nc-pane-settings">
        <header class="nc-header"><span class="nc-header__title">我</span></header>
        <div class="nc-page__body">
          <ul class="nc-list">
            <li class="nc-list-item" @click="goTab('/me')">
              <div class="nc-list-item__body">
                <div class="nc-list-item__title">我的资料</div>
                <div class="nc-list-item__desc">昵称、头像、签名</div>
              </div>
            </li>
            <li class="nc-list-item" @click="goTab('/profile/edit')">
              <div class="nc-list-item__body">
                <div class="nc-list-item__title">编辑资料</div>
                <div class="nc-list-item__desc">让大家更认识你</div>
              </div>
            </li>
            <li class="nc-list-item" @click="goTab('/add-friend')">
              <div class="nc-list-item__body">
                <div class="nc-list-item__title">加好友</div>
                <div class="nc-list-item__desc">三步，把身边的人请进来</div>
              </div>
            </li>
            <li class="nc-list-item" @click="goTab('/messages')">
              <div class="nc-list-item__body">
                <div class="nc-list-item__title">回到消息</div>
              </div>
            </li>
          </ul>
        </div>
      </div>
    </div>

    <!-- 右栏：详情 / 聊天（手机整页） -->
    <div class="nc-shell__detail"
      :class="{ 'nc-shell__detail--center': detailCentered, 'nc-shell__detail--list': isListRoute }">
      <router-view v-slot="{ Component }">
        <component :is="Component" v-bind="detailProps" />
      </router-view>
      <div class="nc-detail-placeholder">
        <div class="nc-empty__icon">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z"/></svg>
        </div>
        <div class="nc-empty__title">选一个会话，开始聊</div>
        <p class="nc-empty__desc">这里没有陌生人，只有你请进来的人。</p>
      </div>
    </div>

    <!-- 手机底部 TabBar -->
    <nav class="nc-tabbar nc-tabbar--desktop">
      <button v-for="t in tabs" :key="t.path" class="nc-tab"
        :class="{ 'nc-tab--active': tabActive(t.path) }" @click="goTab(t.path)">
        <svg v-if="t.icon === 'chat'" class="nc-tab__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z"/></svg>
        <svg v-else-if="t.icon === 'contacts'" class="nc-tab__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14c1.8.9 3 2.7 3 4.8"/></svg>
        <svg v-else class="nc-tab__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20c0-4 3.4-7 7.5-7s7.5 3 7.5 7"/></svg>
        <span>{{ t.label }}</span>
      </button>
    </nav>
  </div>
</template>
