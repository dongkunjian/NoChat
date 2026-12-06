<script setup lang="ts">
// 输入身份码：添加设备页的兜底路径（方案 §1.2 路径 B 关键点 2）。
// 画布 S07 #identity-input 口径：标题 21、说明 14、主路径是「粘贴身份码」，
// 下面 12 个灰序号空框是逐个填的兜底方式，顺序必须和原身份码一致。
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { restoreFromPhrase } from '../core/identity'

const store = useAppStore()
const router = useRouter()
const phrase = ref('')
const busy = ref(false)
const error = ref('')
const toast = ref('')

function flash(msg: string) { toast.value = msg; setTimeout(() => (toast.value = ''), 3000) }

/** 已输入的词：空格/换行都算分隔，最多取 12 个给下面的序号格用 */
const words = computed(() => phrase.value.trim().split(/\s+/).filter(Boolean).slice(0, 12))
const SLOTS = Array.from({ length: 12 }, (_, i) => i + 1)

async function paste() {
  try {
    const text = await navigator.clipboard.readText()
    if (!text.trim()) { flash('剪贴板里没有内容'); return }
    phrase.value = text.trim()
    error.value = ''
  } catch {
    flash('浏览器不让读剪贴板，请长按输入框手动粘贴')
  }
}

async function restore() {
  const list = phrase.value.trim().split(/\s+/).filter(Boolean)
  if (list.length !== 12) {
    error.value = '要 12 个词，用空格隔开。少一个都不行。'
    return
  }
  busy.value = true
  error.value = ''
  try {
    await restoreFromPhrase(phrase.value.trim())
    await store.init()
    store.startListening()
    // 本会话已用身份码验证过本人，绕过刷脸门禁，避免刚恢复又被挡
    sessionStorage.setItem('nochat_face_bypass', '1')
    const backup = await store.restoreBackup()
    if (backup) {
      flash(`已接上 ${backup.contacts} 位好友${backup.groups ? `、${backup.groups} 个群` : ''}`)
      setTimeout(() => router.replace('/messages'), 1400)
    } else {
      router.replace('/messages')
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '没认出来，请核对这 12 个词'
  } finally { busy.value = false }
}
</script>

<template>
  <section class="nc-page nc-page--list">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">输入身份码</span>
    </header>

    <div class="nc-page__body nc-page__scroll nc-subpage">
      <h2 class="nc-subpage__h2">输入身份码</h2>
      <div class="nc-subpage__lead">没有人记得住 12 个词。当初存到备忘录里的身份码，直接贴进来就行。</div>

      <button class="nc-paste-btn" @click="paste">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="3" width="8" height="4" rx="1.5"/><path d="M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2"/></svg>
        粘贴身份码
      </button>

      <textarea v-model="phrase" class="nc-paste-box" rows="3"
        placeholder="在这里粘贴，或直接输入 12 个词（用空格隔开）"
        autocomplete="off" spellcheck="false"></textarea>

      <!-- 12 个序号格：填了几个就亮几个，灰序号是画布口径 -->
      <div class="nc-phrase-grid">
        <div v-for="n in SLOTS" :key="n" class="nc-phrase-grid__w" :class="{ 'nc-phrase-grid__w--on': words[n - 1] }">
          <template v-if="words[n - 1]">{{ words[n - 1] }}</template>
          <template v-else>{{ n }}</template>
        </div>
      </div>

      <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
      <button class="nc-btn nc-btn--primary nc-btn--block nc-btn--lg nc-subpage__main" :disabled="busy" @click="restore">
        {{ busy ? '正在接上…' : '接入身份' }}
      </button>

      <!-- §6.3 逐字：身份码页底部 -->
      <div class="nc-honest nc-u-mt-5">
        <p class="nc-honest__lead">先说清楚：</p>
        <p>接上以后，<strong>通讯录会跟过来，聊天记录不会</strong>——聊过的字句只留在当时那台设备上。</p>
        <p>这 12 个词等于你的号。丢了它，这个号上的通讯录就再也找不回来，没有人能帮你——包括我们。</p>
        <p>别输入到别人的设备上，也别交给任何人。</p>
      </div>
    </div>
    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
