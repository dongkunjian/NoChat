<script setup lang="ts">
// 群管理（画布 #group-manage / #dt-pc-group-manage，01 篇 S25 / S89）
// 画布口径：navbar「群管理」+ 右侧三点；第一组四格：群公告 编辑 › / 群名称 › /
// 邀请朋友进群（需群主确认）› / 群成员管理 ›；第二组：转让群主 › / 解散群聊（红）。
// 只有群主能进来；非群主不显示入口（不是置灰）。
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'

const route = useRoute()
const router = useRouter()
const store = useAppStore()

const gid = computed(() => String(route.params.gid || ''))
const group = computed(() => store.groupList.find(g => g.id === gid.value) || null)
const groupName = computed(() => group.value?.name || '群聊')

// 群主口径与群聊信息页一致：默认首位成员，转让后在 ROLES_KEY 留覆盖值。
const ROLES_KEY = 'nochat-group-roles'

function readJson<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) as Record<string, T> : {}
  } catch { return {} }
}

const owner = computed(() => {
  const saved = readJson<{ owner?: string }>(ROLES_KEY)[gid.value]
  const list = group.value?.members || []
  if (saved?.owner && list.some(m => m.pubkey === saved.owner)) return saved.owner
  return list[0]?.pubkey || ''
})
const isOwner = computed(() => !!owner.value && owner.value === store.myPub)

function back() { router.push(`/group/${gid.value}/info`) }
function go(path: string) { router.push(`/group/${gid.value}/${path}`) }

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
      <span class="nc-header__title">群管理</span>
      <button class="nc-icon-btn g-more" aria-label="更多" @click="go('info')">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>
      </button>
    </header>

    <div class="nc-page__body nc-page__scroll g-body">
      <template v-if="isOwner">
        <div class="nc-cellgrp">
          <div class="nc-cell nc-u-cursor" role="button" tabindex="0" @click="go('notice/edit')">
            <span class="nc-cell__label">群公告</span>
            <span class="nc-cell__value">编辑 ›</span>
          </div>
          <div class="nc-cell nc-u-cursor" role="button" tabindex="0" @click="go('name')">
            <span class="nc-cell__label">群名称</span>
            <span class="nc-cell__value">{{ groupName }} ›</span>
          </div>
          <div class="nc-cell nc-u-cursor" role="button" tabindex="0" @click="go('invite')">
            <span class="nc-cell__label">邀请朋友进群</span>
            <span class="nc-cell__value">需群主确认 ›</span>
          </div>
          <div class="nc-cell nc-u-cursor" role="button" tabindex="0" @click="go('members')">
            <span class="nc-cell__label">群成员管理</span>
            <svg class="nc-cell__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
          </div>
        </div>

        <div class="nc-cellgrp">
          <div class="nc-cell nc-u-cursor" role="button" tabindex="0" @click="go('transfer')">
            <span class="nc-cell__label">转让群主</span>
            <svg class="nc-cell__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
          </div>
          <div class="nc-cell nc-cell--danger nc-u-cursor" role="button" tabindex="0" @click="go('dismiss')">
            <span class="nc-cell__label">解散群聊</span>
          </div>
        </div>
      </template>

      <div v-else class="nc-empty nc-empty--guide">
        <div class="nc-empty__title">只有群主能管理这个群</div>
        <p class="nc-empty__desc">群公告、群名称和成员都由群主统一维护，你可以直接在群里发言。</p>
        <button class="nc-btn nc-btn--block nc-u-mt-4" @click="router.push(`/group/${gid}`)">回到群聊</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.g-body { padding: 16px; }
.g-more { margin-left: auto; }
</style>
