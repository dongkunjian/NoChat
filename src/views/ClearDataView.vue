<script setup lang="ts">
// 清除本机数据（02 篇 §3.2 第 59 条 · A-3 唯一删数据入口）
//
// 与「退出登录」的区别（S50 / 01 篇）：退出只锁界面、记录保留；
// 这里是**唯一**会真的删掉本机聊天记录、通讯录和身份的地方。
// 因此必须走完三步才允许动手：
//   1. 先把 12 词身份码抄下来（不抄就没法把号找回来）；
//   2. 勾选「我抄好了」；
//   3. 手动输入「清除」两个字（二次确认）。
// 三步缺一步按钮都是禁用的——不是弹个确认框就算数。
import { ref, computed, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'

const store = useAppStore()
const router = useRouter()

const step = ref<1 | 2>(1)
const words = ref<string[]>([])
const busy = ref(false)
const error = ref('')
const copied = ref(false)
const acked = ref(false)
const typed = ref('')
const toast = ref('')

const CONFIRM_WORD = '清除'
const canClear = computed(() => acked.value && typed.value.trim() === CONFIRM_WORD && words.value.length === 12)

function flash(msg: string) { toast.value = msg; setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3200) }

async function showPhrase() {
  busy.value = true
  error.value = ''
  try {
    const p = await store.revealPhrase()
    words.value = p.split(' ')
    step.value = 2
  } catch (e) {
    error.value = e instanceof Error ? e.message : '读不出身份码，请稍后重试'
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

async function doClear() {
  if (!canClear.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    words.value = []
    await store.clearData()
    flash('已清除本机数据')
    router.replace('/welcome')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '清除失败，请重试'
  } finally { busy.value = false }
}

onUnmounted(() => { words.value = [] })
</script>

<template>
  <section class="nc-page">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">清除本机数据</span>
    </header>

    <div class="nc-page__body nc-page__scroll nc-u-p-4 nc-u-mt-4">
      <!-- 第 1 步：先抄身份码 -->
      <template v-if="step === 1">
        <h2 class="nc-dev-lead">先把身份码抄下来</h2>
        <p class="nc-hint nc-u-hint-flush nc-u-mb-4">
          清除以后，本机的聊天记录、通讯录和身份都会被删掉，删了找不回来。
          但这个号还能救回来——前提是你手上有这 12 个词。
        </p>

        <div class="nc-warning-box nc-u-mb-4">
          没有这 12 个词，清除以后这个号就彻底没了：好友、群聊都接不回来，也没有任何人能帮你恢复。
        </div>

        <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
        <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="busy" @click="showPhrase">
          {{ busy ? '正在读取…' : '显示我的 12 词身份码' }}
        </button>
        <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-3" @click="router.back()">
          我还没抄好，先不删
        </button>
      </template>

      <!-- 第 2 步：抄下来 + 二次确认 -->
      <template v-else>
        <h2 class="nc-dev-lead">抄好这 12 个词，再确认一次</h2>
        <p class="nc-hint nc-u-hint-flush nc-u-mb-4">
          按顺序抄到纸上。抄完勾选下面的确认，再输入「{{ CONFIRM_WORD }}」两个字。
        </p>

        <div class="nc-phrase">
          <div v-for="(w, i) in words" :key="i" class="nc-phrase__word">
            <span class="nc-phrase__no">{{ String(i + 1).padStart(2, '0') }}</span><span>{{ w }}</span>
          </div>
        </div>
        <button class="nc-btn nc-btn--secondary nc-btn--block" @click="copyAll">
          {{ copied ? '已复制！现在就抄到纸上' : '复制身份码' }}
        </button>
        <p class="nc-warning-copy">光复制不算收好：抄到纸上或离线存好，别只留在剪贴板里。</p>

        <label class="nc-check nc-check--strong nc-u-mt-4">
          <input v-model="acked" type="checkbox" />
          <span>我已经把这 12 个词抄在纸上了，知道清除后本机记录不能恢复。</span>
        </label>

        <div class="nc-field">
          <label class="nc-label">请输入「{{ CONFIRM_WORD }}」两个字确认</label>
          <input v-model="typed" class="nc-input" type="text" :placeholder="CONFIRM_WORD"
            autocomplete="off" spellcheck="false" />
        </div>

        <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
        <button class="nc-btn nc-btn--danger-solid nc-btn--block nc-u-mt-3" :disabled="!canClear || busy" @click="doClear">
          {{ busy ? '正在清除…' : '清除本机全部数据' }}
        </button>
        <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-3" @click="router.back()">取消</button>

        <div class="nc-honest nc-u-mt-5">
          <p class="nc-honest__lead">清除以后会发生什么：</p>
          <p>这台设备上的聊天记录、通讯录、群聊、身份，全部删掉，回到第一次打开的样子。</p>
          <p><strong>别的设备上的记录不受影响</strong>；这台设备也不会再收到新消息。</p>
          <p>想回来，就用你刚抄下的 12 个词，从「我已经有身份」重新接上——通讯录会跟过来，聊天记录不会。</p>
          <p>只是想离开一会儿？那用「退出登录」就够了：它只锁界面，一条记录都不删。</p>
        </div>
      </template>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
