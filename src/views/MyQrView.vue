<script setup lang="ts">
// 我的二维码（画布 #my-qr，01 篇 S23）
//
// 画布结构（逐像素照做）：
//   navbar「我的二维码」+ 右侧一个「扫一扫」图标
//   .me-line  头像 50×50 r7 / 名字 17-600 / 「NC号：xxx」12 号 --text-3
//   .qr-card  纯白卡里一张 186×186 的码（永远深色前景 + 白底，暗色模式也不变浅）
//   .qr-tip   「别人扫这张码，只会看到我的 NC号名片；要加好友，必须我本人同意。」
//   .qr-acts  「扫一扫」（描边）+「保存图片」（实心），各占一半
//
// 码里装的是签名名片链接（inviteUrl）：扫到的人打开是「加我为好友」流程，
// 看到的是我的名片，通不通过由我决定——不是把身份码摊在码里。
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { getProfile } from '../core/db'
import { inviteUrl } from '../core/config'
import { makeQr } from '../core/qr'
import { useI18n } from '../i18n/composables/useI18n'

const router = useRouter()
const store = useAppStore()
const { t, locale } = useI18n()

const myName = ref('')
const myAvatar = ref('')
const qr = ref('')
const busy = ref(false)
const toast = ref('')
const savedFlash = ref(false)

const displayNC = computed(() => store.myNC || '')
const shownName = computed(() => myName.value || t('me.title'))
// 译文含 <br />：按标记切段插值，禁 v-html
const tipParts = computed(() => t('qr.tip').split(/<br \/>/))

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}

async function build() {
  busy.value = true
  try {
    if (store.myPub) {
      const p = await getProfile(store.myPub)
      myName.value = p?.displayName || ''
      myAvatar.value = p?.avatar || ''
    }
    // 名片带昵称签名，码里的内容才认得出是谁
    const card = JSON.stringify(await store.myCard(shownName.value))
    qr.value = await makeQr(inviteUrl(card), { width: 372, margin: 2 })
  } catch {
    qr.value = ''
    flash(t('qr.buildFail'))
  } finally {
    busy.value = false
  }
}

function saveImage() {
  if (!qr.value) { flash(t('qr.notReady')); return }
  const a = document.createElement('a')
  a.href = qr.value
  a.download = `NoChat-${displayNC.value || t('me.myQr')}.png`
  document.body.appendChild(a)
  a.click()
  a.remove()
  // 画布：按下去先变「已保存」，2.2 秒后复原，同时浮一句提示
  savedFlash.value = true
  setTimeout(() => { savedFlash.value = false }, 2200)
  flash(t('qr.saved'))
}

onMounted(build)
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
      <span class="nc-header__title">{{ t('me.myQr') }}</span>
      <button class="nc-icon-btn" aria-label="扫一扫" @click="router.push('/add-friend/scan')">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M4 12v7a1 1 0 0 0 1 1h7" /><path d="M20 12V5a1 1 0 0 0-1-1h-7" />
          <path d="M8 8h8v8H8z" opacity=".55" />
        </svg>
      </button>
    </header>

    <div class="nc-page__body nc-page__scroll q-page">
      <!-- 画布 .me-line -->
      <div class="q-me">
        <span class="q-me__av">
          <img v-if="myAvatar" :src="myAvatar" :alt="shownName" />
          <template v-else>{{ shownName.slice(0, 1) }}</template>
        </span>
        <div class="q-me__meta">
          <div class="q-me__nm">{{ shownName }}</div>
          <div class="q-me__no">{{ displayNC ? t('qr.ncLabel', { nc: displayNC }) : t('qr.noNcYet') }}</div>
        </div>
      </div>

      <!-- 画布 .qr-card：纯白卡 + 186 码 -->
      <div class="q-card">
        <img v-if="qr" :src="qr" alt="我的二维码" />
        <div v-else class="q-card__ph" aria-hidden="true">
          <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" />
            <rect x="3" y="14" width="7" height="7" /><path d="M14 14h3v3h-3zM19 14h2M14 19h3M19 17v4" />
          </svg>
        </div>
      </div>

      <p class="q-tip">{{ tipParts[0] }}<br />{{ tipParts[1] }}</p>

      <div class="q-acts">
        <button class="nc-btn q-act q-act--line" @click="router.push('/add-friend/scan')">{{ t('friend.scan.title') }}</button>
        <button class="nc-btn nc-btn--primary q-act" :disabled="busy || !qr" @click="saveImage">
          {{ savedFlash ? t('qr.savePressed') : t('me.qrSave') }}
        </button>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<style scoped>
/* 画布 #my-qr .qrpage：垂直居中、padding-bottom 6，外层 formpage padding 16 */
.q-page {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 16px 16px calc(16px + 6px);
}

/* 画布 .me-line：gap 11、头像 50 r7、名 17-600、号 12 --text-3 margin-top 3 */
.q-me { display: flex; align-items: center; gap: 11px; margin: 18px 0 16px; }
.q-me__av {
  width: 50px; height: 50px; flex: 0 0 50px; border-radius: 7px; overflow: hidden;
  display: flex; align-items: center; justify-content: center;
  background: var(--primary-soft); color: var(--primary); font-size: 20px; font-weight: 600;
}
.q-me__av img { width: 100%; height: 100%; object-fit: cover; display: block; }
.q-me__nm { font-size: 17px; font-weight: 600; color: var(--text); }
.q-me__no { font-size: 12px; color: var(--text-tertiary); margin-top: 3px; }

/* 画布 .qr-card：白底 radius 12 padding 18；#my-qr 里码区 186×186。
   卡面永远 --qr-bg 白底（暗色模式也不变浅），摄像头只认对比度。 */
.q-card {
  display: inline-flex; align-items: center; justify-content: center;
  padding: 18px; background: var(--qr-bg); border-radius: 12px;
}
.q-card img { display: block; width: 186px; height: 186px; }
.q-card__ph { width: 186px; height: 186px; display: flex; align-items: center; justify-content: center; color: var(--qr-fg); }

/* 画布 .qr-tip：13 号 --text-2 居中 1.6，最大宽 300 */
.q-tip {
  margin: 13px 0 0; max-width: 300px;
  font-size: 13px; line-height: 1.6; color: var(--text-secondary); text-align: center;
}

/* 画布 .qr-acts：flex gap 10、整宽、margin-top 20，两个按钮各 flex:1 */
.q-acts { display: flex; gap: 10px; width: 100%; margin-top: 20px; }
.q-act { flex: 1; min-height: 48px; }

/* 画布 .btn-line：白底、--brand-deep 字、--brand-line 描边（与右侧实心主按钮配对） */
.q-act--line {
  background: var(--surface); color: var(--primary-deep);
  border: 1px solid var(--brand-line);
}
.q-act--line:hover:not(:disabled) { background: var(--surface); filter: brightness(.98); }
</style>
