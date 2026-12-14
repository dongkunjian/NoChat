<script setup lang="ts">
// 全屏竖屏播放器：轻点暂停、双击点赞、底部进度/时间/静音，全屏 fixed。
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = withDefaults(defineProps<{
  src: string
  durationSec?: number
  caption?: string
  liked?: boolean
}>(), { durationSec: 0, caption: '', liked: false })

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'like'): void
}>()

const videoEl = ref<HTMLVideoElement | null>(null)
const playing = ref(true)
const muted = ref(false)
const current = ref(0)
const duration = ref(props.durationSec || 0)
const flashPause = ref(false)
const showHeart = ref(false)
const heartKey = ref(0)
const heartStyle = ref<Record<string, string>>({ left: '50%', top: '50%' })

let tapTimer: number | undefined
let heartTimer: number | undefined
let flashTimer: number | undefined
let lastTap = 0

onMounted(() => {
  const v = videoEl.value
  if (v) {
    v.muted = muted.value
    v.play().then(() => { playing.value = true }).catch(() => { playing.value = false })
  }
})
onBeforeUnmount(() => {
  if (tapTimer !== undefined) clearTimeout(tapTimer)
  if (heartTimer !== undefined) clearTimeout(heartTimer)
  if (flashTimer !== undefined) clearTimeout(flashTimer)
  videoEl.value?.pause()
})

const progressMax = computed(() => (duration.value > 0 ? duration.value : 0))

function fmt(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0
  const s = Math.floor(sec)
  const m = Math.floor(s / 60)
  const r = s % 60
  return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0')
}

function togglePlay(): void {
  const v = videoEl.value
  if (!v) return
  if (v.paused) {
    v.play().then(() => { playing.value = true }).catch(() => { playing.value = false })
  } else {
    v.pause()
    playing.value = false
  }
}

function flashPauseIcon(): void {
  flashPause.value = true
  if (flashTimer !== undefined) clearTimeout(flashTimer)
  flashTimer = window.setTimeout(() => { flashPause.value = false }, 650)
}

function onSurfaceTap(e: MouseEvent): void {
  const now = Date.now()
  if (now - lastTap < 300) {
    if (tapTimer !== undefined) { clearTimeout(tapTimer); tapTimer = undefined }
    lastTap = 0
    fireHeart(e)
    return
  }
  lastTap = now
  tapTimer = window.setTimeout(() => {
    tapTimer = undefined
    const v = videoEl.value
    if (!v) return
    if (v.paused) { togglePlay(); flashPauseIcon() }
    else togglePlay()
  }, 240)
}

function fireHeart(e: MouseEvent): void {
  const box = (e.currentTarget as HTMLElement | null)?.getBoundingClientRect()
  if (box && box.width > 0 && box.height > 0) {
    heartStyle.value = {
      left: (((e.clientX - box.left) / box.width) * 100).toFixed(2) + '%',
      top: (((e.clientY - box.top) / box.height) * 100).toFixed(2) + '%'
    }
  }
  heartKey.value++
  showHeart.value = true
  if (heartTimer !== undefined) clearTimeout(heartTimer)
  heartTimer = window.setTimeout(() => { showHeart.value = false }, 720)
  emit('like')
}

function onMeta(): void {
  const v = videoEl.value
  if (!v) return
  if (Number.isFinite(v.duration) && v.duration > 0) duration.value = v.duration
}

function onTime(): void {
  const v = videoEl.value
  if (v) current.value = v.currentTime
}

function seek(e: Event): void {
  const v = videoEl.value
  if (!v) return
  const t = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(t)) {
    v.currentTime = t
    current.value = t
  }
}

function toggleMute(): void {
  const v = videoEl.value
  if (!v) return
  v.muted = !v.muted
  muted.value = v.muted
}
</script>

<template>
  <div class="vpf" @click="onSurfaceTap">
    <video
      ref="videoEl"
      class="vpf-video"
      :src="src"
      playsinline
      preload="metadata"
      @loadedmetadata="onMeta"
      @timeupdate="onTime"
      @play="playing = true"
      @pause="playing = false"
      @ended="playing = false"
    ></video>

    <span v-if="!playing" class="vpf-center" aria-hidden="true">
      <svg viewBox="0 0 24 24"><path d="M8.5 5.6v12.8a.7.7 0 0 0 1.07.6l9.8-6.4a.7.7 0 0 0 0-1.2L9.57 5a.7.7 0 0 0-1.07.6z"/></svg>
    </span>
    <span v-else-if="flashPause" class="vpf-center vpf-center--ghost" aria-hidden="true">
      <svg viewBox="0 0 24 24"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></svg>
    </span>

    <span
      v-if="showHeart"
      :key="heartKey"
      class="vpf-heart"
      :style="heartStyle"
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24"><path d="M12 21s-8-4.8-8-10a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 11c0 5.2-8 10-8 10z"/></svg>
    </span>

    <button class="vpf-x" aria-label="关闭" @click.stop="emit('close')">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
    </button>

    <div class="vpf-bottom" @click.stop>
      <p v-if="caption" class="vpf-caption">{{ caption }}</p>
      <p class="vpf-hint">轻点画面暂停 · 双击点赞</p>
      <input
        class="vpf-range"
        type="range"
        min="0"
        :max="progressMax"
        step="0.1"
        :value="current"
        aria-label="播放进度"
        @input="seek"
      />
      <div class="vpf-row">
        <span class="vpf-time">{{ fmt(current) }} / {{ fmt(duration || current) }}</span>
        <button class="vpf-mute" :aria-label="muted ? '取消静音' : '静音'" @click="toggleMute">
          <svg v-if="!muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8 8 0 0 1 0 12"/></svg>
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="m17 9 5 6M22 9l-5 6"/></svg>
          <span>{{ muted ? '已静音' : '静音' }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.vpf {
  position: fixed; inset: 0; z-index: 80;
  background: #000; color: #fff;
  display: flex; flex-direction: column;
  touch-action: manipulation;
}
.vpf-video { flex: 1; width: 100%; min-height: 0; object-fit: contain; background: #000; display: block; }

.vpf-center {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: 60px; height: 60px; border-radius: 50%;
  display: inline-flex; align-items: center; justify-content: center;
  background: rgba(0, 0, 0, .45); pointer-events: none;
}
.vpf-center svg { width: 30px; height: 30px; fill: #fff; margin-left: 2px; }
.vpf-center--ghost { opacity: .75; }
.vpf-center--ghost svg { margin-left: 0; }

.vpf-heart {
  position: absolute; transform: translate(-50%, -50%);
  pointer-events: none;
  animation: vpf-heart .72s ease-out forwards;
}
.vpf-heart svg { width: 84px; height: 84px; fill: #ff3b5c; }
@keyframes vpf-heart {
  0% { opacity: 0; transform: translate(-50%, -50%) scale(.4); }
  25% { opacity: 1; transform: translate(-50%, -50%) scale(1.15); }
  60% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  100% { opacity: 0; transform: translate(-50%, -80%) scale(1); }
}

.vpf-x {
  position: absolute; left: 6px; top: calc(6px + var(--safe-top));
  width: 44px; height: 44px; padding: 0; border: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: rgba(0, 0, 0, .35); border-radius: 50%; color: #fff;
}
.vpf-x svg { width: 22px; height: 22px; }

.vpf-bottom {
  flex: 0 0 auto; padding: 40px 14px calc(14px + var(--safe-bottom));
  background: #000;
}
.vpf-caption {
  margin: 0 0 6px; font-size: 14px; line-height: 1.5; color: #fff;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.vpf-hint { margin: 0 0 6px; font-size: 12px; color: rgba(255, 255, 255, .55); }
.vpf-range {
  width: 100%; height: 24px; margin: 0;
  accent-color: var(--primary); background: transparent; cursor: pointer;
}
.vpf-row { display: flex; align-items: center; justify-content: space-between; }
.vpf-time { font-size: 12px; color: rgba(255, 255, 255, .8); font-variant-numeric: tabular-nums; }
.vpf-mute {
  min-width: 44px; min-height: 44px; padding: 0 8px;
  display: inline-flex; align-items: center; gap: 6px;
  border: 0; background: transparent; color: rgba(255, 255, 255, .85); font-size: 13px;
}
.vpf-mute svg { width: 20px; height: 20px; }
</style>
