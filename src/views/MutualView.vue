<script setup lang="ts">
import NcIcon from '../components/NcIcon.vue'
import NcEmptyState from '../components/NcEmptyState.vue'
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type { Contact } from '../core/types'
import { useI18n } from '../i18n/composables/useI18n'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t } = useI18n()

const pubkey = computed(() => String(route.params.pubkey || ''))
const from = computed(() => String(route.query.from || ''))
const list = ref<Contact[]>([])
const loading = ref(true)

function displayName(c: Contact): string {
  return c.profile?.displayName || c.remark || c.pubkey
}

async function load() {
  if (!pubkey.value) { list.value = []; loading.value = false; return }
  loading.value = true
  try { list.value = await store.mutualOf(pubkey.value) }
  catch { list.value = [] }
  finally { loading.value = false }
}

onMounted(async () => {
  await store.refresh()
  await load()
})
watch(pubkey, () => { void load() })

function goBack() {
  switch (from.value) {
    case 'requests': router.push('/requests'); break
    case 'chat': router.push(`/chat/${pubkey.value}`); break
    case 'profile': router.push(`/contacts/${pubkey.value}`); break
    case 'contacts': router.push({ path: '/contacts', query: { c: pubkey.value } }); break
    default: router.back()
  }
}

function openContact(c: Contact) { router.push(`/contacts/${c.pubkey}`) }
</script>

<template>
  <section class="nc-page nc-mutual">
    <header class="nc-header">
      <button class="nc-icon-btn" :aria-label="t('aria.back')" @click="goBack">
        <NcIcon name="arrow-left" :size="24"  />
      </button>
      <span class="nc-header__title">{{ t('mutual.title') }}</span>
      <span class="nc-header__spacer"></span>
    </header>

    <p class="nc-mutual__intro">{{ t('mutual.intro') }}</p>

    <div class="nc-page__body nc-page__scroll nc-mutual__body">
      <div v-if="loading" class="nc-mutual__loading">
        <NcIcon name="loader-circle" :size="24" class="nc-mutual__spin" />
        <span>{{ t('mutual.loading') }}</span>
      </div>

      <NcEmptyState
        v-else-if="!list.length"
        icon="users"
        :title="t('mutual.empty')"
        size="compact"
      />

      <div v-else class="nc-mutual__list">
        <button
          v-for="c in list"
          :key="c.pubkey"
          type="button"
          class="nc-mutual__row"
          @click="openContact(c)"
        >
          <span class="nc-avatar nc-mutual__avatar">
            <img v-if="c.profile?.avatar" :src="c.profile?.avatar" :alt="displayName(c)" />
            <template v-else>{{ displayName(c).slice(0, 1) }}</template>
          </span>
          <span class="nc-mutual__name">{{ displayName(c) }}</span>
          <NcIcon name="chevron-right" :size="16" class="nc-cell__chev" />
        </button>
      </div>
    </div>

    <footer class="nc-mutual__footer">{{ t('mutual.footer') }}</footer>
  </section>
</template>

<style scoped>
.nc-mutual { display: flex; flex-direction: column; }
.nc-mutual__intro {
  flex: none; margin: 0; padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--border);
  background: var(--surface-tint);
  color: var(--text-secondary); font-size: var(--font-sm);
}
.nc-mutual__body { flex: 1; min-height: 0; }
.nc-mutual__loading {
  display: flex; align-items: center; justify-content: center; gap: var(--space-2);
  padding: var(--space-8) var(--space-4);
  color: var(--text-tertiary); font-size: var(--font-sm);
}
.nc-mutual__spin { animation: nc-mutual-spin 1s linear infinite; }
@keyframes nc-mutual-spin { to { transform: rotate(360deg); } }
.nc-mutual__list { padding: var(--space-2) 0; }
.nc-mutual__row {
  display: flex; align-items: center; gap: var(--space-3);
  width: 100%; min-height: 60px; padding: var(--space-2) var(--space-4);
  border: 0; border-bottom: 1px solid var(--border);
  background: var(--surface); color: var(--text); text-align: left; cursor: pointer;
}
.nc-mutual__avatar {
  flex: none; width: 40px; height: 40px; overflow: hidden;
  border: 1px solid var(--border); border-radius: var(--radius-sm);
  background: var(--surface-tint); color: var(--text-secondary);
  display: flex; align-items: center; justify-content: center;
  font-size: var(--font-sm);
}
.nc-mutual__avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
.nc-mutual__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--font-md); }
.nc-mutual__footer {
  flex: none; padding: var(--space-3) var(--space-4) calc(var(--space-3) + env(safe-area-inset-bottom));
  border-top: 1px solid var(--border);
  background: var(--surface-tint);
  color: var(--text-tertiary); font-size: var(--font-xs); text-align: center;
}
</style>
