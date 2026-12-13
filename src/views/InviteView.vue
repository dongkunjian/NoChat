<script setup lang="ts">
import NcIcon from '../components/NcIcon.vue'
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { parseCard } from '../core/friend'
import { useI18n } from '../i18n/composables/useI18n'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t, locale } = useI18n()

const status = ref<'loading' | 'sending' | 'done' | 'error'>('loading')
const msg = ref('')
const greeting = ref('')
const peerName = ref('')
const peerAvatar = ref('')
let code = ''

onMounted(async () => {
  code = String(route.query.c || '')
  if (!code) { status.value = 'error'; msg.value = t('invite.invalid.noCard'); return }
  try {
    const profile = await parseCard(code)
    peerName.value = profile.displayName || t('invite.defaultName')
    peerAvatar.value = profile.avatar || ''
    status.value = 'sending'
  } catch (e) {
    status.value = 'error'
    msg.value = e instanceof Error ? e.message : t('invite.invalid.unreadable')
    return
  }
  // 留一瞬给「我是谁」，不填也照发——不用点任何确认按钮
  await new Promise(r => setTimeout(r, 800))
  await send()
})

async function send() {
  try {
    await store.sendFriendRequest(code, greeting.value.trim())
    status.value = 'done'
  } catch {
    status.value = 'error'
    msg.value = t('invite.networkError')
  }
}
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="router.replace('/messages')">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
      <span class="nc-header__title">{{ t('invite.title') }}</span>
      <span class="nc-header__spacer"></span>
    </header>

    <div class="nc-invite">
      <div v-if="status === 'loading'" class="nc-hint">{{ t('invite.loading') }}</div>

      <template v-else-if="status === 'sending'">
        <span class="nc-avatar nc-avatar--lg nc-invite__avatar">
          <img v-if="peerAvatar" :src="peerAvatar" :alt="peerName" />
          <template v-else>{{ peerName.slice(0, 1) }}</template>
        </span>
        <div class="nc-invite__name">{{ peerName }}</div>
        <p class="nc-hint">{{ t('invite.sending') }}</p>
        <div class="nc-invite__form">
          <label class="nc-label">{{ t('invite.greeting.label') }}</label>
          <input v-model="greeting" class="nc-input" :placeholder="t('invite.greeting.placeholder')" maxlength="60" />
          <p class="nc-hint">{{ t('invite.greeting.hint') }}</p>
        </div>
      </template>

      <template v-else-if="status === 'done'">
        <div class="nc-invite__ok">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
        </div>
        <div class="nc-invite__name">{{ t('invite.done', { name: peerName }) }}</div>
        <p class="nc-hint">{{ t('invite.done.hint') }}</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-5" @click="router.replace('/messages')">{{ t('invite.back') }}</button>
      </template>

      <template v-else>
        <div class="nc-invite__ok nc-u-danger"><NcIcon name="x" :size="34" /></div>
        <div class="nc-invite__name">{{ t('invite.failed') }}</div>
        <p class="nc-hint nc-warn">{{ msg }}</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" @click="send">{{ t('common.retry') }}</button>
        <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="router.replace('/messages')">{{ t('invite.back') }}</button>
      </template>
    </div>
  </section>
</template>
