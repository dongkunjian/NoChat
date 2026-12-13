<script setup lang="ts">
import NcIcon from '../components/NcIcon.vue'
// 群管理（画布 #group-manage / #dt-pc-group-manage，01 篇 S25 / S89）
// 画布口径：navbar「群管理」+ 右侧三点；第一组四格：群公告 编辑 › / 群名称 › /
// 邀请朋友进群（需群主确认）› / 群成员管理 ›；第二组：转让群主 › / 解散群聊（红）。
// 只有群主能进来；非群主不显示入口（不是置灰）。
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'
import { getGroupRoles, type GroupRoles } from '../core/group'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t, locale } = useI18n()

const gid = computed(() => String(route.params.gid || ''))
const group = computed(() => store.groupList.find(g => g.id === gid.value) || null)
const groupName = computed(() => group.value?.name || t('group.defaultName'))

// 群主 / 管理员判定统一从 core 读（IndexedDB 的群角色字段 + GROUP_META 同步）。
// 老群由 core 按规格迁移：群主 = 首位成员，管理员 = 空。
const roles = ref<GroupRoles | null>(null)
async function loadRoles() {
  roles.value = group.value ? await getGroupRoles(gid.value, store.myPub) : null
}
const isOwner = computed(() => !!roles.value?.isOwner)
watch(gid, () => { void loadRoles() })

function back() { router.push(`/group/${gid.value}/info`) }
function go(path: string) { router.push(`/group/${gid.value}/${path}`) }

onMounted(async () => {
  await store.refresh()
  await loadRoles()
})
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="back">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ t('group.manage.title') }}</span>
      <button class="nc-icon-btn g-more" aria-label="更多" @click="go('info')">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>
      </button>
    </header>

    <div class="nc-page__body nc-page__scroll g-body">
      <template v-if="isOwner">
        <div class="nc-cellgrp">
          <div class="nc-cell nc-u-cursor" role="button" tabindex="0" @click="go('notice/edit')">
            <span class="nc-cell__label">{{ t('group.notice') }}</span>
            <span class="nc-cell__value">{{ t('common.edit') }}<NcIcon name="chevron-right" :size="14" /></span>
          </div>
          <div class="nc-cell nc-u-cursor" role="button" tabindex="0" @click="go('name')">
            <span class="nc-cell__label">{{ t('group.name.short') }}</span>
            <span class="nc-cell__value">{{ groupName }}<NcIcon name="chevron-right" :size="14" /></span>
          </div>
          <div class="nc-cell nc-u-cursor" role="button" tabindex="0" @click="go('invite')">
            <span class="nc-cell__label">{{ t('group.invite') }}</span>
            <span class="nc-cell__value">{{ t('group.manage.ownerOnlyApproval') }}<NcIcon name="chevron-right" :size="14" /></span>
          </div>
          <div class="nc-cell nc-u-cursor" role="button" tabindex="0" @click="go('members')">
            <span class="nc-cell__label">{{ t('group.members.manage') }}</span>
            <svg class="nc-cell__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
          </div>
        </div>

        <div class="nc-cellgrp">
          <div class="nc-cell nc-u-cursor" role="button" tabindex="0" @click="go('transfer')">
            <span class="nc-cell__label">{{ t('group.transferOwner') }}</span>
            <svg class="nc-cell__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
          </div>
          <div class="nc-cell nc-cell--danger nc-u-cursor" role="button" tabindex="0" @click="go('dismiss')">
            <span class="nc-cell__label">{{ t('group.dissolve') }}</span>
          </div>
        </div>
      </template>

      <div v-else class="nc-empty nc-empty--guide">
        <div class="nc-empty__title">{{ t('group.manage.ownerOnlyTitle') }}</div>
        <p class="nc-empty__desc">{{ t('group.manage.ownerOnlyDesc') }}</p>
        <button class="nc-btn nc-btn--block nc-u-mt-4" @click="router.push(`/group/${gid}`)">{{ t('group.manage.backToChat') }}</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.g-body { padding: 16px; }
.g-more { margin-left: auto; }
</style>
