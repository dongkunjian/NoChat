<script setup lang="ts">
// 好友介绍 · 选人页（I-A）：从联系人详情点「介绍给朋友」进入。
// 多选通讯录里的人 + 一句话（≤60 字），发送后回联系人详情。
import NcIcon from '../components/NcIcon.vue'
import NcEmptyState from '../components/NcEmptyState.vue'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type { Contact } from '../core/types'
import { useI18n } from '../i18n/composables/useI18n'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t } = useI18n()

const targetPub = computed(() => String(route.params.pubkey || ''))
const target = computed(() => store.contactList.find(c => c.pubkey === targetPub.value) || null)
const picked = ref<string[]>([])
const note = ref('')
const busy = ref(false)
const toast = ref('')
const failed = ref(false)

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}

function nameOf(c: Contact): string {
  return c.remark || c.profile?.displayName || t('common.unnamedFriend')
}

const targetName = computed(() => target.value ? nameOf(target.value) : '')

// 自己介绍自己：选人列表里过滤掉被介绍人本人；自己不在通讯录，天然不会出现。
const candidates = computed(() => store.contactList.filter(c => c.pubkey !== targetPub.value))

function toggle(pub: string) {
  const i = picked.value.indexOf(pub)
  if (i >= 0) picked.value.splice(i, 1)
  else picked.value.push(pub)
}

async function send() {
  if (busy.value) return
  if (!target.value) { flash(t('intro.sendFail')); return }
  if (!picked.value.length) { flash(t('intro.pickAtLeastOne')); return }
  busy.value = true
  failed.value = false
  try {
    const results = await Promise.all(picked.value.map(pub =>
      store.introduce(target.value!.profile || target.value!, pub, note.value.trim())
    ))
    if (results.some(ok => !ok)) throw new Error('partial')
    flash(t('intro.sent', { name: targetName.value, n: picked.value.length }))
    setTimeout(() => router.push({ path: '/contacts', query: { c: targetPub.value } }), 350)
  } catch {
    failed.value = true
    flash(t('intro.sendFail'))
  } finally { busy.value = false }
}

function cancel() { router.push({ path: '/contacts', query: { c: targetPub.value } }) }
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header">
      <button class="nc-icon-btn" :aria-label="t('aria.back')" @click="cancel">
        <NcIcon name="arrow-left" :size="24" />
      </button>
      <span class="nc-header__title">{{ t('intro.pickTitle') }}</span>
      <button class="nc-header__act" type="button" @click="cancel">{{ t('common.cancel') }}</button>
    </header>

    <div class="nc-page__body nc-page__scroll nc-intro-pick">
      <p v-if="target" class="nc-intro-pick__lead">{{ t('intro.pickLead', { name: targetName }) }}</p>

      <NcEmptyState
        v-if="!store.contactList.length"
        icon="user-plus"
        :title="t('intro.noFriends')"
        :action-label="t('intro.goAddFriend')"
        @action="router.push('/add-friend/no')"
      />

      <div v-else-if="!candidates.length" class="nc-intro-pick__empty">{{ t('intro.noFriends') }}</div>

      <div v-else class="nc-cellgrp nc-intro-pick__list">
        <button
          v-for="c in candidates"
          :key="c.pubkey"
          type="button"
          class="nc-cell nc-intro-pick__row"
          :aria-pressed="picked.includes(c.pubkey)"
          @click="toggle(c.pubkey)"
        >
          <span class="nc-avatar nc-avatar--cell">
            <img v-if="c.profile?.avatar" :src="c.profile.avatar" :alt="nameOf(c)" />
            <template v-else>{{ nameOf(c).slice(0, 1) }}</template>
          </span>
          <span class="nc-cell__label">{{ nameOf(c) }}</span>
          <span class="nc-intro-pick__check" :class="{ 'is-on': picked.includes(c.pubkey) }">
            <NcIcon v-if="picked.includes(c.pubkey)" name="check" :size="16" />
          </span>
        </button>
      </div>

      <div class="nc-intro-pick__footer">
        <input
          v-model="note"
          class="nc-input"
          maxlength="60"
          :placeholder="t('intro.notePlaceholder')"
          :disabled="busy"
        />
        <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="busy || !picked.length" @click="send">
          <span v-if="busy" class="nc-spinner nc-spinner--sm"></span>
          {{ busy ? t('common.loading') : t('intro.send') }}
        </button>
        <p v-if="failed" class="nc-hint nc-warn">{{ t('intro.sendFail') }}</p>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<style scoped>
.nc-header__act { border: 0; background: transparent; color: var(--primary); font-size: var(--font-sm); cursor: pointer; }
.nc-intro-pick { padding: 0 var(--space-4) var(--space-6); }
.nc-intro-pick__lead { margin: var(--space-4) 0; font-size: var(--font-sm); color: var(--text-secondary); }
.nc-intro-pick__list { border: 1px solid var(--row-line); border-radius: var(--radius-sm); overflow: hidden; }
.nc-intro-pick__row { width: 100%; border: 0; border-bottom: 1px solid var(--row-line); background: var(--surface); text-align: left; cursor: pointer; }
.nc-intro-pick__row:last-child { border-bottom: 0; }
.nc-intro-pick__check { width: 22px; height: 22px; margin-left: auto; display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--border-strong); border-radius: 5px; color: var(--on-primary); }
.nc-intro-pick__check.is-on { background: var(--primary); border-color: var(--primary); }
.nc-intro-pick__empty { padding: var(--space-6) 0; text-align: center; color: var(--text-tertiary); font-size: var(--font-sm); }
.nc-intro-pick__footer { position: sticky; bottom: 0; padding: var(--space-3) 0; background: var(--surface); }
.nc-intro-pick__footer .nc-input { margin-bottom: var(--space-2); }
.nc-spinner--sm { width: 14px; height: 14px; border-width: 2px; }
</style>
