<script setup lang="ts">
import NcEmptyState from '../components/NcEmptyState.vue'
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
        <NcIcon name="arrow-left" :size="20" />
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
            <NcIcon class="nc-cell__chev" name="chevron-right" :size="18" />
          </div>
        </div>

        <div class="nc-section-label">危险操作</div>
        <div class="nc-cellgrp">
          <div class="nc-cell nc-u-cursor" role="button" tabindex="0" @click="go('transfer')">
            <span class="nc-cell__label">{{ t('group.transferOwner') }}</span>
            <NcIcon class="nc-cell__chev" name="chevron-right" :size="18" />
          </div>
          <div class="nc-cell nc-cell--danger nc-u-cursor" role="button" tabindex="0" @click="go('dismiss')">
            <span class="nc-cell__label">{{ t('group.dissolve') }}</span>
          </div>
        </div>
      </template>

      <NcEmptyState
        v-else
        :title="t('group.manage.ownerOnlyTitle')"
        :description="t('group.manage.ownerOnlyDesc')"
        :action-label="t('group.manage.backToChat')"
        icon="shield"
        @action="router.push(`/group/${gid}`)"
      />
    </div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.g-body { padding: 16px; }
.g-more { margin-left: auto; }

/* UI 接线批次3：顶栏 / 列表 / 按钮统一走设计 Token */
.nc-header { min-height: 48px; background: var(--surface); border-bottom: 1px solid var(--row-line); }
.nc-header__title { font-size: 17px; font-weight: 600; color: var(--text); }
.nc-icon-btn { min-width: 44px; min-height: 44px; color: var(--text); }
.nc-section-label { margin: 16px 0 8px; font-size: 12px; color: var(--text-secondary); }
.nc-cellgrp { border-radius: 12px; overflow: hidden; }
.nc-cell { min-height: 52px; font-size: 15px; }
.nc-cell__ico { color: var(--text-secondary); }
.nc-cell__chev { color: var(--text-tertiary); }
.nc-cell__value { color: var(--text-secondary); font-size: 13px; }
.nc-choice { display: block; width: 100%; min-height: 46px; margin-top: 8px; padding: 0 14px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-subtle); color: var(--text); font-size: 16px; font-weight: 600; text-align: center; cursor: pointer; font-family: inherit; }
.nc-choice--on { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
.nc-btn { min-height: 46px; border-radius: 8px; font-size: 16px; font-weight: 600; }
.nc-dev-lead { font-size: 20px; font-weight: 600; color: var(--text); }
.nc-hint { font-size: 13px; line-height: 1.7; color: var(--text-secondary); }
.nc-input, .nc-textarea { background: var(--bg-subtle); border: 1px solid var(--border); border-radius: 8px; min-height: 46px; }
.nc-sheet { border-radius: 12px; border: 1px solid var(--border); }

.g-body { padding: 16px; }
</style>
