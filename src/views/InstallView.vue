<script setup lang="ts">
import NcIcon from '../components/NcIcon.vue'
// 安装 / 更新入口页 · 路由 /install（2026-12-14 老板实测后新增）
//
// 为什么要这一页：老板在手机上删掉桌面图标后，用浏览器打开站点，页面直接把他推到
// 「创建身份」——他以为身份丢了。真实情况是身份在已安装的 App 里，浏览器是另一个存储。
// 所以手机 + 无身份 + 不在独立窗口时，先停在这一页，让用户自己选：
//   1) 装到桌面（拿到 install prompt 就一键装，拿不到就按机型给步骤）
//   2) 我已有身份（去接入 12 词身份码）
//   3) 创建新身份
// 铁律：这一页不许自动创建身份、不许自动弹相机。
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { doInstall, getInstallState } from '../core/install'
import { detectInstallGuide, desktopInstallInstructions, type InstallGuide } from '../core/install-guide'
import { VERSION } from '../core/update'
import { useI18n } from '../i18n/composables/useI18n'

const router = useRouter()
const route = useRoute()
const { t } = useI18n()
const logoSrc = (window as any).__NC_LOGO__ || (import.meta.env.BASE_URL + 'nc-logo-vector.svg')

const installed = ref(false)
const standalone = ref(false)
const busy = ref(false)
const note = ref('')
const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''

/**
 * 手机侧三环境（设计稿 NC-400 / NC-401 / NC-402），按 UA 判定：
 *   inapp   内置浏览器（微信 / QQ / UC / 微博 / 支付宝）——最优先，它连「添加到主屏幕」都没有；
 *   ios     iPhone / iPad / iPod；
 *   android 其余安卓；
 *   other   其它（走原来那套通用引导）。
 * 只用于这一段手机文案与按钮分支，不碰桌面引导（desktopGuideMode / 状态 A、B）的逻辑。
 */
type MobileEnv = 'inapp' | 'ios' | 'android' | 'other'
const INAPP_UA = /MicroMessenger|QQ\/|MQQBrowser|UCBrowser|Weibo|AlipayClient/i
function detectMobileEnv(value: string): MobileEnv {
  if (INAPP_UA.test(value)) return 'inapp'
  if (/iPhone|iPad|iPod/i.test(value)) return 'ios'
  if (/Android/i.test(value)) return 'android'
  return 'other'
}
const mobileEnv = computed<MobileEnv>(() => detectMobileEnv(ua))
/** iOS 的主按钮点下去才展开「分享 → 添加到主屏幕」的详细步骤（iOS 无法用代码唤起安装） */
const showSteps = ref(false)
const guide = ref<InstallGuide>(detectInstallGuide({ ua }))
/**
 * 平板（iPad / Android 平板 / iPadOS 伪装 Mac + 触控）= 消费端，只接入：
 * 不画安装引导、不给「创建新身份」入口（派工裁决⑤ / 批 1 NC-421~424）。
 */
const isTabletUA = /iPad|Tablet|PlayBook|Silk/i.test(ua)
  || (/Macintosh/i.test(ua) && typeof navigator !== 'undefined'
    && ((navigator as Navigator & { maxTouchPoints?: number }).maxTouchPoints || 0) > 1)
const tabletMode = computed(() => isTabletUA)
const desktopMode = computed(() => route.query.mode === 'desktop' || guide.value.platform === 'desktop' || tabletMode.value)
/** 桌面浏览器「安装到电脑」分步引导（按 Chrome / Edge / Opera / Firefox 给不同步骤） */
const desktopSteps = computed(() => desktopInstallInstructions(ua))
/**
 * 桌面端两种状态（老板 2026-12-14 晚实测要求）：
 *   · 浏览器标签页 + 未安装 PWA → 先显示「安装引导页」（把 NoChat 安装到这台电脑）；
 *   · 已安装 PWA（独立窗口）或用户主动选「直接接入」→ 显示「这台电脑还没有身份」接入页。
 */
// 平板不画安装引导：直接进「接入方式选择」（NC-421/422）
const desktopGuideMode = computed(() => desktopMode.value && !standalone.value && route.query.login !== '1' && !tabletMode.value)

/* ---- 手机侧文案：三种环境各一套（设计稿 NC-400 / NC-401 / NC-402），全部走 i18n ---- */
const isInstalled = computed(() => installed.value || guide.value.kind === 'installed')
/** 内置浏览器连菜单入口都没有，只能在页内给「换个浏览器打开」的说明 */
const envTitle = computed(() => (mobileEnv.value === 'inapp' ? t('install.env.inapp.title') : t('install.title')))
const envSub = computed(() => {
  if (mobileEnv.value === 'inapp') return t('install.env.inapp.sub')
  if (mobileEnv.value === 'ios') return t('install.env.ios.sub')
  if (mobileEnv.value === 'android') return t('install.env.android.sub')
  return t('install.desc')
})
const envCta = computed(() => {
  if (mobileEnv.value === 'inapp') return t('install.env.inapp.cta')
  if (mobileEnv.value === 'ios') return t('install.env.ios.cta')
  if (mobileEnv.value === 'android') return t('install.env.android.cta')
  return t('install.cta')
})
/**
 * 主按钮只在「点下去真有事发生」时出现：
 *   · 内置浏览器 → 拷走本页链接（用户自己在 ⋯ 里换 Safari / Chrome 打开），绝不用 window.open 跳外部；
 *   · iOS → 展开「分享 → 添加到主屏幕」步骤（iOS 没有可编程安装接口）；
 *   · Android → 只有真拿到 beforeinstallprompt 才显示一键安装；没有就**不显示假按钮**，改给手动步骤。
 */
const showMainCta = computed(() => {
  if (isInstalled.value) return false
  if (mobileEnv.value === 'android') return guide.value.canOneTap
  return true
})
const envHint = computed(() => {
  if (mobileEnv.value === 'inapp') return t('install.env.inapp.hint')
  if (mobileEnv.value === 'android' && guide.value.canOneTap) return t('install.env.android.hint')
  return ''
})
const envNote1 = computed(() => (mobileEnv.value === 'inapp' ? t('install.env.inapp.note1') : t('install.note1')))
const envNote2 = computed(() => (mobileEnv.value === 'inapp' ? t('install.env.inapp.note2') : t('install.note2')))
/** 手动步骤块：安卓没有一键安装时必须给，内置浏览器给了也没用，iOS 点主按钮后展开 */
const stepsVisible = computed(() => {
  if (showSteps.value) return guide.value.steps.length > 0
  if (isInstalled.value) return false
  if (mobileEnv.value === 'android') return !guide.value.canOneTap && guide.value.steps.length > 0
  if (mobileEnv.value === 'inapp') return false
  return mobileEnv.value === 'other' && guide.value.steps.length > 0
})

/** 内置浏览器：把本页链接复制走，让用户自己在系统浏览器里粘贴打开（不跳外部浏览器） */
async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href)
    note.value = t('common.copied')
  } catch {
    note.value = t('common.copyFail')
  }
}

/** 手机侧主按钮：按环境分发，三套文案三件真事，没有一件是假装能装 */
function onMainCta() {
  if (mobileEnv.value === 'inapp') { void copyLink(); return }
  if (mobileEnv.value === 'ios') { showSteps.value = true; return }
  if (mobileEnv.value === 'android' || guide.value.canOneTap) { void installNow(); return }
  showSteps.value = true
}

function refreshGuide() {
  let state: { prompt: unknown; installed: boolean } = { prompt: null, installed: false }
  try { state = getInstallState() } catch { /* 老浏览器 */ }
  let displayStandalone = false
  try { displayStandalone = !!window.matchMedia && (window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches) } catch { /* ignore */ }
  const navStandalone = typeof navigator !== 'undefined' && (navigator as Navigator & { standalone?: boolean }).standalone === true
  standalone.value = displayStandalone || navStandalone
  installed.value = !!state.installed
  guide.value = detectInstallGuide({
    ua,
    touchPoints: typeof navigator !== 'undefined' ? (navigator as Navigator & { maxTouchPoints?: number }).maxTouchPoints || 0 : 0,
    standalone: navStandalone,
    displayModeStandalone: displayStandalone,
    hasInstallPrompt: !!state.prompt,
  })
}

onMounted(() => {
  refreshGuide()
  // 已装 PWA（standalone）由系统窗口提供标题栏，不再让 document.title 显示“安装 NoChat”。
  if (desktopMode.value && (installed.value || guide.value.kind === 'installed')) {
    try { document.title = 'NoChat' } catch { /* ignore */ }
  }
})

async function installNow() {
  if (busy.value) return
  busy.value = true
  try {
    const r = await doInstall()
    if (r === 'accepted') { installed.value = true; note.value = t('install.done') }
    else if (r === 'dismissed') note.value = t('common.cancel')
    else { note.value = '' }
    refreshGuide()
  } finally { busy.value = false }
}

function goIdentity() { router.push('/identity/create') }
function goRecover() { router.push('/recovery') }
/** 暂时不安装：从安装引导页进入「这台电脑还没有身份」接入页 */
function continueToLogin() { router.replace('/install?mode=desktop&login=1') }
/** 从接入页返回安装引导页 */
function goInstallGuide() { router.replace('/install?mode=desktop') }
</script>

<template>
  <section class="nc-page nc-page--list install" :class="{ 'install--desktop': desktopMode }">
    <img v-if="!desktopMode" class="install__logo" :src="logoSrc" alt="NoChat" />

    <template v-if="desktopMode">
      <!-- 状态 A：桌面浏览器标签页、未安装 PWA → 安装引导页（主目标：安装到电脑） -->
      <div v-if="desktopGuideMode" class="pcw pcw--guide">
        <header class="pcw__bar">
          <img class="pcw__bar-logo" :src="logoSrc" alt="NoChat" />
          <span>NoChat</span>
        </header>
        <div class="pcw__body">
          <aside class="pcw__brand">
            <img class="pcw__logo" :src="logoSrc" alt="NoChat" />
            <h1>NoChat</h1>
            <p v-for="line in ['分布式中继 无官方服务器','数据存本地 安全自己决定','永远不封号 去中心化设计','人人可维护 代码永远开源']" :key="line" class="pcw__manifesto">{{ line }}</p>
            <div class="pcw__rule"></div>
            <p class="pcw__brand-note">12 词身份码只在本机校验</p>
            <p class="pcw__brand-note">v{{ VERSION }} · 开源客户端 · 无账号体系</p>
          </aside>
          <main class="pcw__main pcw__main--guide">
            <div class="pcw-guide">
              <p class="pcw-guide__kicker">尚未安装到这台电脑</p>
              <h2 class="pcw-guide__h2">{{ guide.installable ? '把 NoChat 安装到这台电脑' : '改用 Chrome / Edge 安装' }}</h2>
              <p class="pcw__sub">{{ guide.installable ? '安装后从桌面或开始菜单直接打开，独立窗口运行；不必每次开浏览器找网址。' : '当前浏览器不支持一键安装，桌面版建议用 Chrome 或 Edge；也可以直接在浏览器里用。' }}</p>

              <!-- NC-415/416 已安装成功态 -->
              <div v-if="installed" class="pcw-guide__done">
                <p>✓ 已安装到这台电脑，请从桌面或开始菜单打开 NoChat</p>
                <p class="pcw-guide__done-sub">安装后每次从桌面图标打开，独立窗口运行；本页可以关闭。</p>
                <button class="install__link" @click="continueToLogin">已在独立窗口打开？直接接入已有身份 →</button>
              </div>
              <button v-else-if="guide.canOneTap" class="pcw-guide__cta" :disabled="busy" @click="installNow">
                {{ busy ? '正在唤起安装…' : '安装 NoChat 到这台电脑' }}
              </button>
              <p v-if="guide.canOneTap && !installed" class="pcw-guide__hint">点上方按钮即可安装（浏览器支持一键安装时）</p>
              <p v-if="note" class="pcw-guide__hint">{{ note }}</p>

              <!-- NC-413/414 无安装事件 / NC-329/330 的兜底步骤 -->
              <section v-if="!installed" class="pcw-guide__steps">
                <h3>{{ guide.canOneTap ? '如果浏览器没有弹出安装按钮' : desktopSteps.title }}</h3>
                <ol>
                  <li v-for="(st, i) in desktopSteps.steps" :key="i">{{ st }}</li>
                </ol>
                <p class="pcw-guide__hint">{{ desktopSteps.note }}</p>
              </section>

              <p class="pcw-guide__why">为什么要安装：桌面图标 + 独立窗口 + 离线可用。数据仍只存在本机，聊天记录不会从手机同步。</p>

              <div class="pcw-guide__alt">
                <button class="install__link" @click="continueToLogin">暂时不安装？直接接入已有身份（扫码 / 输入身份码）→</button>
              </div>
            </div>
          </main>
        </div>
      </div>

      <!-- 状态 B：已装 PWA 独立窗口，或用户在浏览器里选择“直接接入” → 接入方式选择页 -->
      <div v-else class="pcw">
        <header v-if="!standalone && !installed && !tabletMode" class="pcw__bar">
          <img class="pcw__bar-logo" :src="logoSrc" alt="NoChat" />
          <span>NoChat</span>
        </header>
        <div class="pcw__body">
          <aside class="pcw__brand">
            <img class="pcw__logo" :src="logoSrc" alt="NoChat" />
            <h1>NoChat</h1>
            <p v-for="line in ['分布式中继 无官方服务器','数据存本地 安全自己决定','永远不封号 去中心化设计','人人可维护 代码永远开源']" :key="line" class="pcw__manifesto">{{ line }}</p>
            <div class="pcw__rule"></div>
            <p class="pcw__brand-note">12 词身份码只在本机校验</p>
            <p class="pcw__brand-note">v{{ VERSION }} · 开源客户端 · 无账号体系</p>
          </aside>
          <main class="pcw__main">
            <h2>这台电脑还没有身份</h2>
            <p class="pcw__sub">用手机上的 NoChat 接入，或输入 12 词身份码</p>
            <div class="pcw__cards">
              <section class="pcw-card">
                <div class="pcw-card__icon"><NcIcon name="qr-code" :size="28" /></div>
                <h3>登录码接入</h3>
                <p>手机出身份，电脑出登录码；手机扫码并核对 12 词身份码后才接入。</p>
                <button class="pcw-card__btn pcw-card__btn--primary" @click="router.push('/add-device?role=new')">显示登录码</button>
              </section>
              <section class="pcw-card">
                <div class="pcw-card__icon"><NcIcon name="key-round" :size="28" /></div>
                <h3>输入身份码接入</h3>
                <p>用之前保存的 12 个词接入；通讯录/群/动态同步，聊天记录不同步。</p>
                <button class="pcw-card__btn" @click="router.push('/identity/input')">输入身份码</button>
              </section>
            </div>
            <p class="pcw-guide__why">接入后：通讯录 / 群 / 动态会同步；聊天记录不同步（留在原设备）。</p>
            <p class="pcw-guide__why">手机上还没有 NoChat？用手机浏览器打开同一网址安装。</p>
            <div class="pcw__install">
              <template v-if="installed || standalone">已安装到这台电脑 · PWA</template>
              <template v-else-if="!tabletMode"><button class="install__link" @click="goInstallGuide">← 返回安装引导</button></template>
            </div>
          </main>
        </div>
      </div>
    </template>
    <template v-else>
    <h2 class="install__h2">{{ envTitle }}</h2>
    <p class="install__tag">{{ envSub }}</p>

    <!-- 主按钮按环境给三套文案（NC-400/401/402）：没有可用安装接口时宁可不给按钮，也不假装能装 -->
    <button v-if="showMainCta" class="install__main" :disabled="busy" @click="onMainCta">
      {{ envCta }}
    </button>
    <button v-else-if="isInstalled" class="install__main install__main--done" disabled>
      <NcIcon name="check" :size="18" />
      {{ t('install.done') }}
    </button>

    <p v-if="envHint" class="install__hint">{{ envHint }}</p>
    <p v-if="note" class="install__hint">{{ note }}</p>
    <div v-if="stepsVisible" class="install__steps">
      <p class="install__steps-title">{{ guide.title }}</p>
      <ol>
        <li v-for="(step, i) in guide.steps" :key="i">{{ step }}</li>
      </ol>
      <p v-if="guide.note" class="install__hint">{{ guide.note }}</p>
    </div>

    <div class="install__note">
      <NcIcon name="shield" :size="18" class="install__note-ico" />
      <div class="install__note-body">
        <span>{{ envNote1 }}</span>
        <span>{{ envNote2 }}</span>
      </div>
    </div>

    <div class="install__links">
      <button class="install__link" @click="goRecover">{{ t('install.have') }}</button>
      <span class="install__sep">·</span>
      <button class="install__link" @click="goIdentity">{{ t('install.create') }}</button>
    </div>
    </template>
  </section>
</template>

<style scoped>
.install {
  flex: 1; display: flex; flex-direction: column; align-items: center;
  padding: 96px 24px 32px; background: var(--bg); text-align: center;
}
.install--desktop { position: fixed; inset: 0; padding: 0; display: block; overflow: auto; background: #fff; text-align: left; z-index: 40; }
.install--desktop .pcw { height: 100%; min-height: 100%; }
.install__logo { width: 70px; height: 70px; border-radius: 16px; flex: none; }
.install__h2 { margin: 30px 0 0; font-size: 22px; line-height: 29px; font-weight: 700; color: var(--text); }
.install__tag { margin: 9px 0 0; max-width: 308px; font-size: 14px; line-height: 22px; color: var(--text-secondary); }
.install__main {
  width: calc(100% - 16px); min-height: 48px; margin-top: 56px;
  display: flex; align-items: center; justify-content: center; gap: 6px;
  background: var(--primary); color: var(--on-primary); border: none; border-radius: 12px;
  font-size: 16px; font-weight: 600; font-family: inherit; cursor: pointer;
}
.install__main--done { background: #ededed; color: var(--text); }
.install__hint { margin: 14px 0 0; max-width: 300px; font-size: 12px; line-height: 18px; color: var(--text-tertiary); }
.install__steps { width: 100%; margin-top: 24px; padding: 14px 16px; text-align: left; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; }
.install__steps-title { margin: 0 0 8px; font-size: 14px; font-weight: 600; color: var(--text); }
.install__card { width: 100%; margin-top: 14px; padding: 16px; text-align: left; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; }
.install__card h3 { margin: 0 0 6px; font-size: 15px; font-weight: 600; color: var(--text); }
.install__card p { margin: 0 0 10px; font-size: 13px; line-height: 1.7; color: var(--text-secondary); }
.install__steps ol { margin: 0; padding-left: 20px; font-size: 13px; line-height: 1.9; color: var(--text-secondary); }
.install__note {
  width: 100%; min-height: 92px; margin-top: 26px; padding: 18px 16px;
  display: flex; align-items: flex-start; gap: 11px; text-align: left;
  background: var(--surface); border: 1px solid var(--border); border-radius: 12px;
}
.install__note-ico { flex: none; color: var(--primary); margin-top: 1px; }
.install__note-body { display: flex; flex-direction: column; gap: 3px; font-size: 12px; line-height: 16px; color: var(--text-secondary); }
.install__links { margin-top: auto; padding-top: 28px; display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--text-tertiary); }
.install__link { background: none; border: none; padding: 6px; font-size: 13px; color: var(--primary); font-family: inherit; cursor: pointer; }
.install__sep { color: var(--text-tertiary); }

/* PC 欢迎页，按 FigCraft NC-329 / 平板 NC-317 自适应 */
.pcw { width:100%; flex:1; display:flex; flex-direction:column; background:#fff; color:#111318; text-align:left; }
.pcw__bar { height:38px; flex:none; display:flex; align-items:center; gap:8px; padding:0 16px; border-bottom:1px solid #e5e5e5; font-size:13px; font-weight:600; color:#111318; }
.pcw__bar-logo { width:18px; height:18px; border-radius:4px; }
.pcw__body { flex:1; min-height:0; display:flex; }
.pcw__brand { width:420px; flex:none; padding:54px 48px 32px; background:#f7f7f7; border-right:1px solid #e5e5e5; display:flex; flex-direction:column; }
.pcw__logo { width:64px; height:64px; border-radius:14px; display:block; }
.pcw__brand h1 { margin:22px 0 0; font-size:40px; line-height:1.1; font-weight:700; }
.pcw__manifesto { margin:10px 0 0; font-size:13px; color:#7e858f; }
.pcw__rule { height:1px; background:#e5e5e5; margin:28px 0 16px; }
.pcw__brand-note { margin:4px 0 0; font-size:12px; color:#7e858f; }
.pcw__main { flex:1; min-width:0; display:flex; flex-direction:column; align-items:center; padding:88px 48px 32px; background:#fff; }
.pcw__main h2 { margin:0; font-size:28px; line-height:1.2; font-weight:700; text-align:center; }
.pcw__sub { margin:12px 0 0; font-size:14px; color:#5f6772; }
.pcw__cards { display:grid; grid-template-columns:repeat(2, minmax(0, 400px)); gap:40px; margin-top:40px; width:100%; justify-content:center; }
.pcw-card { min-height:320px; padding:30px 24px 24px; background:#ededed; border-radius:14px; display:flex; flex-direction:column; }
.pcw-card__icon { width:56px; height:56px; border-radius:12px; background:#2f6fed; color:#fff; display:flex; align-items:center; justify-content:center; }
.pcw-card h3 { margin:20px 0 0; font-size:18px; font-weight:600; color:#111318; }
.pcw-card p { margin:10px 0 0; flex:1; font-size:13px; line-height:1.7; color:#5f6772; }
.pcw-card__btn { height:46px; width:100%; border:0; border-radius:10px; background:#ededed; color:#111318; font:inherit; font-size:15px; font-weight:600; cursor:pointer; }
.pcw-card__btn--primary { background:#2f6fed; color:#fff; }
.pcw__install { margin-top:18px; min-height:20px; font-size:12px; color:#7e858f; text-align:center; }
.pcw__install .install__link { font-size:13px; }
.pcw__note { margin:26px 0 0; font-size:12px; color:#7e858f; text-align:center; }
/* PC 安装引导页（状态 A） */
.pcw--guide .pcw__main--guide { padding: 56px 48px 32px; align-items: center; }
.pcw-guide { width: 100%; max-width: 560px; text-align: left; }
.pcw-guide__kicker { margin: 0 0 6px; font-size: 13px; font-weight: 600; color: #2f6fed; }
.pcw-guide__h2 { margin: 0; font-size: 28px; line-height: 1.2; font-weight: 700; color: #111318; }
.pcw-guide .pcw__sub { margin: 12px 0 0; text-align: left; }
.pcw-guide__cta { margin-top: 24px; width: 100%; height: 48px; border: 0; border-radius: 12px; background: #2f6fed; color: #fff; font: inherit; font-size: 16px; font-weight: 600; cursor: pointer; }
.pcw-guide__cta:disabled { opacity: .6; cursor: default; }
.pcw-guide__done { margin-top: 22px; padding: 12px 14px; border-radius: 10px; background: #e8f5ec; color: #1d7a3a; font-size: 14px; font-weight: 600; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
.pcw-guide__done p { margin: 0; }
.pcw-guide__done-sub { font-size: 12px; font-weight: 400; line-height: 1.6; color: #1d7a3a; }
.pcw-guide__hint { margin: 10px 0 0; font-size: 12px; line-height: 1.7; color: #7e858f; }
.pcw-guide__steps { margin-top: 22px; padding: 16px 18px; border: 1px solid #e5e5e5; border-radius: 12px; background: #f7f7f7; }
.pcw-guide__steps h3 { margin: 0 0 8px; font-size: 14px; font-weight: 600; color: #111318; }
.pcw-guide__steps ol { margin: 0; padding-left: 20px; font-size: 13px; line-height: 1.9; color: #3d434c; }
.pcw-guide__why { margin: 16px 0 0; font-size: 12px; line-height: 1.7; color: #7e858f; }
.pcw-guide__alt { margin-top: 18px; }
.pcw-guide__alt .install__link { padding-left: 0; }

@media (max-width: 1023px) {
  .pcw__brand { width:220px; padding:32px 24px; }
  .pcw__brand h1 { font-size:28px; }
  .pcw__brand .pcw__manifesto:nth-of-type(n+4), .pcw__brand .pcw__rule, .pcw__brand .pcw__brand-note { display:none; }
  .pcw__main { padding:48px 24px 24px; }
  .pcw__cards { gap:16px; margin-top:28px; }
  .pcw-card { padding:20px 16px; min-height:0; }
}
@media (max-width: 760px) {
  .pcw__brand { display:none; }
  .pcw__main { padding:32px 16px 20px; }
  .pcw__main h2 { font-size:22px; }
  .pcw__cards { grid-template-columns:1fr; gap:14px; margin-top:22px; max-width:400px; }
}
</style>
