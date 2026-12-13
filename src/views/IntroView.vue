<script setup lang="ts">
// 好友介绍 · 落地页（I-C / v1.1）：/intro/:id
// 顶部横幅 + 介绍人/被介绍人两张名片 + 介绍语 + 三种主按钮（打招呼/已打招呼/去聊天）。
import NcIcon from '../components/NcIcon.vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'
import type { Intro } from '../core/intro'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t } = useI18n()

const intro = ref<Intro | null>(null)
const loading = ref(true)
const alreadyHello = ref(false)

onMounted(async () => {
  await store.refresh()
  const id = String(route.params.id || route.query.id || '')
  intro.value = store.intros.find(x => x.id === id) || null
  if (intro.value) {
    await store.markIntroRead(intro.value.id)
    alreadyHello.value = await store.introHelloSent(intro.value.target.pubkey)
  }
  loading.value = false
})

function nameOf(p: { displayName?: string; pubkey: string }): string {
  return p.displayName || t('common.unnamedFriend')
}

const isFriend = computed(() => !!intro.value && store.contactList.some(c => c.pubkey === intro.value!.target.pubkey))
const banner = computed(() => intro.value
  ? t('intro.banner', { by: nameOf(intro.value.by), target: nameOf(intro.value.target) })
  : '')

function goChat() {
  if (intro.value) router.push('/chat/' + intro.value.target.pubkey)
}
function hello() {
  if (!intro.value) return
  router.push({
    path: `/hello/${intro.value.target.pubkey}`,
    query: { name: nameOf(intro.value.target), by: nameOf(intro.value.by), from: 'intro', intro: intro.value.id }
  })
}

async function dismiss() {
  if (intro.value) await store.removeIntro(intro.value.id)
  router.replace('/requests?tab=intros')
}
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header">
      <button class="nc-icon-btn" :aria-label="t('aria.back')" @click="router.push('/requests?tab=intros')">
        <NcIcon name="arrow-left" :size="24" />
      </button>
      <span class="nc-header__title">{{ t('intro.landingTitle') }}</span>
    </header>

    <div class="nc-page__body nc-page__scroll">
      <div v-if="loading" class="nc-intro-loading">
        <span class="nc-spinner"></span>
        <span>{{ t('common.loading') }}</span>
      </div>

      <div v-else-if="!intro" class="nc-intro-loading">{{ t('intro.notFound') }}</div>

      <template v-else>
        <div class="nc-intro-banner">
          <NcIcon name="users" :size="18" />
          <span>{{ banner }}</span>
        </div>

        <div class="nc-intro-cards">
          <div class="nc-intro-card">
            <span class="nc-avatar nc-avatar--lg">
              <img v-if="intro.by.avatar" :src="intro.by.avatar" :alt="nameOf(intro.by)" />
              <template v-else>{{ nameOf(intro.by).slice(0, 1) }}</template>
            </span>
            <div class="nc-intro-card__name">{{ nameOf(intro.by) }}</div>
            <div class="nc-intro-card__role">{{ t('intro.by') }}</div>
          </div>
          <span class="nc-intro-cards__dash">—</span>
          <div class="nc-intro-card">
            <span class="nc-avatar nc-avatar--lg">
              <img v-if="intro.target.avatar" :src="intro.target.avatar" :alt="nameOf(intro.target)" />
              <template v-else>{{ nameOf(intro.target).slice(0, 1) }}</template>
            </span>
            <div class="nc-intro-card__name">{{ nameOf(intro.target) }}</div>
            <div class="nc-intro-card__role">{{ t('intro.target') }}</div>
          </div>
        </div>

        <div v-if="intro.note" class="nc-intro-note">{{ intro.note }}</div>

        <div class="nc-intro-actions">
          <button v-if="isFriend" class="nc-btn nc-btn--primary nc-btn--block" @click="goChat">{{ t('intro.chat') }}</button>
          <button v-else-if="alreadyHello" class="nc-btn nc-btn--primary nc-btn--block" disabled>{{ t('intro.sentAlready') }}</button>
          <button v-else class="nc-btn nc-btn--primary nc-btn--block" @click="hello">{{ t('intro.sayHello') }}</button>
          <button class="nc-btn nc-btn--ghost nc-btn--block" @click="dismiss">{{ t('intro.ignore') }}</button>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.nc-intro-loading { display: flex; align-items: center; justify-content: center; gap: var(--space-2); padding: var(--space-8) 0; color: var(--text-tertiary); font-size: var(--font-sm); }
.nc-intro-banner { display: flex; align-items: center; gap: var(--space-2); margin: var(--space-4); padding: var(--space-3); border: 1px solid var(--brand-line); border-radius: var(--radius-sm); background: var(--primary-wash); color: var(--text); font-size: var(--font-sm); }
.nc-intro-cards { display: flex; align-items: center; justify-content: center; gap: var(--space-4); padding: var(--space-4) var(--space-4) var(--space-2); }
.nc-intro-card { flex: 1 1 0; min-width: 0; padding: var(--space-4) var(--space-2); border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface); text-align: center; }
.nc-intro-card__name { margin-top: var(--space-2); font-size: var(--font-md); font-weight: 600; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nc-intro-card__role { margin-top: 2px; font-size: var(--font-xs); color: var(--text-tertiary); }
.nc-intro-cards__dash { flex: none; color: var(--text-tertiary); }
.nc-intro-note { margin: var(--space-3) var(--space-4); padding: var(--space-3); border-radius: var(--radius-sm); background: var(--surface-tint); color: var(--text-secondary); font-size: var(--font-sm); line-height: 1.6; }
.nc-intro-actions { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-4); }
</style>
