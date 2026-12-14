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
import { detectInstallGuide, type InstallGuide } from '../core/install-guide'
import { VERSION } from '../core/update'
import { useI18n } from '../i18n/composables/useI18n'

const router = useRouter()
const route = useRoute()
const { t } = useI18n()
const logoSrc = (window as any).__NC_LOGO__ || (import.meta.env.BASE_URL + 'nc-logo-vector.svg')

const installed = ref(false)
const busy = ref(false)
const note = ref('')
const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
const guide = ref<InstallGuide>(detectInstallGuide({ ua }))
const desktopMode = computed(() => route.query.mode === 'desktop' || guide.value.platform === 'desktop')

function refreshGuide() {
  let state: { prompt: unknown; installed: boolean } = { prompt: null, installed: false }
  try { state = getInstallState() } catch { /* 老浏览器 */ }
  installed.value = !!state.installed
  let displayStandalone = false
  try { displayStandalone = !!window.matchMedia && window.matchMedia('(display-mode: standalone)').matches } catch { /* ignore */ }
  guide.value = detectInstallGuide({
    ua,
    touchPoints: typeof navigator !== 'undefined' ? (navigator as Navigator & { maxTouchPoints?: number }).maxTouchPoints || 0 : 0,
    standalone: typeof navigator !== 'undefined' && (navigator as Navigator & { standalone?: boolean }).standalone === true,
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
    if (r === 'accepted') { installed.value = true; note.value = '已安装到桌面' }
    else if (r === 'dismissed') note.value = '已取消安装，可随时按下面的步骤手动安装'
    else { note.value = '' }
    refreshGuide()
  } finally { busy.value = false }
}

function goIdentity() { router.push('/identity/create') }
function goRecover() { router.push('/recovery') }
</script>

<template>
  <section class="nc-page nc-page--list install" :class="{ 'install--desktop': desktopMode }">
    <img v-if="!desktopMode" class="install__logo" :src="logoSrc" alt="NoChat" />

    <template v-if="desktopMode">
      <div class="pcw">
        <header v-if="guide.kind !== 'installed' && !installed" class="pcw__bar">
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
            <p class="pcw__sub">请选择一种接入方式</p>
            <div class="pcw__cards">
              <section class="pcw-card">
                <div class="pcw-card__icon"><NcIcon name="qr-code" :size="28" /></div>
                <h3>用手机扫码接入</h3>
                <p>登录码接入：手机出身份，电脑出登录码；手机扫码并核对 12 词身份码后才接入。</p>
                <button class="pcw-card__btn pcw-card__btn--primary" @click="router.push('/add-device?role=new')">扫码 / 出登录码</button>
              </section>
              <section class="pcw-card">
                <div class="pcw-card__icon"><NcIcon name="key-round" :size="28" /></div>
                <h3>输入身份码</h3>
                <p>用之前保存的 12 个词接入；通讯录会同步，聊天记录不会。</p>
                <button class="pcw-card__btn" @click="router.push('/identity/input')">输入身份码</button>
              </section>
            </div>
            <div class="pcw__install">
              <template v-if="installed || guide.kind === 'installed'">已安装到这台电脑 · PWA</template>
              <template v-else-if="guide.canOneTap"><button class="install__link" :disabled="busy" @click="installNow">{{ busy ? '安装中…' : '安装 NoChat 到这台电脑（PWA）' }}</button></template>
              <template v-else-if="guide.kind === 'desktop-chromium'">Chrome：点地址栏右侧「安装」图标，或 ⋮ →「投放、保存和分享」→「将页面安装为应用」；Edge：⋯ →「应用」→「将此站点作为应用安装」</template>
              <template v-else>当前浏览器不支持安装 PWA；建议用 Chrome / Edge 打开，或直接在本页使用</template>
            </div>
            <p class="pcw__note">聊天记录不会同步到电脑，历史消息仍留在手机</p>
          </main>
        </div>
      </div>
    </template>
    <template v-else>
    <h2 class="install__h2">{{ t('install.title') }}</h2>
    <p class="install__tag">{{ t('install.desc') }}</p>

    <button v-if="guide.canOneTap" class="install__main" :disabled="busy" @click="installNow">
      {{ guide.title }}
    </button>
    <button v-else-if="installed || guide.kind === 'installed'" class="install__main install__main--done" disabled>
      <NcIcon name="check" :size="18" />
      已安装到桌面
    </button>

    <p v-if="note" class="install__hint">{{ note }}</p>
    <div v-if="guide.steps.length" class="install__steps">
      <p class="install__steps-title">{{ guide.title }}</p>
      <ol>
        <li v-for="(step, i) in guide.steps" :key="i">{{ step }}</li>
      </ol>
      <p v-if="guide.note" class="install__hint">{{ guide.note }}</p>
    </div>

    <div class="install__note">
      <NcIcon name="shield" :size="18" class="install__note-ico" />
      <div class="install__note-body">
        <span>{{ t('install.note1') }}</span>
        <span>{{ t('install.note2') }}</span>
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
