<script setup lang="ts">
// 我的身份码 · 门禁页（01 篇 S30 / 02 篇 §3.2 第 21 条）
//
// 身份码不明文展示：先验明本人（刷脸 / 身份码），验过才进 /me/phrase/reveal。
// 校验只比对派生公钥，不比对种子明文（04 篇 S-7.5-1）；用完清空输入（S-7.5-2）。
//
// 与画布的偏差（已在交付说明里登记）：画布把「用身份码验证」指向 #identity-input，
// 但那条路由是「恢复身份」流程，会把本机身份整份重写。看自己的身份码不该有副作用，
// 所以这里就地验证，不跳恢复流程。
import { ref, computed, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'

const store = useAppStore()
const router = useRouter()
const { t, locale } = useI18n()
// 译文含 <strong>：按标记切段插值，禁 v-html
const localParts = computed(() => t('phrase.gate.localOnly').split(/<\/?strong>/))

const phrase = ref('')
const busy = ref(false)
const error = ref('')
const fails = ref(0)

async function verifyFace() {
  if (busy.value) return
  if (!store.faceAvailable) { error.value = t('phrase.gate.noFace'); return }
  busy.value = true
  error.value = ''
  try {
    const ok = await store.unlockFace()
    if (ok) return pass()
    error.value = t('common.phrase.faceFail')
  } catch {
    error.value = t('common.phrase.faceFail')
  } finally { busy.value = false }
}

async function verifyPhrase() {
  const words = phrase.value.trim().split(/\s+/).filter(Boolean)
  if (words.length !== 12) { error.value = t('common.phrase.countShort'); return }
  busy.value = true
  error.value = ''
  try {
    const ok = await store.unlockByPhrase(phrase.value.trim())
    phrase.value = '' // S-7.5-2
    if (ok) return pass()
    fails.value += 1
    error.value = fails.value >= 3
      ? t('phrase.gate.tooManyFails')
      : t('common.phrase.wrongDevice')
  } catch {
    error.value = t('common.phrase.recheck')
  } finally { busy.value = false }
}

function pass() {
  // 只给「本次验证过」一个会话级通行证，离开本页即失效
  try { sessionStorage.setItem('nochat_phrase_ok', '1') } catch { /* 忽略 */ }
  router.replace('/me/phrase/reveal')
}

onUnmounted(() => { phrase.value = '' })
</script>

<template>
  <section class="nc-page">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ t('me.identityCode') }}</span>
    </header>

    <div class="nc-page__body nc-page__scroll nc-u-p-4 nc-u-mt-4">
      <h2 class="nc-dev-lead">{{ t('security.viewGate') }}</h2>
      <p class="nc-hint nc-u-hint-flush nc-u-mb-4">
        {{ t('phrase.gate.lead') }}
      </p>

      <button v-if="store.faceEnabled && store.faceAvailable" class="nc-btn nc-btn--primary nc-btn--block"
        :disabled="busy" @click="verifyFace">
        {{ busy ? t('common.busy.recognizing') : t('security.faceOrFinger') }}
      </button>
      <p v-else class="nc-hint nc-u-hint-flush">{{ t('phrase.gate.noFaceHint') }}</p>

      <div class="nc-field nc-u-mt-4">
        <label class="nc-label">{{ t('phrase.gate.codeLabel') }}</label>
        <textarea v-model="phrase" class="nc-textarea" rows="3" :placeholder="t('phrase.gate.codePlaceholder')"
          autocomplete="off" spellcheck="false"></textarea>
      </div>
      <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
      <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-2" :disabled="busy" @click="verifyPhrase">
        {{ busy ? t('common.busy.verifying') : t('phrase.gate.verifyButton') }}
      </button>

      <div class="nc-honest nc-u-mt-5">
        <p class="nc-honest__lead">{{ t('common.honest.lead') }}</p>
        <p>{{ localParts[0] }}<strong>{{ localParts[1] }}</strong>{{ localParts[2] }}</p>
        <p>{{ t('phrase.gate.saveHint') }}</p>
      </div>
    </div>
  </section>
</template>
