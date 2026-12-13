<script setup lang="ts">
import NcIcon from '../components/NcIcon.vue'
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'

const store = useAppStore()
const router = useRouter()
const { t } = useI18n()

const groups = computed(() => store.groupList)
function nameOf(g: { id: string; name?: string }): string {
  return g.name || t('group.defaultName')
}
function goInfo(id: string) { router.push('/group/' + id + '/info') }

onMounted(() => store.refresh())
</script>

<template>
  <section class="nc-page nc-page--list">
    <header class="nc-header nc-header--top">
      <button class="nc-icon-btn" aria-label="返回" @click="router.push('/contacts')">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ t('contacts.groups') }}</span>
      <button class="nc-icon-btn" :aria-label="t('group.create.title')" @click="router.push('/group/new')">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
      </button>
    </header>

    <div class="nc-page__body">
      <div v-if="groups.length" class="nc-cellgrp nc-cellgrp--flush">
        <div v-for="g in groups" :key="g.id" class="nc-cell" role="button" tabindex="0" @click="goInfo(g.id)">
          <span class="nc-avatar nc-avatar--cell nc-avatar--tint">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="9" r="3"/><circle cx="16" cy="10" r="2.4"/><path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/></svg>
          </span>
          <span class="nc-cell__label">{{ nameOf(g) }}({{ g.members.length }})</span>
          <NcIcon name="chevron-right" :size="16" class="nc-cell__chev" />
        </div>
      </div>
      <div v-else class="nc-empty">{{ t('contacts.noGroups') }}</div>

      <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" @click="router.push('/group/new')">
        {{ t('group.create.title') }}
      </button>
    </div>
  </section>
</template>
