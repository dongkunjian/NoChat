<script setup lang="ts">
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
  if (phrase.value.trim().split(/\s+/).filter(Boolean).length !== 12) {
    error.value = '请按顺序输入 12 个恢复词，用空格隔开'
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
      flash(`已找回 ${backup.contacts} 位好友${backup.groups ? `、${backup.groups} 个群` : ''}`)
      setTimeout(() => router.replace('/messages'), 1400)
    } else {
      router.replace('/messages')
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '没认出来，请核对恢复码'
  } finally { busy.value = false }
}
</script>

<template>
  <section class="nc-page nc-page--list">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">找回身份</span>
    </header>

    <div class="nc-page__body nc-page__scroll nc-u-p-4 nc-u-mt-4">
      <div class="nc-warning-box">
        先说清楚：恢复码<strong>只带回身份和通讯录</strong>，<strong>不带回聊天记录</strong>。聊过的字句，只留在当时那台设备上。
      </div>
      <div class="nc-field nc-u-mt-5">
        <label class="nc-label">12 个恢复词（用空格隔开）</label>
        <textarea v-model="phrase" class="nc-textarea" rows="4" placeholder="例如：ability about above ..."></textarea>
        <p class="nc-hint">按顺序输入你当初抄好的那 12 个词。</p>
      </div>
      <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
      <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-2" :disabled="busy" @click="restore">
        {{ busy ? '正在找回…' : '找回身份' }}
      </button>
    </div>
    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
