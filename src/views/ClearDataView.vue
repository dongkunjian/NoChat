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
import { useI18n } from '../i18n/composables/useI18n'

const store = useAppStore()
const router = useRouter()
const { t, locale } = useI18n()

const step = ref<1 | 2>(1)
const words = ref<string[]>([])
const busy = ref(false)
const error = ref('')
const copied = ref(false)
const acked = ref(false)
const typed = ref('')
const toast = ref('')

const canClear = computed(() => acked.value && typed.value.trim() === t('clear.confirmWord') && words.value.length === 12)

function flash(msg: string) { toast.value = msg; setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3200) }

async function showPhrase() {
  busy.value = true
  error.value = ''
  try {
    const p = await store.revealPhrase()
    words.value = p.split(' ')
    step.value = 2
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('clear.phrase.readError')
  } finally { busy.value = false }
}

async function copyAll() {
  try {
    await navigator.clipboard.writeText(words.value.join(' '))
    copied.value = true
    setTimeout(() => { copied.value = false }, 3000)
  } catch {
    error.value = t('clear.phrase.copyError')
  }
}

async function doClear() {
  if (!canClear.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    words.value = []
    await store.clearData()
    flash(t('clear.done'))
    router.replace('/identity')
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('clear.fail')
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
      <span class="nc-header__title">{{ t('clear.title') }}</span>
    </header>

    <div class="nc-page__body nc-page__scroll nc-u-p-4 nc-u-mt-4">
      <!-- 第 1 步：先抄身份码 -->
      <template v-if="step === 1">
        <h2 class="nc-dev-lead">{{ t('clear.step1.lead') }}</h2>
        <p class="nc-hint nc-u-hint-flush nc-u-mb-4">
          {{ t('clear.step1.desc') }}
        </p>

        <div class="nc-warning-box nc-u-mb-4">
          {{ t('clear.step1.warn') }}
        </div>

        <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
        <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="busy" @click="showPhrase">
          {{ busy ? t('clear.step1.reading') : t('clear.step1.reveal') }}
        </button>
        <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-3" @click="router.back()">
          {{ t('clear.step1.later') }}
        </button>
      </template>

      <!-- 第 2 步：抄下来 + 二次确认 -->
      <template v-else>
        <h2 class="nc-dev-lead">{{ t('clear.step2.lead') }}</h2>
        <p class="nc-hint nc-u-hint-flush nc-u-mb-4">
          {{ t('clear.step2.copyHint', { confirmWord: t('clear.confirmWord') }) }}
        </p>

        <div class="nc-phrase">
          <div v-for="(w, i) in words" :key="i" class="nc-phrase__word">
            <span class="nc-phrase__no">{{ String(i + 1).padStart(2, '0') }}</span><span>{{ w }}</span>
          </div>
        </div>
        <button class="nc-btn nc-btn--secondary nc-btn--block" @click="copyAll">
          {{ copied ? t('clear.step2.copied') : t('identity.code.copy') }}
        </button>
        <p class="nc-warning-copy">{{ t('clear.step2.offlineHint') }}</p>

        <label class="nc-check nc-check--strong nc-u-mt-4">
          <input v-model="acked" type="checkbox" />
          <span>{{ t('clear.step2.acked') }}</span>
        </label>

        <div class="nc-field">
          <label class="nc-label">{{ t('clear.step2.typeHint', { confirmWord: t('clear.confirmWord') }) }}</label>
          <input v-model="typed" class="nc-input" type="text" :placeholder="t('clear.confirmWord')"
            autocomplete="off" spellcheck="false" />
        </div>

        <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
        <button class="nc-btn nc-btn--danger-solid nc-btn--block nc-u-mt-3" :disabled="!canClear || busy" @click="doClear">
          {{ busy ? t('clear.step2.clearing') : t('clear.step2.clearAll') }}
        </button>
        <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-3" @click="router.back()">{{ t('common.cancel') }}</button>

        <div class="nc-honest nc-u-mt-5">
          <p class="nc-honest__lead">{{ t('clear.honest.lead') }}</p>
          <p>{{ t('clear.honest.local') }}</p>
          <p>{{ t('clear.honest.otherDevices') }}</p>
          <p>{{ t('clear.honest.return') }}</p>
          <p>{{ t('clear.honest.logout') }}</p>
        </div>
      </template>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
