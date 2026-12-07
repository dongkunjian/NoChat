<script setup lang="ts">
// 群公告（画布 #group-notice，01 篇 S27）
// 画布口径：navbar「群公告」+ 右侧「编辑」（--brand-deep、15 号）；白卡正文 padding 14、
// 14 号、行高 1.8；底部整宽实心「修改群公告」→ 编辑页。
// 普通成员只读：不显示「编辑」和「修改群公告」，只看到公告正文。
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t, locale } = useI18n()

const gid = computed(() => String(route.params.gid || ''))
const group = computed(() => store.groupList.find(g => g.id === gid.value) || null)
const announcement = computed(() => (group.value?.announcement || '').trim())

const ROLES_KEY = 'nochat-group-roles'
function readJson<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) as Record<string, T> : {}
  } catch { return {} }
}
const isOwner = computed(() => {
  const list = group.value?.members || []
  const saved = readJson<{ owner?: string }>(ROLES_KEY)[gid.value]
  const owner = saved?.owner && list.some(m => m.pubkey === saved.owner) ? saved.owner : (list[0]?.pubkey || '')
  return !!owner && owner === store.myPub
})

function back() { router.push(`/group/${gid.value}/info`) }
function edit() { router.push(`/group/${gid.value}/notice/edit`) }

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
      <span class="nc-header__title">{{ t('group.notice') }}</span>
      <button v-if="isOwner" class="g-edit" @click="edit">{{ t('common.edit') }}</button>
      <span v-else class="nc-header__spacer" />
    </header>

    <div class="nc-page__body nc-page__scroll g-body">
      <!-- 画布 cellgrp padding:14px;font-size:14px;line-height:1.8 -->
      <div v-if="announcement" class="nc-cellgrp g-notice">
        <p class="g-notice__text">{{ announcement }}</p>
      </div>
      <div v-else class="nc-empty nc-empty--guide">
        <div class="nc-empty__title">{{ t('group.notice.empty') }}</div>
        <p class="nc-empty__desc">{{ t('group.notice.emptyDesc') }}</p>
        <button v-if="isOwner" class="nc-btn nc-btn--block nc-u-mt-4" @click="edit">{{ t('group.notice.writeFirst') }}</button>
      </div>

      <button v-if="isOwner" class="nc-btn nc-btn--primary nc-btn--block g-btn" @click="edit">{{ t('group.notice.modify') }}</button>
    </div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.g-body { padding: 16px; }

/* 画布 navbar .act：右侧文字、--brand-deep、15 号 */
.g-edit {
  margin-left: auto; border: 0; background: transparent; padding: 0;
  font-size: 15px; color: var(--primary-strong); cursor: pointer; font-family: inherit;
}

/* 画布 cellgrp 正文：padding 14、14 号、行高 1.8 */
.g-notice { padding: 14px; }
.g-notice__text {
  margin: 0; font-size: 14px; line-height: 1.8;
  color: var(--text); white-space: pre-wrap; word-break: break-word;
}

/* 画布 .btn-solid：整宽、radius 10、padding 14、16-600 */
.g-btn { margin-top: 16px; }
</style>
