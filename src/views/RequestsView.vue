<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type { FriendRequest } from '../core/types'
import { useI18n } from '../i18n/composables/useI18n'

const store = useAppStore()
const router = useRouter()
const { t, locale } = useI18n()
const toast = ref('')
const busyPub = ref('')

const list = computed(() => [...store.requests].sort((a, b) => b.ts - a.ts))

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}

function nameOf(r: FriendRequest): string { return r.card?.displayName || t('common.unnamedFriend') }

async function accept(r: FriendRequest) {
  if (busyPub.value) return
  busyPub.value = r.pub
  try {
    const ok = await store.acceptRequest(r.pub)
    await store.refresh()
    flash(ok ? t('requests.accepted') : t('requests.acceptFail'))
  } catch { flash(t('requests.acceptFail')) }
  finally { busyPub.value = '' }
}

async function ignore(r: FriendRequest) {
  if (busyPub.value) return
  busyPub.value = r.pub
  try {
    await store.ignoreRequest(r.pub)
    await store.refresh()
    flash(t('requests.ignored'))
  } catch { flash(t('requests.ignoreFail')) }
  finally { busyPub.value = '' }
}
</script>

<template>
  <section class="nc-page nc-page--list nc-requests">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ t('contacts.newFriends') }}</span>
    </header>

    <div class="nc-page__body nc-page__scroll">
      <div v-if="!list.length" class="nc-empty nc-empty--guide">
        <div class="nc-empty__icon">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="8" r="3.2"/><path d="M4 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M19 8v6M16 11h6"/></svg>
        </div>
        <div class="nc-empty__title">{{ t('requests.empty.title') }}</div>
        <p class="nc-empty__desc">{{ t('requests.empty.desc') }}</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" @click="router.push('/add-friend/no')">{{ t('requests.add') }}</button>
      </div>

      <template v-else>
        <div v-for="r in list" :key="r.pub" class="nc-request-card">
          <span class="nc-avatar nc-avatar--req">
            <img v-if="r.card?.avatar" :src="r.card.avatar" :alt="nameOf(r)" />
            <template v-else>{{ nameOf(r).slice(0, 1) }}</template>
          </span>
          <div class="nc-request-card__body">
            <div class="nc-request-card__name">{{ nameOf(r) }}</div>
            <div class="nc-request-card__meta">
              {{ r.greeting ? t('requests.greeting', { greeting: r.greeting }) : t('requests.wants') }}
            </div>
            <!-- 画布 .req-item 只有一行留言；这里多一行签名，是 P1-2「展示完整资料」的验收要求 -->
            <div v-if="r.card?.bio" class="nc-request-card__bio">{{ r.card.bio }}</div>
          </div>
          <div class="nc-request-card__actions">
            <button class="nc-btn nc-btn--ghost nc-btn--sm" :disabled="!!busyPub" @click="ignore(r)">{{ t('friend.ignore') }}</button>
            <button class="nc-btn nc-btn--primary nc-btn--sm" :disabled="!!busyPub" @click="accept(r)">{{ t('friend.accept') }}</button>
          </div>
        </div>
      </template>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
