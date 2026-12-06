<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type { FriendRequest } from '../core/types'

const store = useAppStore()
const router = useRouter()
const toast = ref('')
const busyPub = ref('')

const list = computed(() => [...store.requests].sort((a, b) => b.ts - a.ts))

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}

function nameOf(r: FriendRequest): string { return r.card?.displayName || '未命名好友' }

async function accept(r: FriendRequest) {
  if (busyPub.value) return
  busyPub.value = r.pub
  try {
    const ok = await store.acceptRequest(r.pub)
    await store.refresh()
    flash(ok ? '已通过，对方现在在你的通讯录里' : '没通过成功，请再试一次')
  } catch { flash('没通过成功，请再试一次') }
  finally { busyPub.value = '' }
}

async function ignore(r: FriendRequest) {
  if (busyPub.value) return
  busyPub.value = r.pub
  try {
    await store.ignoreRequest(r.pub)
    await store.refresh()
    flash('已忽略，对方不会进通讯录')
  } catch { flash('没忽略成功，请再试一次') }
  finally { busyPub.value = '' }
}
</script>

<template>
  <section class="nc-page nc-page--list nc-requests">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">新的朋友</span>
    </header>

    <div class="nc-page__body nc-page__scroll">
      <div v-if="!list.length" class="nc-empty nc-empty--guide">
        <div class="nc-empty__icon">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="8" r="3.2"/><path d="M4 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M19 8v6M16 11h6"/></svg>
        </div>
        <div class="nc-empty__title">暂无好友申请</div>
        <p class="nc-empty__desc">新的朋友请求会显示在这里。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" @click="router.push('/add-friend')">添加朋友</button>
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
              {{ r.greeting ? `留言：${r.greeting}` : '想加你为好友' }}
            </div>
            <!-- 画布 .req-item 只有一行留言；这里多一行签名，是 P1-2「展示完整资料」的验收要求 -->
            <div v-if="r.card?.bio" class="nc-request-card__bio">{{ r.card.bio }}</div>
          </div>
          <div class="nc-request-card__actions">
            <button class="nc-btn nc-btn--ghost nc-btn--sm" :disabled="!!busyPub" @click="ignore(r)">忽略</button>
            <button class="nc-btn nc-btn--primary nc-btn--sm" :disabled="!!busyPub" @click="accept(r)">接受</button>
          </div>
        </div>
      </template>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
