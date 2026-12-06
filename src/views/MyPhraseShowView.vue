<script setup lang="ts">
// 我的身份码 · 临时显示（01 篇 S43 / 02 篇 §3.2 第 22 条）
//
// 硬口径：
//   · 离开页面即从 DOM 清除（S43「临时显示，离开页面即清除 DOM」）；
//   · 60s 自动隐藏；
//   · 不做「自动复制」以外的任何外传，也不写进任何存储。
// 没经过门禁页就直连这条路由的，退回门禁页——不能让 URL 成为后门。
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'

const store = useAppStore()
const router = useRouter()

const AUTO_HIDE = 60
const left = ref(AUTO_HIDE)
const words = ref<string[]>([])
const busy = ref(false)
const error = ref('')
const copied = ref(false)
let timer: ReturnType<typeof setInterval> | null = null

const shown = computed(() => words.value.length === 12)

function wipe() {
  words.value = []
  if (timer) { clearInterval(timer); timer = null }
}

async function load() {
  busy.value = true
  error.value = ''
  try {
    const p = await store.revealPhrase()
    words.value = p.split(' ')
    left.value = AUTO_HIDE
    timer = setInterval(() => {
      left.value -= 1
      if (left.value <= 0) { wipe(); router.replace('/me') }
    }, 1000)
  } catch (e) {
    error.value = e instanceof Error ? e.message : '读不出身份码，请回上一页重试'
  } finally { busy.value = false }
}

async function copyAll() {
  try {
    await navigator.clipboard.writeText(words.value.join(' '))
    copied.value = true
    setTimeout(() => { copied.value = false }, 3000)
  } catch {
    error.value = '复制失败，请手动抄写上面的 12 个词'
  }
}

function hideNow() { wipe(); router.replace('/me') }

onMounted(() => {
  // 门禁检查：没在本次会话里验过本人，就回门禁页
  let ok = false
  try { ok = sessionStorage.getItem('nochat_phrase_ok') === '1' } catch { /* 忽略 */ }
  if (!ok) { router.replace('/me/phrase'); return }
  void load()
})

onUnmounted(() => {
  wipe()
  try { sessionStorage.removeItem('nochat_phrase_ok') } catch { /* 忽略 */ }
})
</script>

<template>
  <section class="nc-page">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="hideNow">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">我的身份码</span>
    </header>

    <div class="nc-page__body nc-page__scroll nc-u-p-4 nc-u-mt-4">
      <h2 class="nc-dev-lead">这 12 个词就是你的号</h2>
      <p class="nc-hint nc-u-hint-flush nc-u-mb-4">
        抄到纸上，按顺序抄，别抄错。{{ left }} 秒后自动隐藏。
      </p>

      <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
      <p v-else-if="busy" class="nc-hint nc-u-hint-flush">正在读取…</p>

      <div v-if="shown" class="nc-phrase">
        <div v-for="(w, i) in words" :key="i" class="nc-phrase__word">
          <span class="nc-phrase__no">{{ String(i + 1).padStart(2, '0') }}</span><span>{{ w }}</span>
        </div>
      </div>

      <button v-if="shown" class="nc-btn nc-btn--secondary nc-btn--block" @click="copyAll">
        {{ copied ? '已复制！现在就抄到纸上' : '复制身份码' }}
      </button>
      <p v-if="shown" class="nc-warning-copy">光复制不算收好：抄到纸上或离线存好，别只留在剪贴板里。</p>

      <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-3" @click="hideNow">看完了，立即隐藏</button>

      <div class="nc-honest nc-u-mt-5">
        <p class="nc-honest__lead">保存说明：</p>
        <p>抄在纸上，或存在不联网的地方。<strong>别截图存相册、别贴进聊天工具、别发给任何人</strong>——包括自称客服的人。</p>
        <p>这 12 个词丢了，这个号上的通讯录就再也找不回来，没有人能帮你——包括我们。</p>
        <p>谁拿到它，谁就是「你」。看到它的人越多，你的号越不安全。</p>
      </div>
    </div>
  </section>
</template>
