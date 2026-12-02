<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type { Contact } from '../core/types'

const props = defineProps<{ pane?: string }>()
const store = useAppStore()
const router = useRouter()
const route = useRoute()
const query = ref('')
const toast = ref('')
const remarkEdit = ref('')

function flash(msg: string) { toast.value = msg; setTimeout(() => (toast.value = ''), 3000) }

function nameOf(c: Contact): string {
  return c.remark || c.profile?.displayName || '未命名好友'
}

const selectedPub = computed(() => String(route.query.c || ''))
const selected = computed(() => store.contactList.find(c => c.pubkey === selectedPub.value) || null)

watch(selected, c => { remarkEdit.value = c?.remark || '' }, { immediate: true })

async function saveRemark() {
  if (!selected.value) return
  try {
    await store.setRemark(selected.value.pubkey, remarkEdit.value.trim())
    flash('备注已收好')
  } catch { flash('没保存成功，再试一次') }
}

async function remove() {
  if (!selected.value) return
  if (!confirm('确定删除这位好友？聊天记录只留在你自己设备上，不会动。')) return
  try {
    await store.removeFriend(selected.value.pubkey)
    flash('已删除好友')
    router.push('/contacts')
  } catch { flash('没删掉，再试一次') }
}

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  const list = [...store.contactList]
  if (!q) return list
  return list.filter(c => nameOf(c).toLowerCase().includes(q))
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

function openContact(c: Contact) { router.push({ path: '/contacts', query: { c: c.pubkey } }) }

onMounted(() => store.refresh())
</script>

<template>
  <section class="nc-page" :class="props.pane === 'detail' ? 'nc-page--contact-detail' : 'nc-page--list'">
    <!-- 详情：PC 右栏 / 手机整页 -->
    <template v-if="props.pane === 'detail'">
      <header class="nc-header">
        <button class="nc-icon-btn" aria-label="返回" @click="router.push('/contacts')">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
        </button>
        <span class="nc-header__title">好友详情</span>
      </header>

      <div v-if="selected" class="nc-page__body nc-page__scroll nc-u-p-4">
        <div class="nc-contact-hero">
          <span class="nc-avatar nc-avatar--lg">
            <img v-if="selected.profile?.avatar" :src="selected.profile.avatar" :alt="nameOf(selected)" />
            <template v-else>{{ nameOf(selected).slice(0, 1) }}</template>
          </span>
          <div class="nc-contact-hero__name">{{ nameOf(selected) }}</div>
          <p v-if="selected.profile?.bio" class="nc-contact-hero__bio">{{ selected.profile.bio }}</p>
        </div>

        <div class="nc-contact-actions">
          <button class="nc-btn nc-btn--primary" @click="router.push('/chat/' + selected.pubkey)">发消息</button>
        </div>

        <div class="nc-card">
          <div class="nc-card__title">备注</div>
          <p class="nc-hint nc-u-hint-flush nc-u-mb-3">只存在你自己手机上，对方看不到。</p>
          <div class="nc-remark-row">
            <input v-model="remarkEdit" class="nc-input" placeholder="例如：小张" />
            <button class="nc-btn nc-btn--secondary nc-btn--sm" @click="saveRemark">保存</button>
          </div>
        </div>

        <button class="nc-btn nc-btn--danger nc-btn--block nc-u-mt-4" @click="remove">删除好友</button>
      </div>
      <div v-else class="nc-empty">这位好友已经不在通讯录里了。</div>
    </template>

    <!-- 列表 -->
    <template v-else>
      <header class="nc-header">
        <span class="nc-header__title">通讯录</span>
        <button class="nc-icon-btn" aria-label="加好友" @click="router.push('/add-friend')">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10" cy="8" r="3.2"/><path d="M4 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M19 8v6M16 11h6"/></svg>
        </button>
      </header>

      <div v-if="store.contactList.length" class="nc-searchbar">
        <input v-model="query" class="nc-input" type="search" placeholder="在通讯录里找人" />
      </div>

      <div class="nc-page__body">
        <ul class="nc-list nc-u-mb-3">
          <li class="nc-list-item" @click="router.push('/requests')" role="button" tabindex="0">
            <span class="nc-avatar nc-avatar--tint">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10" cy="8" r="3.2"/><path d="M4 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M19 8v6M16 11h6"/></svg>
            </span>
            <div class="nc-list-item__body"><div class="nc-list-item__title">新的朋友</div></div>
            <span v-if="store.requests.length" class="nc-badge nc-badge--alert">{{ store.requests.length }}</span>
          </li>
        </ul>

        <div v-if="!store.contactList.length" class="nc-empty nc-empty--guide">
          <div class="nc-empty__icon">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="8" r="3.2"/><path d="M4 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M19 8v6M16 11h6"/></svg>
          </div>
          <div class="nc-empty__title">通讯录还是空的</div>
          <p class="nc-empty__desc">这里没有陌生人，也没有搜索。<br/>先加一个你认识的人吧。</p>
          <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" @click="router.push('/add-friend')">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10" cy="8" r="3.2"/><path d="M4 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M19 8v6M16 11h6"/></svg>
            加第一个好友
          </button>
        </div>

        <template v-else>
          <div v-if="!filtered.length" class="nc-empty">没找到这个人</div>
          <template v-else>
            <div v-for="[letter, cs] in groups" :key="letter">
              <div class="nc-section-title">{{ letter }}</div>
              <ul class="nc-list">
                <li v-for="c in cs" :key="c.pubkey" class="nc-list-item" @click="openContact(c)" role="button" tabindex="0">
                  <span class="nc-avatar">
                    <img v-if="c.profile?.avatar" :src="c.profile.avatar" :alt="nameOf(c)" />
                    <template v-else>{{ nameOf(c).slice(0, 1) }}</template>
                  </span>
                  <div class="nc-list-item__body">
                    <div class="nc-list-item__title">{{ nameOf(c) }}</div>
                    <div v-if="c.profile?.bio" class="nc-list-item__desc">{{ c.profile.bio }}</div>
                  </div>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-tertiary)" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
                </li>
              </ul>
            </div>
          </template>
        </template>
      </div>
    </template>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
