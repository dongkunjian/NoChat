<script setup lang="ts">
// 我的身份码 · 门禁页（01 篇 S30 / 02 篇 §3.2 第 21 条）
//
// 身份码不明文展示：先验明本人（刷脸 / 身份码），验过才进 /me/phrase/reveal。
// 校验只比对派生公钥，不比对种子明文（04 篇 S-7.5-1）；用完清空输入（S-7.5-2）。
//
// 与画布的偏差（已在交付说明里登记）：画布把「用身份码验证」指向 #identity-input，
// 但那条路由是「恢复身份」流程，会把本机身份整份重写。看自己的身份码不该有副作用，
// 所以这里就地验证，不跳恢复流程。
import { ref, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'

const store = useAppStore()
const router = useRouter()

const phrase = ref('')
const busy = ref(false)
const error = ref('')
const fails = ref(0)

async function verifyFace() {
  if (busy.value) return
  if (!store.faceAvailable) { error.value = '这台设备没有可用的刷脸，请用下面的身份码验证。'; return }
  busy.value = true
  error.value = ''
  try {
    const ok = await store.unlockFace()
    if (ok) return pass()
    error.value = '没认出来，再试一次；也可以用下面的身份码。'
  } catch {
    error.value = '没认出来，再试一次；也可以用下面的身份码。'
  } finally { busy.value = false }
}

async function verifyPhrase() {
  const words = phrase.value.trim().split(/\s+/).filter(Boolean)
  if (words.length !== 12) { error.value = '要 12 个词，用空格隔开。少一个都不行。'; return }
  busy.value = true
  error.value = ''
  try {
    const ok = await store.unlockByPhrase(phrase.value.trim())
    phrase.value = '' // S-7.5-2
    if (ok) return pass()
    fails.value += 1
    error.value = fails.value >= 3
      ? '还是不对。请核对你抄下的 12 个词，或改用这台设备已开的刷脸。'
      : '这 12 个词不是这台设备上的号，请再核对一遍。'
  } catch {
    error.value = '没认出来，请再核对一遍。'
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
      <span class="nc-header__title">我的身份码</span>
    </header>

    <div class="nc-page__body nc-page__scroll nc-u-p-4 nc-u-mt-4">
      <h2 class="nc-dev-lead">验证本人后查看</h2>
      <p class="nc-hint nc-u-hint-flush nc-u-mb-4">
        这 12 个词等于你的号，看到的人就能拿走它。先确认是你本人。
      </p>

      <button v-if="store.faceEnabled && store.faceAvailable" class="nc-btn nc-btn--primary nc-btn--block"
        :disabled="busy" @click="verifyFace">
        {{ busy ? '正在识别…' : '刷脸 / 指纹验证' }}
      </button>
      <p v-else class="nc-hint nc-u-hint-flush">这台设备没开刷脸，请用下面的身份码验证。</p>

      <div class="nc-field nc-u-mt-4">
        <label class="nc-label">用身份码验证</label>
        <textarea v-model="phrase" class="nc-textarea" rows="3" placeholder="按顺序输入 12 个词，用空格隔开"
          autocomplete="off" spellcheck="false"></textarea>
      </div>
      <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
      <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-2" :disabled="busy" @click="verifyPhrase">
        {{ busy ? '正在验证…' : '验证并查看' }}
      </button>

      <div class="nc-honest nc-u-mt-5">
        <p class="nc-honest__lead">先说清楚：</p>
        <p>验证只在这台设备上做，<strong>不会把你的身份码传到任何地方</strong>，也不联网。</p>
        <p>看清以后请抄在纸上，别截图存相册、别贴进聊天工具，更别发给任何人——包括自称客服的人。</p>
      </div>
    </div>
  </section>
</template>
