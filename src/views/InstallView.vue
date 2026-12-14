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
import { useRouter } from 'vue-router'
import { doInstall, getInstallState } from '../core/install'
import { detectInstallGuide, type InstallGuide } from '../core/install-guide'
import { useI18n } from '../i18n/composables/useI18n'

const router = useRouter()
const { t } = useI18n()
const logoSrc = (window as any).__NC_LOGO__ || (import.meta.env.BASE_URL + 'nc-logo-vector.svg')

const installed = ref(false)
const busy = ref(false)
const note = ref('')
const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
const guide = ref<InstallGuide>(detectInstallGuide({ ua }))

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
