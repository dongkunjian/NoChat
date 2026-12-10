<script setup lang="ts">
// 扫描身份码 · 画布 #identity-scan（01 篇 S06）
// h2 21「扫描身份码」、说明 14、取景框 210 黑底 + 四角 + 扫描线、「对准二维码，自动识别」、
// 底部「没法扫码？输入身份码」。画布口径：本机是接收方，**本机不出码**。
// 相机权限被拒 → 给「去设置开权限」+ 手动输入兜底；识别失败红条不遮取景框。
import { ref, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from '../i18n/composables/useI18n'

const router = useRouter()
const { t, locale } = useI18n()

type ScanState = 'idle' | 'starting' | 'scanning' | 'denied' | 'unsupported' | 'failed'
const state = ref<ScanState>('idle')
const message = ref('')

let stream: MediaStream | null = null
let raf = 0
const video = ref<HTMLVideoElement | null>(null)

function stop() {
  if (raf) { cancelAnimationFrame(raf); raf = 0 }
  stream?.getTracks().forEach(t => t.stop())
  stream = null
}

/** 有 BarcodeDetector 就真扫；没有就只给取景框 + 手动输入（不假成功） */
async function start() {
  state.value = 'starting'
  message.value = ''
  const hasDetector = typeof (window as any).BarcodeDetector !== 'undefined'
  if (!navigator.mediaDevices?.getUserMedia) {
    state.value = 'unsupported'
    message.value = t('identity.scan.noCamera')
    return
  }
  if (!hasDetector) {
    state.value = 'unsupported'
    message.value = t('identity.scan.noDetector')
    return
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
    state.value = 'scanning'
    if (video.value) {
      video.value.srcObject = stream
      await video.value.play().catch(() => { /* 自动播放被拦就等用户点 */ })
    }
    loop()
  } catch (e) {
    const name = e instanceof Error ? e.name : ''
    state.value = name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'failed'
    message.value = state.value === 'denied'
      ? t('identity.scan.cameraDenied')
      : t('identity.scan.cameraBusy')
  }
}

function loop() {
  const detector = new (window as any).BarcodeDetector({ formats: ['qr_code'] })
  const tick = async () => {
    if (state.value !== 'scanning' || !video.value) return
    try {
      const codes = await detector.detect(video.value)
      const raw = codes?.[0]?.rawValue
      if (typeof raw === 'string' && raw.trim()) {
        stop()
        state.value = 'idle'
        // 身份二维码里带的是身份码文本，交给输入页确认后接入
        router.replace({ path: '/identity/input', query: { code: raw.trim() } })
        return
      }
    } catch { /* 单帧失败继续扫 */ }
    raf = requestAnimationFrame(() => void tick())
  }
  void tick()
}

onMounted(start)
onUnmounted(stop)
</script>

<template>
  <section class="nc-page nc-page--list">
    <div class="nc-page__body nc-page__scroll nc-subpage">
      <button class="nc-icon-btn nc-subpage__back" aria-label="返回" @click="router.back()">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg>
      </button>

      <h2 class="nc-subpage__h2">{{ t('identity.import.scan') }}</h2>
      <div class="nc-subpage__lead">{{ t('identity.scan.lead') }}</div>

      <!-- 画布 .scan-frame：210 黑底、radius 12、四角白 26、扫描线品牌色 -->
      <div class="scan-frame">
        <video ref="video" class="scan-frame__video" playsinline muted></video>
        <span class="scan-frame__corner scan-frame__corner--tl"></span>
        <span class="scan-frame__corner scan-frame__corner--tr"></span>
        <span class="scan-frame__corner scan-frame__corner--bl"></span>
        <span class="scan-frame__corner scan-frame__corner--br"></span>
        <div class="scan-frame__line"></div>
      </div>

      <div class="scan-tip">{{ state === 'starting' ? t('identity.scan.openingCamera') : t('identity.scan.alignHint') }}</div>

      <!-- 失败/被拒：红条在取景框下面，不遮框 -->
      <p v-if="message" class="nc-warning-box scan-warn">{{ message }}</p>
      <button v-if="state === 'denied' || state === 'failed'" class="scan-retry" @click="start">{{ t('pair.cam.retry') }}</button>

      <button class="btn-main" @click="router.push('/identity/input')">{{ t('identity.scan.manualFallback') }}</button>
    </div>
  </section>
</template>

<style scoped>
/* 画布 .subpage：底 --list-bg、padding 22 24 30；返回箭头 26 */
.nc-subpage { flex: 1; overflow-y: auto; }
.nc-subpage__back {
  align-self: flex-start; width: 26px; height: 26px; padding: 0;
  color: var(--text-secondary); background: transparent; border: 0; cursor: pointer;
}

/* 画布 .scan-frame：210×210、radius 12、黑底、居中 */
.scan-frame {
  position: relative; width: 210px; height: 210px; margin: 14px auto 12px;
  border-radius: 12px; overflow: hidden; display: flex;
  align-items: center; justify-content: center;
  background: var(--toast-bg);
}
.scan-frame__video { width: 100%; height: 100%; object-fit: cover; display: block; }
/* 画布 .corner：26×26、白 3px 边框，只留两段 */
.scan-frame__corner { position: absolute; width: 26px; height: 26px; border: 3px solid var(--qr-bg); }
.scan-frame__corner--tl { top: 10px; left: 10px; border-right: none; border-bottom: none; border-radius: 5px 0 0 0; }
.scan-frame__corner--tr { top: 10px; right: 10px; border-left: none; border-bottom: none; border-radius: 0 5px 0 0; }
.scan-frame__corner--bl { bottom: 10px; left: 10px; border-right: none; border-top: none; border-radius: 0 0 0 5px; }
.scan-frame__corner--br { bottom: 10px; right: 10px; border-left: none; border-top: none; border-radius: 0 0 5px 0; }
/* 画布 .scan-line：left/right 20、高 2、品牌色 + 发光 */
.scan-frame__line {
  position: absolute; left: 20px; right: 20px; top: 50%; height: 2px;
  background: var(--primary);
  box-shadow: 0 0 8px var(--primary);
}

/* 画布 .scan-tip：居中 13、--text-2、margin-bottom 20 */
.scan-tip {
  text-align: center; font-size: var(--font-sm);
  color: var(--text-secondary); margin-bottom: 20px;
}
.scan-warn { margin-bottom: 12px; }
.scan-retry {
  width: 100%; margin-bottom: 12px; padding: 12px; font-family: inherit; cursor: pointer;
  background: var(--surface); color: var(--primary-deep);
  border: 1px solid var(--brand-line); border-radius: 11px;
  font-size: 14px; font-weight: 600;
}

/* 画布 .subpage .btn-main：底 --brand、radius 12、padding 15、16-600 */
.btn-main {
  width: 100%; display: block; margin-top: auto;
  background: var(--primary); color: var(--on-primary);
  border: 0; border-radius: 12px; padding: 15px;
  font-size: var(--font-md); font-weight: 600; text-align: center;
  cursor: pointer; font-family: inherit;
}
</style>
