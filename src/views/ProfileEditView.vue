<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { getProfile } from '../core/db'
import { loadImage, cropAvatar, coverSize, type CoverSize } from '../core/avatar'

const store = useAppStore()
const router = useRouter()
const displayName = ref('')
const realName = ref('')
const bio = ref('')
const avatar = ref('')
const busy = ref(false)
const toast = ref('')

// ---- 头像裁切 ----
const VIEW = 280 // 裁切框屏幕边长 px
const cropOpen = ref(false)
const srcImg = ref<HTMLImageElement | null>(null)
const base = ref<CoverSize>({ w: 0, h: 0 }) // 图片等比铺满框时的绘制宽高
const scale = ref(1)     // 用户缩放倍数（>=1）
const dx = ref(0)        // 绘制图左上角相对框的偏移
const dy = ref(0)
const dragging = ref(false)
let startX = 0, startY = 0, startDx = 0, startDy = 0

// 当前实际绘制宽高 = 基础宽高 × 缩放，始终保持原图比例
const dispW = () => base.value.w * scale.value
const dispH = () => base.value.h * scale.value

function flash(msg: string) { toast.value = msg; setTimeout(() => (toast.value = ''), 3000) }

function clampOffset() {
  // 限制拖动范围，图片始终盖住裁切框，不留白边
  dx.value = Math.min(0, Math.max(VIEW - dispW(), dx.value))
  dy.value = Math.min(0, Math.max(VIEW - dispH(), dy.value))
}

async function onAvatar(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const img = await loadImage(file)
    srcImg.value = img
    base.value = coverSize(img, VIEW)
    scale.value = 1
    dx.value = (VIEW - base.value.w) / 2
    dy.value = (VIEW - base.value.h) / 2
    clampOffset()
    cropOpen.value = true
  } catch { flash('这张图片打不开，换一张试试') }
}

function onScale(e: Event) {
  const prev = scale.value
  scale.value = Number((e.target as HTMLInputElement).value)
  // 以裁切框中心为锚点缩放，保持居中观感
  const center = VIEW / 2
  dx.value = center - (center - dx.value) * (scale.value / prev)
  dy.value = center - (center - dy.value) * (scale.value / prev)
  clampOffset()
}

function pointerDown(e: PointerEvent) {
  dragging.value = true
  startX = e.clientX; startY = e.clientY
  startDx = dx.value; startDy = dy.value
  ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
}
function pointerMove(e: PointerEvent) {
  if (!dragging.value) return
  dx.value = startDx + (e.clientX - startX)
  dy.value = startDy + (e.clientY - startY)
  clampOffset()
}
function pointerUp() { dragging.value = false }

function confirmCrop() {
  if (!srcImg.value) return
  avatar.value = cropAvatar(srcImg.value, 256, VIEW, dispW(), dispH(), dx.value, dy.value)
  cropOpen.value = false
  flash('头像裁好了')
}

async function save() {
  busy.value = true
  try {
    await store.updateProfile({
      displayName: displayName.value.trim(),
      realName: realName.value.trim(),
      bio: bio.value.trim(),
      avatar: avatar.value
    })
    flash('资料已收好')
    setTimeout(() => router.back(), 600)
  } catch { flash('没保存成功，再试一次') }
  finally { busy.value = false }
}

onMounted(async () => {
  try {
    const p = await getProfile(store.myPub)
    if (p) {
      displayName.value = p.displayName || ''
      realName.value = p.realName || ''
      bio.value = p.bio || ''
      avatar.value = p.avatar || ''
    }
  } catch { /* 首次编辑无资料 */ }
  window.addEventListener('pointerup', pointerUp)
})
onUnmounted(() => window.removeEventListener('pointerup', pointerUp))
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">编辑资料</span>
      <button class="nc-btn nc-btn--primary nc-btn--sm nc-u-ml-auto" :disabled="busy" @click="save">{{ busy ? '保存中' : '保存' }}</button>
    </header>

    <div class="nc-page__body nc-page__scroll nc-u-p-4">
      <div class="nc-card">
        <div class="nc-u-flex nc-u-gap-4 nc-u-mb-5">
          <span class="nc-avatar nc-avatar--lg">
            <img v-if="avatar" :src="avatar" alt="头像" />
            <template v-else>{{ (displayName || '我').slice(0, 1) }}</template>
          </span>
          <label class="nc-btn nc-btn--secondary nc-btn--sm nc-u-cursor">
            选一张头像
            <input type="file" accept="image/*" class="nc-u-hidden" @change="onAvatar" />
          </label>
        </div>

        <div class="nc-field">
          <label class="nc-label">昵称（可留空）</label>
          <input v-model="displayName" class="nc-input" placeholder="别人看到的名字" />
        </div>
        <div class="nc-field">
          <label class="nc-label">真名（可留空）</label>
          <input v-model="realName" class="nc-input" placeholder="选填" />
        </div>
        <div class="nc-field">
          <label class="nc-label">签名（可留空）</label>
          <input v-model="bio" class="nc-input" placeholder="一句话介绍自己" />
        </div>
        <p class="nc-hint nc-u-hint-flush">资料会签名防篡改，好友备注只存在你自己手机上。</p>
      </div>
    </div>

    <!-- 头像裁切弹层 -->
    <div v-if="cropOpen" class="nc-overlay nc-overlay--center" @click.self="cropOpen = false">
      <div class="nc-crop">
        <div class="nc-sheet__title">调整头像</div>
        <p class="nc-hint nc-u-hint-flush nc-u-mb-3">拖动图片选好位置，再拉下面的滑块放大缩小。</p>
        <div class="nc-crop__stage" :style="{ width: VIEW + 'px', height: VIEW + 'px' }"
             @pointerdown="pointerDown" @pointermove="pointerMove">
          <img v-if="srcImg" :src="srcImg.src" alt="裁切预览" draggable="false"
               :style="{ position:'absolute', left: dx+'px', top: dy+'px', width: dispW()+'px', height: dispH()+'px', maxWidth:'none', userSelect:'none' }" />
          <div class="nc-crop__frame"></div>
        </div>
        <div class="nc-crop__zoom">
          <span>缩小</span>
          <input type="range" min="1" max="3" step="0.01" :value="scale" @input="onScale" />
          <span>放大</span>
        </div>
        <div class="nc-btn-stack nc-u-mt-4">
          <button class="nc-btn nc-btn--primary nc-btn--block" @click="confirmCrop">用这张</button>
          <button class="nc-btn nc-btn--ghost nc-btn--block" @click="cropOpen = false">重选</button>
        </div>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
