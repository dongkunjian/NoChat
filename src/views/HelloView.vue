<script setup lang="ts">
// 打个招呼（I-D / v1.1 双模式）：/hello/:pubkey?from=intro|meet
// intro = 好友请求 + 介绍附言；meet = HELLO 独立事件。两条通道绝不混。
import NcIcon from '../components/NcIcon.vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'
import type { MeetProfile } from '../core/meet'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t } = useI18n()

const pub = computed(() => String(route.params.pubkey || ''))
const mode = computed<'intro' | 'meet'>(() => String(route.query.from || '') === 'meet' ? 'meet' : 'intro')
const intro = computed(() => store.intros.find(i => i.target.pubkey === pub.value) || null)
const contact = computed(() => store.contactList.find(c => c.pubkey === pub.value) || null)
const meetProfile = ref<MeetProfile | null>(null)

const peerName = computed(() => {
  if (mode.value === 'meet') return meetProfile.value?.alias || String(route.query.name || '') || t('common.unnamedFriend')
  return intro.value?.target.displayName || contact.value?.profile?.displayName || String(route.query.name || '') || t('common.unnamedFriend')
})
const peerAvatar = computed(() => mode.value === 'meet'
  ? (meetProfile.value?.avatar || '')
  : (intro.value?.target.avatar || contact.value?.profile?.avatar || ''))

const text = ref('')
const busy = ref(false)
const toast = ref('')
const failed = ref(false)

const commonTags = computed(() => {
  if (mode.value !== 'meet' || !meetProfile.value) return []
  const mine = store.meetStatus?.card?.tags || []
  return meetProfile.value.tags.filter(tag => mine.includes(tag))
})
const hint = computed(() => mode.value === 'meet' ? t('hello.hint') : t('hello.hint.intro'))

onMounted(async () => {
  await store.refresh()
  if (mode.value === 'meet') {
    meetProfile.value = (await store.meetProfile(pub.value)) || null
    text.value = t('hello.prefill')
  } else {
    text.value = t('hello.prefill.intro', { by: String(route.query.by || intro.value?.by.displayName || '') })
  }
})

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}

function back() {
  if (mode.value === 'meet') {
    const id = String(route.query.intro || '')
    if (id) router.replace('/intro/' + id)
    else router.back()
  } else {
    const id = String(route.query.intro || '')
    if (id) router.replace('/intro/' + id)
    else router.back()
  }
}

function useSuggestion(tag: string) {
  text.value = t('hello.suggestion', { tag })
}

async function send() {
  if (busy.value) return
  busy.value = true
  failed.value = false
  try {
    if (mode.value === 'meet') {
      const ok = await store.meetSendHello(pub.value, text.value.trim())
      if (!ok) throw new Error('hello failed')
      flash(t('hello.sent'))
    } else {
      const card = intro.value?.target || contact.value?.profile
      if (!card) throw new Error('no card')
      await store.sendFriendRequest(JSON.stringify({ p: card, ts: Date.now() }), text.value.trim())
      await store.markIntroHelloSent(pub.value)
      flash(t('hello.sent.intro'))
    }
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

      <div v-if="commonTags.length" class="nc-hello__common">
        <span>{{ t('hello.common', { tags: commonTags.join('、') }) }}</span>
        <button type="button" class="nc-hello__suggest" @click="useSuggestion(commonTags[0])">{{ t('hello.suggestion.use') }}</button>
      </div>

      <input v-model="text" class="nc-input nc-hello__input" maxlength="60" :disabled="busy" />
      <p class="nc-hint">{{ hint }}</p>
      <p v-if="failed" class="nc-hint nc-warn">{{ t('hello.sendFail') }}</p>

      <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="busy || (mode === 'meet' ? !meetProfile : !intro && !contact)" @click="send">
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
.nc-hello__common { width: 100%; max-width: 340px; margin-bottom: var(--space-2); padding: 6px 10px; border-radius: var(--radius-sm); background: var(--primary-wash); color: var(--primary); font-size: var(--font-xs); display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
.nc-hello__suggest { flex: none; border: 0; background: transparent; color: var(--primary); font-size: var(--font-xs); text-decoration: underline; cursor: pointer; }
.nc-hello__input { width: 100%; max-width: 340px; margin-bottom: var(--space-2); }
.nc-hello .nc-hint { max-width: 340px; margin: 0 0 var(--space-4); }
.nc-hello .nc-btn { max-width: 340px; }
.nc-spinner--sm { width: 14px; height: 14px; border-width: 2px; }
</style>
