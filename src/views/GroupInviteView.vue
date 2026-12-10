<script setup lang="ts">
// 邀请朋友进群（画布 #group-invite，01 篇 S97）
// 画布口径：navbar「邀请朋友进群」；多选列表（勾选点在左，32px 圆角头像，名字在右）；
// 底部整宽实心「发送邀请」→ 群管理。已入群的人不出现在列表里。
// 入群要群主或管理员确认，所以按钮文案是「发送邀请」而不是「加入」。
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t, locale } = useI18n()

const gid = computed(() => String(route.params.gid || ''))
const group = computed(() => store.groupList.find(g => g.id === gid.value) || null)

const picked = ref<string[]>([])
const busy = ref(false)
const error = ref('')

// 已在群里的人不再出现（画布口径）
const candidates = computed(() => {
  const inGroup = new Set((group.value?.members || []).map(m => m.pubkey))
  return store.contactList.filter(c => !inGroup.has(c.pubkey))
})

const count = computed(() => picked.value.length)
const canSend = computed(() => !busy.value && count.value > 0)

function nameOf(pub: string): string {
  const c = store.contactList.find(x => x.pubkey === pub)
  return c?.remark || c?.profile?.displayName || t('common.unnamedFriend')
}
function avatarOf(pub: string): string {
  return store.contactList.find(x => x.pubkey === pub)?.profile?.avatar || ''
}
function toggle(pub: string) {
  const i = picked.value.indexOf(pub)
  if (i >= 0) picked.value.splice(i, 1)
  else picked.value.push(pub)
}

function back() { router.push(`/group/${gid.value}/manage`) }

async function send() {
  if (!canSend.value) return
  error.value = ''
  busy.value = true
  try {
    for (const pub of picked.value) await store.invite(gid.value, pub)
    back()
  } catch {
    error.value = t('group.invite.fail')
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  await store.refresh()
})
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="back">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ t('group.invite') }}</span>
      <span class="nc-header__spacer" />
    </header>

    <div class="nc-page__body nc-page__scroll g-body">
      <div v-if="candidates.length" class="nc-cellgrp">
        <div
          v-for="c in candidates"
          :key="c.pubkey"
          class="nc-cell g-row"
          role="checkbox"
          :aria-checked="picked.includes(c.pubkey)"
          tabindex="0"
          @click="toggle(c.pubkey)"
          @keyup.enter="toggle(c.pubkey)"
        >
          <span class="g-dot" :class="{ 'g-dot--on': picked.includes(c.pubkey) }" />
          <span class="nc-avatar g-row__av">
            <img v-if="avatarOf(c.pubkey)" :src="avatarOf(c.pubkey)" :alt="nameOf(c.pubkey)" />
            <template v-else>{{ nameOf(c.pubkey).slice(0, 1) }}</template>
          </span>
          <span class="nc-cell__label">{{ nameOf(c.pubkey) }}</span>
        </div>
      </div>

      <div v-else class="nc-empty nc-empty--guide">
        <div class="nc-empty__title">{{ t('group.invite.empty') }}</div>
        <p class="nc-empty__desc">{{ t('group.invite.emptyDesc') }}</p>
        <button class="nc-btn nc-btn--block nc-u-mt-4" @click="router.push('/contacts')">{{ t('common.goContacts') }}</button>
      </div>

      <p v-if="error" class="nc-hint g-error">{{ error }}</p>
      <p v-else class="nc-hint g-hint">{{ t('group.invite.hint') }}</p>

      <button class="nc-btn nc-btn--primary nc-btn--block g-btn" :disabled="!canSend" @click="send">
        {{ busy ? t('group.invite.sending') : count ? t('group.invite.sendCount', { count }) : t('group.invite.send') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.g-body { padding: 16px; }

/* 画布 .cell：padding 12 15、gap 12、min-height 50、15 号 */
.g-row { cursor: pointer; }
.g-row__av { width: 32px; height: 32px; flex: 0 0 32px; border-radius: 5px; font-size: var(--font-sm); }

/* 画布 .radiodot：20 圆、1.6px 描边 --chip-border；.on 填 --brand + 白点 7 */
.g-dot {
  width: 20px; height: 20px; flex: 0 0 20px; border-radius: 50%;
  border: 1.6px solid var(--border-strong);
  display: flex; align-items: center; justify-content: center;
}
.g-dot--on { border-color: var(--primary); background: var(--primary); }
.g-dot--on::after { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--on-primary); }

.g-hint { margin: 0 2px 16px; }
.g-error { margin: 0 2px 16px; color: var(--danger); }

/* 画布 .btn-solid：整宽、radius 10、padding 14、16-600 */
.g-btn { min-height: 50px; }
</style>
