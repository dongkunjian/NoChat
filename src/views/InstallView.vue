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

onMounted(refreshGuide)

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
  <section class="nc-page nc-page--list install">
    <img class="install__logo" :src="logoSrc" alt="NoChat" />

    <template v-if="desktopMode">
      <h2 class="install__h2">在这台电脑 / 平板上使用 NoChat</h2>
      <p class="install__tag">电脑和平板不单独创建身份。下面两种方式互相独立，请按你的情况选一个。</p>

      <div class="install__card">
        <h3>方式一 · 手机上已有 NoChat</h3>
        <p>用手机上的 NoChat 扫描二维码，把这台电脑加到你的账号里，聊天记录随身份同步。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block" @click="router.push('/add-device')">用手机扫码登录这台电脑</button>
        <button class="install__link" style="margin-top:8px" @click="router.push('/recovery')">已有 12 个词，直接恢复</button>
      </div>

      <div class="install__card">
        <h3>方式二 · 把 NoChat 安装到这台电脑</h3>
        <template v-if="installed || guide.kind === 'installed'">
          <p>已安装到这台电脑。请用手机上的 NoChat 扫码登录。</p>
          <button class="nc-btn nc-btn--secondary nc-btn--block" @click="router.push('/add-device')">用手机扫码登录</button>
        </template>
        <template v-else-if="guide.canOneTap">
          <p>把 NoChat 作为桌面应用安装（PWA），不占浏览器标签、离线也能打开。</p>
          <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="busy" @click="installNow">{{ busy ? '安装中…' : '一键安装到这台电脑' }}</button>
        </template>
        <template v-else-if="guide.kind === 'desktop-chromium'">
          <p>点地址栏右侧的安装图标，或浏览器菜单 →「安装 NoChat」。</p>
        </template>
        <template v-else>
          <p>当前浏览器不支持安装 PWA，请改用 Chrome / Edge 打开后再安装；也可以直接在本页使用，无需安装。</p>
        </template>
        <p class="install__hint">安装 PWA 只把应用装到电脑，不会创建新身份；装好后仍需用手机扫码登录。</p>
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
</style>
