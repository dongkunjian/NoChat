<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import * as db from '../core/db'
import type { Message, Contact } from '../core/types'

const store = useAppStore()
const router = useRouter()
const showMenu = ref(false)
const pickContact = ref(false)
const lastById = ref<Record<string, Message>>({})

// 每个会话的最后一条消息摘要
async function loadLast() {
  const ids = [
    ...store.contactList.map(c => c.pubkey),
    ...store.groupList.map(g => g.id)
  ]
  const map: Record<string, Message> = {}
  await Promise.all(ids.map(async id => {
    try {
      const ms = await db.listMessages(id)
      if (ms.length) map[id] = ms[ms.length - 1]
    } catch { /* ignore */ }
  }))
  lastById.value = map
}

function summary(id: string): string {
  const m = lastById.value[id]
  if (!m) return '暂无消息'
  if (m.type === 'text') return m.plaintext || '[消息]'
  if (m.type === 'emoji') return m.plaintext || '[表情]'
  if (m.type === 'image') return '[图片]'
  if (m.type === 'voice') return '[语音]'
  return '[消息]'
}

function nameOf(c: Contact): string {
  return c.remark || c.profile?.displayName || c.pubkey.slice(0, 8)
}

function avatarOf(c: Contact): string { return c.profile?.avatar || '' }

function unreadOf(id: string): number { return store.unread[id] || 0 }

function goChat(id: string) { router.push('/chat/' + id) }
function goGroup(id: string) { router.push('/group/' + id) }

async function createGroup() {
  showMenu.value = false
  const id = await store.createGroup()
  router.push('/group/' + id)
}

async function startDM(pubkey: string) {
  pickContact.value = false
  router.push('/chat/' + pubkey)
}

onMounted(async () => {
  await store.refresh()
  await loadLast()
})
</script>

<template>
  <section class="nc-page nc-page--list">
    <header class="nc-header">
      <span class="nc-header__title">消息</span>
      <button class="nc-icon-btn" aria-label="发起会话" @click="showMenu = true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
      </button>
    </header>

    <div class="nc-page__body">
      <div v-if="!store.contactList.length && !store.groupList.length" class="nc-empty nc-empty--guide">
        <div class="nc-empty__icon">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z"/></svg>
        </div>
        <div class="nc-empty__title">还没有人聊天</div>
        <p class="nc-empty__desc">NoChat 里没有陌生人，也没有搜索。<br/>先把身边的人加进来，就能开始聊了。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" @click="router.push('/add-friend')">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10" cy="8" r="3.2"/><path d="M4 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M19 8v6M16 11h6"/></svg>
          去加第一个好友
        </button>
        <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="createGroup">先建个小群看看</button>
      </div>

      <template v-else>
        <div class="nc-section-title">单聊</div>
        <ul class="nc-list">
          <li v-for="c in store.contactList" :key="c.pubkey" class="nc-list-item" @click="goChat(c.pubkey)">
            <span class="nc-avatar">
              <img v-if="avatarOf(c)" :src="avatarOf(c)" :alt="nameOf(c)" />
              <template v-else>{{ nameOf(c).slice(0, 1) }}</template>
            </span>
            <div class="nc-list-item__body">
              <div class="nc-list-item__title">{{ nameOf(c) }}</div>
              <div class="nc-list-item__desc">{{ summary(c.pubkey) }}</div>
            </div>
            <span v-if="unreadOf(c.pubkey)" class="nc-badge">{{ unreadOf(c.pubkey) }}</span>
          </li>
        </ul>

        <div class="nc-section-title">群聊</div>
        <ul class="nc-list">
          <li v-for="g in store.groupList" :key="g.id" class="nc-list-item" @click="goGroup(g.id)">
            <span class="nc-avatar">群</span>
            <div class="nc-list-item__body">
              <div class="nc-list-item__title">群聊（{{ g.members.length }} 人）</div>
              <div class="nc-list-item__desc">{{ summary(g.id) }}</div>
            </div>
            <span v-if="unreadOf(g.id)" class="nc-badge">{{ unreadOf(g.id) }}</span>
          </li>
        </ul>
      </template>
    </div>

    <!-- 右上角 + 菜单 -->
    <div v-if="showMenu" class="nc-overlay" @click.self="showMenu = false">
      <div class="nc-sheet">
        <div class="nc-sheet__title">发起会话</div>
        <div class="nc-menu">
          <button @click="showMenu = false; pickContact = true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z"/></svg>
            找好友聊两句
          </button>
          <button @click="createGroup">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M17 8v6M14 11h6"/></svg>
            建个小群
          </button>
          <button @click="showMenu = false; router.push('/add-friend')">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10" cy="8" r="3.2"/><path d="M4 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M19 8v6M16 11h6"/></svg>
            加好友
          </button>
        </div>
      </div>
    </div>

    <!-- 选择联系人发起单聊 -->
    <div v-if="pickContact" class="nc-overlay" @click.self="pickContact = false">
      <div class="nc-sheet">
        <div class="nc-sheet__title">选择联系人</div>
        <div v-if="!store.contactList.length" class="nc-empty">通讯录里还没有人，先去加个好友吧。</div>
        <div class="nc-menu">
          <button v-for="c in store.contactList" :key="c.pubkey" @click="startDM(c.pubkey)">
            <span class="nc-avatar nc-avatar--sm">{{ nameOf(c).slice(0, 1) }}</span>
            {{ nameOf(c) }}
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
