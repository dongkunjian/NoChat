<script setup lang="ts">
// 输入恢复码：添加设备页的兜底路径（方案 §1.2 路径 B 关键点 2）。
// 大白话口径：不说"恢复身份/恢复码密钥"，只说"用你抄好的 12 个词，把这台设备接上"。
import { ref } from 'vue'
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

async function restore() {
  const words = phrase.value.trim().split(/\s+/).filter(Boolean)
  if (words.length !== 12) {
    error.value = '要 12 个词，用空格隔开。少一个都不行。'
    return
  }
  busy.value = true
  error.value = ''
  try {
    await restoreFromPhrase(phrase.value.trim())
    await store.init()
    store.startListening()
    // 本会话已用恢复码验证过本人，绕过刷脸门禁，避免刚恢复又被挡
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
      <span class="nc-header__title">输入恢复码</span>
    </header>

    <div class="nc-page__body nc-page__scroll nc-u-p-4 nc-u-mt-4">
      <h2 class="nc-dev-lead">输入你抄好的 12 个词</h2>
      <p class="nc-hint nc-u-hint-flush nc-u-mb-4">按顺序输入，用空格隔开。接上以后，这台设备就能用同一个号收发消息了。</p>

      <div class="nc-field">
        <label class="nc-label">12 个词（用空格隔开）</label>
        <textarea v-model="phrase" class="nc-textarea" rows="4" placeholder="例如：ability about above ..." autocomplete="off" spellcheck="false"></textarea>
      </div>
      <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
      <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-2" :disabled="busy" @click="restore">
        {{ busy ? '正在接上…' : '接上这台设备' }}
      </button>

      <!-- §6.3 逐字：恢复码页底部 -->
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
