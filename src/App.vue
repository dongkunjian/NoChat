<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from './stores/app'
import { createIdentity } from './core/identity'
import { setRecoveryConfirmed } from './core/db'
import { startInstallWatch, getInstallState, subscribeInstall, doInstall } from './core/install'
import QRCode from 'qrcode'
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

// 被主设备移出后的锁定页：只显示上线码 + 刷新，等手机重新授权
const lockQr = ref('')
const lockBusy = ref(false)
const lockError = ref('')
// 本机开了刷脸时的冷启动门禁；授权回来后直接放行，不再重复问脸
const unlocked = ref(false)
const faceBusy = ref(false)
const faceError = ref('')
// 直连收到文件时的全局轻提示
const globalToast = ref('')
function showGlobalToast(msg: string) {
  globalToast.value = msg
  setTimeout(() => { if (globalToast.value === msg) globalToast.value = '' }, 3500)
}

const phraseWords = computed(() => (phrase.value ? phrase.value.split(/\s+/).filter(Boolean) : []))

// 扫码进来的人还没装过：首启欢迎页要解释为什么要先建身份
const hasInvite = computed(() => !!route.query.c)

// 欢迎页的「装到桌面」按钮：走真实 PWA 安装提示；不支持的浏览器给手动指引
const canInstall = ref(getInstallState().prompt !== null)
const isInstalled = ref(getInstallState().installed)
const installBusy = ref(false)
const showInstallHelp = ref(false)
let unsubInstall: (() => void) | null = null
async function installApp() {
  if (installBusy.value) return
  installBusy.value = true
  const outcome = await doInstall()
  installBusy.value = false
  if (outcome === 'none') showInstallHelp.value = true // 浏览器不弹安装提示→给手动步骤
}
function syncInstall() {
  const s = getInstallState()
  canInstall.value = s.prompt !== null
  isInstalled.value = s.installed
}

// 首启页的愤怒清单：说穿用户深恶痛绝的事，PC 左栏与手机卡片用同一份
const grievances = [
  '你只是说了句真心话，换来一句「违规」',
  '你什么都没做，号突然就不让你用了',
  '这也不能发、那也不能提，连聊天都要看脸色',
  '你的好友、你的群、你聊过的每句话，从来都不属于你'
]
const tutorial = [
  { title: '它是什么', body: '这 12 个词就是你的 NoChat 身份。换设备、重装应用，全靠它把你带回来。' },
  { title: '怎么抄、怎么存', body: '抄在纸上，或拍下来离线存在本机相册。别只靠脑子记，也别复制完就关掉页面。' },
  { title: '丢了会怎样', body: '这个身份的通讯录将永久消失，身份也无法找回，没有人能帮你——包括我们。' },
  { title: '换手机怎么用', body: '新设备打开 NoChat → 点「我有恢复码」→ 输入这 12 个词 → 身份和通讯录自动带回；聊天记录不带回。' },
  { title: '三不要', body: '不要发给任何人；不要发到任何群聊；不要截图存网盘。' }
]

const tabs = [
  { path: '/messages', label: '消息', icon: 'chat' },
  { path: '/contacts', label: '通讯录', icon: 'contacts' },
  { path: '/me', label: '我', icon: 'me' }
] as const

// PC 三栏：中栏按“频道”常驻，右栏跟随路由渲染详情
const section = computed(() => {
  const p = route.path
  if (p.startsWith('/contacts') || p === '/requests') return 'contacts'
  if (p === '/me' || p.startsWith('/profile') || p === '/add-friend' || p === '/invite' || p === '/pair' || p === '/grant') return 'me'
  return 'messages'
})
const isListRoute = computed(() => route.path === '/messages' || (route.path === '/contacts' && !route.query.c))
const detailProps = computed<Record<string, unknown>>(() =>
  route.path === '/contacts' && route.query.c ? { pane: 'detail' } : {}
)
const detailCentered = computed(() => section.value === 'me'
  || route.path === '/add-friend' || route.path === '/invite' || route.path === '/requests' || route.path === '/pair')
function tabActive(path: string) {
  return section.value === (path === '/contacts' ? 'contacts' : path === '/me' ? 'me' : 'messages')
}

const showRecovery = computed(() => route.path.startsWith('/recovery') || route.path.startsWith('/pair'))
// 手机扫上线码进来的授权页，即使本机还没身份也要能显示提示
const showGrant = computed(() => route.path === '/grant')
const showFaceGate = computed(() => !!store.myPub && store.recoveryConfirmed && store.faceEnabled && !store.revoked && !unlocked.value && !showRecovery.value && !showGrant.value)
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

async function makeLockQr() {
  lockBusy.value = true
  lockError.value = ''
  try {
    const url = await store.myLoginCode()
    lockQr.value = await QRCode.toDataURL(url, {
      width: 260, margin: 2, color: { dark: '#2E3A8C', light: '#FFFFFF' }
    })
  } catch {
    lockError.value = '上线码没生成出来，点下面的按钮再试一次。'
  } finally {
    lockBusy.value = false
  }
}

async function doUnlock() {
  if (faceBusy.value) return
  faceBusy.value = true
  faceError.value = ''
  try {
    const ok = await store.unlockFace()
    if (ok) unlocked.value = true
    else faceError.value = '没认出来，再试一次'
  } catch {
    faceError.value = '没认出来，再试一次'
  } finally {
    faceBusy.value = false
  }
}

watch(() => store.revoked, (revoked) => {
  if (revoked) makeLockQr()
  else { unlocked.value = true; lockQr.value = '' }
})

onMounted(async () => {
  startInstallWatch()
  syncInstall()
  unsubInstall = subscribeInstall(syncInstall)
  // 收到直连文件就自动保存一次，注册一次即可
  store.onDirectFile((blob, meta) => {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = meta?.name || '文件'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
    showGlobalToast(`收到直连文件：${meta?.name || '文件'}`)
  })
  try {
    await store.init()
    if (store.myPub && !store.recoveryConfirmed) {
      phrase.value = sessionStorage.getItem('nochat_pending_phrase') || ''
      showPhrase.value = true
    }
    if (store.myPub && !store.revoked) {
      store.startListening()
      await store.announceDevice().catch(() => { /* 中继还没连上，不影响本机使用 */ })
    }
    if (store.revoked) await makeLockQr()
  } finally {
    booting.value = false
  }
})
onUnmounted(() => { unsubInstall?.() })
</script>

<template>
  <div v-if="booting" class="nc-loading">正在打开…</div>

  <!-- 被主设备移出：任何路由都只显示这一页，等手机扫上线码重新授权 -->
  <div v-else-if="store.revoked" class="nc-lock">
    <img class="nc-lock__logo" :src="logoSrc" alt="NoChat" />
    <div class="nc-lock__card">
      <div class="nc-lock__title">这台设备已被主设备移出</div>
      <p class="nc-lock__lead">
        开机没被移出的话可以直接用；现在请用你的手机 NoChat 扫下面的上线码重新上线。
      </p>
      <div v-if="lockBusy" class="nc-hint">正在准备上线码…</div>
      <div v-else-if="lockQr" class="nc-qr nc-qr--lock"><img :src="lockQr" alt="上线码" /></div>
      <p v-if="lockError" class="nc-hint nc-warn">{{ lockError }}</p>
      <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-4" :disabled="lockBusy" @click="makeLockQr">
        {{ lockBusy ? '正在刷新…' : '刷新上线码' }}
      </button>
    </div>
    <p class="nc-lock__foot">手机授权后，这里会自动回到主界面。</p>
  </div>

  <!-- 已确认身份的设备：刷脸门禁（不提供恢复码出口，避免覆盖身份） -->
  <div v-else-if="showFaceGate" class="nc-lock">
    <img class="nc-lock__logo" :src="logoSrc" alt="NoChat" />
    <div class="nc-lock__card">
      <div class="nc-lock__face-icon">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M9 10h.01M15 10h.01M9.5 15c1.5 1.2 3.5 1.2 5 0"/></svg>
      </div>
      <div class="nc-lock__title">刷脸进入 NoChat</div>
      <p class="nc-lock__lead">脸只用来打开这台设备，不会改掉你的身份。</p>
      <p v-if="faceError" class="nc-hint nc-warn">{{ faceError }}</p>
      <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" :disabled="faceBusy" @click="doUnlock">
        {{ faceBusy ? '正在识别…' : '刷脸进入' }}
      </button>
    </div>
  </div>

  <!-- 首次启动引导（恢复流程页面本身独立渲染） -->
  <div v-else-if="!store.myPub && !showRecovery && !showGrant" class="nc-onboard">
    <div class="nc-onboard__grid"></div>

    <aside class="nc-onboard__aside">
      <div class="nc-onboard__eyebrow">我们为什么做 NoChat</div>
      <h1 class="nc-onboard__aside-title">想聊就聊，<br/><em>去中心化永不封号</em></h1>
      <p class="nc-onboard__aside-anger">
        动不动就封号、禁言。<br/>
        这话不能说，那事不能做。<br/>
        你没有伤谁害谁，只是说了一句真心话——<strong>凭什么要看别人的脸色？</strong>
      </p>
      <p class="nc-onboard__aside-desc">
        这种憋屈，我们都受够了。所以有了 NoChat：<br/>
        没有平台，没有谁有权封你的号、禁你的言。
        它装在你自己的设备里，你和你认识的人说了算——
        <strong>你的关系，谁也拿不走。</strong>
      </p>
      <div class="nc-onboard__features">
        <div class="nc-onboard__feature">
          <span class="nc-onboard__feature-ic">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg>
          </span>
          <div><strong>这里没有裁判</strong><span>没有平台能封你、禁你、审查你</span></div>
        </div>
        <div class="nc-onboard__feature">
          <span class="nc-onboard__feature-ic">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 2.7-5 6-5s6 2 6 5"/><path d="M16 5a3 3 0 0 1 0 6M18 15c2 .7 3 2.3 3 5"/></svg>
          </span>
          <div><strong>只和认识的人</strong><span>只收通讯录里的人说的话，清清静静</span></div>
        </div>
        <div class="nc-onboard__feature">
          <span class="nc-onboard__feature-ic">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>
          </span>
          <div><strong>话是你的，不是它的</strong><span>离开手机前就锁好，中途只传密文</span></div>
        </div>
      </div>
      <p class="nc-onboard__aside-note">初心很简单：把聊天，还给普通人。代码摆在明处——github.com/dongkunjian/NoChat。</p>
    </aside>

    <div class="nc-onboard__stage">
      <div v-if="hasInvite" class="nc-onboard__invite-note">
        你的朋友邀请你加入 NoChat，先给自己建好身份，就能加他。
      </div>
      <img class="nc-onboard__logo" :src="logoSrc" alt="NoChat" />
      <div class="nc-onboard__brand">NoChat</div>
      <div class="nc-onboard__slogan">无聊一点，自由一点 · 只和自己认识的人聊天</div>
      <div class="nc-onboard__card">
        <!-- 手机端：愤怒心声 + 初心（PC 左栏已有完整版，这里只在窄屏显示） -->
        <div class="nc-card-anger">
          <div class="nc-card-anger__eyebrow">我们为什么做 NoChat</div>
          <div class="nc-card-anger__title">想聊就聊，<br/><em>去中心化永不封号</em></div>
          <ul class="nc-card-anger__list">
            <li v-for="g in grievances" :key="g">{{ g }}</li>
          </ul>
          <p class="nc-card-anger__origin">这种憋屈，我们都受够了。所以做了 NoChat——没有谁能封你的号、禁你的言，你的关系谁也拿不走。</p>
        </div>
        <div class="nc-onboard__title">欢迎来到 NoChat</div>
        <p class="nc-onboard__intro">
          你的身份在本机悄悄生成，不用手机号，也不用谁批准。
          既然来了，先把它<strong>装到桌面</strong>——下次一点就开，和 App 一样。
        </p>

        <!-- 明显的安装按钮 -->
        <button v-if="!isInstalled" class="nc-install-hero" @click="installApp">
          <span class="nc-install-hero__ic">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v3h16v-3"/></svg>
          </span>
          <span class="nc-install-hero__body">
            <strong>{{ installBusy ? '正在安装…' : '安装 NoChat 到桌面' }}</strong>
            <span>一点就开 · 离线也能用 · 不占应用商店</span>
          </span>
          <span class="nc-install-hero__go">{{ installBusy ? '…' : '安装' }}</span>
        </button>
        <div v-else class="nc-install-hero nc-install-hero--done">
          <span class="nc-install-hero__ic">✓</span>
          <span class="nc-install-hero__body"><strong>已装到桌面</strong><span>从桌面图标打开，和 App 一样顺手</span></span>
        </div>
        <p v-if="showInstallHelp" class="nc-install-help">
          用浏览器菜单里的「添加到主屏幕」即可安装；iPhone 请用 Safari 的点分享 → 添加到主屏幕。
        </p>

        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" :disabled="creating" @click="start">
          {{ creating ? '正在为你准备…' : '开始，创建我的身份' }}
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
  <div v-else-if="!showRecovery && !showGrant && (showPhrase || needConfirm)" class="nc-onboard">
    <div class="nc-onboard__grid"></div>

    <aside class="nc-onboard__aside">
      <h1 class="nc-onboard__aside-title">这 12 个词，<br/><em>就是你的 NoChat 身份。</em></h1>
      <p class="nc-onboard__aside-desc">
        它只出现这一次。抄在纸上、收好，就是给自己留了一条回去的路。
        换设备时凭它找回身份和通讯录——聊过的字句，只留在当时那台设备上。
      </p>
      <ul class="nc-onboard__aside-points">
        <li>只展示这一次，之后不再显示</li>
        <li>别发给任何人，也别发到任何群聊</li>
        <li>丢了它，这个身份上的通讯录再也找不回来</li>
      </ul>
      <div class="nc-tutorial nc-tutorial--aside">
        <div class="nc-tutorial__title">恢复码使用教程</div>
        <section v-for="(s, i) in tutorial" :key="i" class="nc-tutorial__section">
          <h3>{{ i + 1 }}. {{ s.title }}</h3>
          <p>{{ s.body }}</p>
        </section>
      </div>
    </aside>

    <div class="nc-onboard__stage">
      <img class="nc-onboard__logo nc-onboard__logo--sm" :src="logoSrc" alt="NoChat" />
      <div class="nc-onboard__brand nc-u-title-lg">抄好你的恢复码</div>
      <div class="nc-onboard__slogan">只展示这一次，收好它，就收好了你的身份</div>
      <div class="nc-onboard__card">
        <div class="nc-warning-box nc-u-mb-3">
          别急着往下走：这 12 个词丢了，你这台设备上的通讯录将永久消失，谁也找不回来。
        </div>
        <p class="nc-warning-line">❗ 写下之前，别关掉这一页——它不会再显示第二次。</p>
        <div class="nc-phrase">
          <div v-for="(w, i) in phraseWords" :key="i" class="nc-phrase__word">
            <span class="nc-phrase__no">{{ String(i + 1).padStart(2, '0') }}</span><span>{{ w }}</span>
          </div>
        </div>
        <button class="nc-btn nc-btn--secondary nc-btn--block" @click="copyPhrase">
          {{ copied ? '已复制！现在就抄到纸上' : '复制恢复码' }}
        </button>
        <p class="nc-warning-copy">光复制不算收好：抄到纸上或离线存好，别只留在剪贴板里。</p>
        <label class="nc-check nc-check--strong">
          <input type="checkbox" v-model="confirmed" /> 我已抄好并离线收好；我明白丢了它，这个身份的通讯录就再也找不回来。
        </label>
        <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="!confirmed" @click="enterMain">
          收好了，开始聊天
        </button>
        <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
      </div>
      <div class="nc-onboard__manifesto">
        <div class="nc-onboard__manifesto-title">关于 NoChat</div>
        <p>没有主人，也没有中心。它装在每台用它的设备上，由使用它的人共同撑起来——没有谁能关掉它，或拿走你的关系。</p>
        <p>消息离开你的手机前就已锁好，中途只传密文。完整代码公开在 github.com/dongkunjian/NoChat，谁都能查看。</p>
      </div>
      <div class="nc-tutorial nc-tutorial--mobile">
        <div class="nc-tutorial__title">恢复码使用教程</div>
        <section v-for="(s, i) in tutorial" :key="i" class="nc-tutorial__section">
          <h3>{{ i + 1 }}. {{ s.title }}</h3>
          <p>{{ s.body }}</p>
        </section>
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
                <div class="nc-list-item__desc">分享我的码，或请求加别人</div>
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

  <div v-if="globalToast" class="nc-toast">{{ globalToast }}</div>
</template>
