<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type { Contact } from '../core/types'

const store = useAppStore()
const router = useRouter()
const query = ref('')

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  const list = [...store.contactList]
  if (!q) return list
  return list.filter(c => {
    const n = nameOf(c).toLowerCase()
    return n.includes(q) || c.pubkey.toLowerCase().includes(q)
  })
})

// 按昵称首字分组：中文取首字，英文取首字母大写
function firstChar(c: Contact): string {
  const n = nameOf(c)
  if (!n) return '#'
  const ch = n[0]
  return /[a-zA-Z]/.test(ch) ? ch.toUpperCase() : ch
}

const groups = computed(() => {
  const m = new Map<string, Contact[]>()
  for (const c of filtered.value) {
    const k = firstChar(c)
    if (!m.has(k)) m.set(k, [])
    m.get(k)!.push(c)
  }
  return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0], 'zh-CN'))
})

function nameOf(c: Contact): string {
  return c.remark || c.profile?.displayName || c.pubkey.slice(0, 8)
}

onMounted(() => store.refresh())
</script>

<template>
  <section class="nc-page nc-page--list">
    <header class="nc-header">
      <span class="nc-header__title">通讯录</span>
      <button class="nc-icon-btn" aria-label="加好友" @click="router.push('/add-friend')">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10" cy="8" r="3.2"/><path d="M4 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M19 8v6M16 11h6"/></svg>
      </button>
    </header>

    <div style="padding:12px 16px;border-bottom:1px solid var(--border)">
      <input v-model="query" class="nc-input" type="search" placeholder="搜索联系人" />
    </div>

    <div class="nc-page__body">
      <ul class="nc-list" style="margin-bottom:8px">
        <li class="nc-list-item" @click="router.push('/add-friend')">
          <span class="nc-avatar" style="background:var(--primary-soft)">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10" cy="8" r="3.2"/><path d="M4 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M19 8v6M16 11h6"/></svg>
          </span>
          <div class="nc-list-item__body"><div class="nc-list-item__title">新的朋友</div></div>
        </li>
      </ul>

      <div v-if="!filtered.length" class="nc-empty">
        {{ query ? '没有找到匹配的联系人' : '通讯录还是空的，去添加好友吧' }}
      </div>

      <template v-else>
        <div v-for="[letter, cs] in groups" :key="letter">
          <div class="nc-section-title">{{ letter }}</div>
          <ul class="nc-list">
            <li v-for="c in cs" :key="c.pubkey" class="nc-list-item" @click="router.push('/chat/' + c.pubkey)">
              <span class="nc-avatar">
                <img v-if="c.profile?.avatar" :src="c.profile.avatar" :alt="nameOf(c)" />
                <template v-else>{{ nameOf(c).slice(0, 1) }}</template>
              </span>
              <div class="nc-list-item__body">
                <div class="nc-list-item__title">{{ nameOf(c) }}</div>
                <div v-if="c.profile?.bio" class="nc-list-item__desc">{{ c.profile.bio }}</div>
              </div>
            </li>
          </ul>
        </div>
      </template>
    </div>
  </section>
</template>
