<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { getProfile } from '../core/db'
import { makeNCNumber } from '../core/nc-number'
import { useI18n } from '../i18n/composables/useI18n'

const store = useAppStore()
const router = useRouter()
const { t } = useI18n()
const displayName = ref('')
const avatar = ref('')
const ncPreview = ref('')
const toast = ref('')

const displayNC = computed(() => store.myNC || ncPreview.value)

function flash(msg: string) { toast.value = msg; setTimeout(() => (toast.value = ''), 3000) }

async function copyNC() {
  if (!displayNC.value) return
  try { await navigator.clipboard.writeText(displayNC.value); flash(t('me.nc.copied')) }
  catch { flash(t('common.copyFail')) }
}

onMounted(() => {
  if (!store.myPub) return
  getProfile(store.myPub).then(p => {
    displayName.value = p?.displayName || ''
    avatar.value = p?.avatar || ''
    if (!store.myNC && !ncPreview.value && store.myPub) {
      ncPreview.value = makeNCNumber(displayName.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 16) || 'ME', store.myPub)
    }
  }).catch(() => { /* 还没资料 */ })
})
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header">
      <button class="nc-icon-btn" :aria-label="t('aria.back')" @click="router.push('/me')">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ t('me.profile.title') }}</span>
    </header>

    <div class="nc-page__body nc-page__scroll">
      <div class="nc-profile-hero">
        <span class="nc-avatar nc-avatar--lg">
          <img v-if="avatar" :src="avatar" :alt="displayName || t('me.title')" />
          <template v-else>{{ (displayName || t('me.title')).slice(0, 1) }}</template>
        </span>
        <div class="nc-profile-hero__meta">
          <div class="nc-profile-hero__name">{{ displayName || t('me.title') }}</div>
          <div class="nc-profile-hero__id">{{ displayNC ? `NC号：${displayNC}` : '' }}</div>
        </div>
      </div>

      <div class="nc-cellgrp">
        <div class="nc-cell" role="button" tabindex="0" @click="copyNC">
          <span class="nc-cell__label">{{ t('me.nc.label') }}</span>
          <span class="nc-cell__value">{{ displayNC }}</span>
        </div>
        <div class="nc-cell" role="button" tabindex="0" @click="router.push('/me/phrase')">
          <span class="nc-cell__label">{{ t('me.identityCode') }}</span>
          <span class="nc-cell__chev">›</span>
        </div>
        <div class="nc-cell" role="button" tabindex="0" @click="router.push('/me/qr')">
          <span class="nc-cell__label">{{ t('me.myQr') }}</span>
          <span class="nc-cell__chev">›</span>
        </div>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
