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

async function restore() {
  if (phrase.value.trim().split(/\s+/).filter(Boolean).length !== 12) {
    error.value = '请输入 12 个恢复词，用空格分隔'
    return
  }
  busy.value = true
  error.value = ''
  try {
    await restoreFromPhrase(phrase.value.trim())
    await store.init()
    store.startListening()
    router.replace('/messages')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '恢复失败，请核对恢复码'
  } finally { busy.value = false }
}
</script>

<template>
  <section class="nc-page nc-page--list">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">恢复身份</span>
    </header>

    <div class="nc-page__body nc-page__scroll" style="padding:24px 16px">
      <div class="nc-warning-box">
        请确认：恢复码<strong>只还原身份和通讯录</strong>，<strong>不恢复聊天记录</strong>。聊天记录只存在于当时那台设备上。
      </div>
      <div class="nc-field" style="margin-top:24px">
        <label class="nc-label">12 词恢复码（用空格分隔）</label>
        <textarea v-model="phrase" class="nc-textarea" rows="4" placeholder="例如：ability about above ..."></textarea>
        <p class="nc-hint">请按顺序输入你当初抄好的 12 个恢复词。</p>
      </div>
      <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
      <button class="nc-btn nc-btn--primary nc-btn--block" style="margin-top:8px" :disabled="busy" @click="restore">
        {{ busy ? '正在恢复…' : '恢复' }}
      </button>
    </div>
  </section>
</template>
