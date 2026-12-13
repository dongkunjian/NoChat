<script setup lang="ts">
// 打个招呼（I-D，功能二/三共用）：/hello/:pubkey
// 对方同意之前不能聊天；招呼走好友请求流程，不直接进消息表。
import NcIcon from '../components/NcIcon.vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t } = useI18n()

const pub = computed(() => String(route.params.pubkey || ''))
const contact = computed(() => store.contactList.find(c => c.pubkey === pub.value) || null)
const peerName = computed(() => String(route.query.name || '') || contact.value?.profile?.displayName || contact.value?.remark || t('common.unnamedFriend'))
const peerAvatar = computed(() => contact.value?.profile?.avatar || '')
const from = computed(() => String(route.query.from || ''))

const text = ref('')
const busy = ref(false)
const toast = ref('')
const failed = ref(false)

onMounted(() => {
  if (from.value === 'intro') text.value = t('hello.prefill.intro', { by: String(route.query.by || '') })
  else text.value = t('hello.prefill')
})

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}

function back() {
  if (from.value === 'intro') router.push('/requests')
  else router.back()
}

async function send() {
  if (busy.value || !contact.value?.profile) return
  busy.value = true
  failed.value = false
  try {
    await store.sendFriendRequest(JSON.stringify({ p: contact.value.profile, ts: Date.now() }), text.value.trim())
    flash(t('hello.sent'))
    setTimeout(back, 350)
  } catch {
    failed.value = true
    flash(t('hello.sendFail'))
  } finally { busy.value = false }
}
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header">
      <button class="nc-icon-btn" :aria-label="t('aria.back')" @click="back">
        <NcIcon name="arrow-left" :size="24" />
      </button>
      <span class="nc-header__title">{{ t('hello.title') }}</span>
    </header>

    <div class="nc-page__body nc-page__scroll nc-hello">
      <span class="nc-avatar nc-avatar--lg">
        <img v-if="peerAvatar" :src="peerAvatar" :alt="peerName" />
        <template v-else>{{ peerName.slice(0, 1) }}</template>
      </span>
      <div class="nc-hello__name">{{ peerName }}</div>

      <input v-model="text" class="nc-input nc-hello__input" maxlength="60" :disabled="busy" />
      <p class="nc-hint">{{ t('hello.hint') }}</p>
      <p v-if="failed" class="nc-hint nc-warn">{{ t('hello.sendFail') }}</p>

      <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="busy || !contact" @click="send">
        <span v-if="busy" class="nc-spinner nc-spinner--sm"></span>
        {{ busy ? t('common.loading') : t('hello.send') }}
      </button>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<style scoped>
.nc-hello { display: flex; flex-direction: column; align-items: center; padding: var(--space-8) var(--space-4); text-align: center; }
.nc-hello__name { margin: var(--space-3) 0 var(--space-5); font-size: var(--font-lg); font-weight: 600; color: var(--text); }
.nc-hello__input { width: 100%; max-width: 340px; margin-bottom: var(--space-2); }
.nc-hello .nc-hint { max-width: 340px; margin: 0 0 var(--space-4); }
.nc-hello .nc-btn { max-width: 340px; }
.nc-spinner--sm { width: 14px; height: 14px; border-width: 2px; }
</style>
