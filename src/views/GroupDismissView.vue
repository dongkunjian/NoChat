<script setup lang="ts">
// 解散群聊（画布 #group-dismiss-confirm，01 篇 S99）
// 画布口径：背景是群管理页的两行（群名称 / 群成员 N 人），上面压遮罩 + 确认框：
// 正文「解散群聊？」+「解散后 N 位成员都会被移出，聊天记录与群文件不可恢复」；
// 「取消」→ 群管理，「解散」红字 → 消息列表。人数取实时值。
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
const groupName = computed(() => group.value?.name || t('group.defaultName'))
const memberCount = computed(() => group.value?.members.length || 0)

const busy = ref(false)
const error = ref('')

function cancel() { router.push(`/group/${gid.value}/manage`) }

async function dismiss() {
  if (busy.value) return
  error.value = ''
  busy.value = true
  try {
    await store.leaveGroup(gid.value)
    router.replace('/messages')
  } catch {
    error.value = t('group.dismiss.fail')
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
      <button class="nc-icon-btn" aria-label="返回" @click="cancel">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ t('group.manage.title') }}</span>
      <span class="nc-header__spacer" />
    </header>

    <!-- 背景按画布保留群管理的两行，让用户看清自己要解散的是哪个群 -->
    <div class="nc-page__body nc-page__scroll g-body">
      <div class="nc-cellgrp">
        <div class="nc-cell">
          <span class="nc-cell__label">{{ t('group.name.short') }}</span>
          <span class="nc-cell__value">{{ groupName }}</span>
        </div>
        <div class="nc-cell">
          <span class="nc-cell__label">{{ t('group.members') }}</span>
          <span class="nc-cell__value">{{ t('group.dismiss.memberCount', { count: memberCount }) }}</span>
        </div>
      </div>
      <p v-if="error" class="nc-hint g-error">{{ error }}</p>
    </div>

    <div class="nc-overlay nc-overlay--center" @click.self="cancel">
      <div class="g-confirm">
        <div class="g-confirm__body">
          <b>{{ t('group.dismiss.confirmTitle') }}</b>
          {{ t('group.dismiss.confirmDesc', { count: memberCount }) }}
        </div>
        <div class="g-confirm__btns">
          <button @click="cancel">{{ t('common.cancel') }}</button>
          <button class="g-confirm__danger" :disabled="busy" @click="dismiss">{{ t('group.dismiss.confirm') }}</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.g-body { padding: 16px; }
.g-error { margin: 0 2px; color: var(--danger); }

/* 画布 .confirm-sheet：左右 24、radius 14、正文 padding 24 20 居中、按钮等分 */
.g-confirm {
  width: calc(100% - 48px); background: var(--surface); border-radius: 14px;
  overflow: hidden; box-shadow: var(--shadow-raised);
}
.g-confirm__body {
  padding: 24px 20px; text-align: center; font-size: 15px;
  color: var(--text); line-height: 1.7;
}
.g-confirm__body b { display: block; font-size: 16px; margin-bottom: 6px; }
.g-confirm__btns { display: flex; border-top: 1px solid var(--row-line); }
.g-confirm__btns button {
  flex: 1; padding: 14px; border: 0; background: transparent;
  font-size: 15px; color: var(--text-secondary); cursor: pointer; font-family: inherit;
}
.g-confirm__btns button + button { border-left: 1px solid var(--row-line); }
.g-confirm__danger { color: var(--danger); font-weight: 600; }
</style>
