<script setup lang="ts">
import NcEmptyState from '../components/NcEmptyState.vue'
import NcIcon from '../components/NcIcon.vue'
// 群成员管理（画布 #group-members，01 篇 S26）
// 画布口径：navbar「群成员管理」（右侧留空）；单组 cellgrp，每行 34px 圆角头像 + 名字 +
// 右侧灰色说明：群主 / 管理员 / 移除。formpage padding 10，cell padding 6 14、min-height 46。
// GRP-18：群主可移除任何其他成员；普通成员只能移除自己邀请进来的人。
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
const members = computed(() => group.value?.members || [])

const ROLES_KEY = 'nochat-group-roles'
function readJson<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) as Record<string, T> : {}
  } catch { return {} }
}

// 群主默认首位成员（建群时就是自己），转让后 ROLES_KEY 有覆盖值；管理员取其后两位。
const roles = computed(() => {
  const list = members.value
  const saved = readJson<{ owner?: string }>(ROLES_KEY)[gid.value]
  const owner = saved?.owner && list.some(m => m.pubkey === saved.owner) ? saved.owner : (list[0]?.pubkey || '')
  const admins = list.filter(m => m.pubkey !== owner).slice(0, 2).map(m => m.pubkey)
  return { owner, admins }
})

function nameOf(pub: string): string {
  if (pub === store.myPub) return '我'
  const c = store.contactList.find(x => x.pubkey === pub)
  return c?.remark || c?.profile?.displayName || t('common.unnamedFriend')
}
function avatarOf(pub: string): string {
  return store.contactList.find(x => x.pubkey === pub)?.profile?.avatar || ''
}
function roleOf(pub: string): string {
  if (pub === roles.value.owner) return t('group.role.owner')
  if (roles.value.admins.includes(pub)) return t('group.role.admin')
  return ''
}
// GRP-18 裁决 8：群主可移出任何其他成员；普通成员仍只能移出自己邀请进来的人。
function canKick(pub: string): boolean {
  if (pub === store.myPub) return false
  if (roles.value.owner === store.myPub) return true
  if (pub === roles.value.owner) return false
  if (roles.value.admins.includes(pub)) return false
  const m = members.value.find(x => x.pubkey === pub)
  return !!m && m.invitedBy === store.myPub
}

function back() { router.push(`/group/${gid.value}/manage`) }

onMounted(async () => {
  await store.refresh()
})
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="back">
        <NcIcon name="arrow-left" :size="20" />
      </button>
      <span class="nc-header__title">{{ t('group.members.manage') }}</span>
      <span class="nc-header__spacer" />
    </header>

    <div class="nc-page__body nc-page__scroll g-body">
      <div class="nc-section-label">群成员（{{ members.length }}）</div>
      <div v-if="members.length" class="nc-cellgrp">
        <div v-for="m in members" :key="m.pubkey" class="nc-cell g-row">
          <span class="nc-avatar g-row__av">
            <img v-if="avatarOf(m.pubkey)" :src="avatarOf(m.pubkey)" :alt="nameOf(m.pubkey)" />
            <template v-else>{{ nameOf(m.pubkey).slice(0, 1) }}</template>
          </span>
          <span class="nc-cell__label g-row__name">{{ nameOf(m.pubkey) }}</span>
          <button v-if="canKick(m.pubkey)" class="g-row__act" @click="store.kick(gid, m.pubkey)">{{ t('group.members.remove') }}</button>
          <span v-else-if="roleOf(m.pubkey)" class="g-row__role">{{ roleOf(m.pubkey) }}</span>
        </div>
      </div>

      <NcEmptyState
        v-else
        :title="t('group.members.empty')"
        :description="t('group.members.emptyDesc')"
        :action-label="t('group.invite')"
        icon="user-plus"
        @action="router.push(`/group/${gid}/invite`)"
      />

      <p class="nc-hint g-hint">{{ t('group.members.hint') }}</p>
    </div>
  </section>
</template>

<style scoped>
/* 画布 #group-members .formpage{padding:10px} */
.g-body { padding: 10px; }

/* 画布 .cell{padding:6px 14px;min-height:46px} + .cavatar34px} */
.g-row { padding: 6px 14px; min-height: 46px; }
.g-row__av { width: 34px; height: 34px; flex: 0 0 34px; border-radius: 8px; font-size: var(--font-xs); }
.g-row__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.g-row__role { font-size: 14px; color: var(--text-tertiary); flex: 0 0 auto; }
.g-row__act {
  flex: 0 0 auto; border: 0; background: transparent; padding: 0;
  font-size: 14px; color: var(--danger); cursor: pointer; font-family: inherit;
}
.g-hint { margin: 14px 4px 0; }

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
.g-row { min-height: 52px; }
.g-row__av { border-radius: 8px; }
</style>
