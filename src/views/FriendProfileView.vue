<script setup lang="ts">
// 好友资料（画布 #friend-profile / #friend-pending-self / #friend-applied，01 篇 S21）
// 四种状态共用一个页面：
//   friend   已加好友 —— 头像 + 名字 + NC号、备注名、圈子入口、「发消息」
//   pending  已发出申请 —— 「申请状态」显示「等待对方验证 · 已发 2 小时」，按钮置灰不可重复点
//   applied  刚刚通过 —— 「已添加为好友」+「去通讯录」
//   stranger 没加过也没发过 —— 引导去加好友
// 备注名只存在本机，页面上写明「只你自己看得见」。
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type { Contact } from '../core/types'

const route = useRoute()
const router = useRouter()
const store = useAppStore()

// 本机小仓库：NC号 ↔ 公钥、已发出的申请、发申请时填的备注。
// 键名与 AddFriendNoView / FriendScanResultView 一致。
const NC_MAP_KEY = 'nochat-nc-map'
const SENT_KEY = 'nochat-sent-requests'
const REMARK_KEY = 'nochat-pending-remarks'

const toast = ref('')
const remarkEdit = ref('')
const menuOpen = ref(false)

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}

function readJSON<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) as Record<string, T> : {}
  } catch { return {} }
}

const pubkey = computed(() => String(route.params.pub || route.query.c || ''))
const contact = computed<Contact | null>(() => store.contactList.find(c => c.pubkey === pubkey.value) || null)

interface SentRecord { ts: number; name?: string; nc?: string }
const sent = computed<SentRecord | null>(() => {
  const raw = readJSON<SentRecord | number>(SENT_KEY)[pubkey.value]
  if (!raw) return null
  if (typeof raw === 'number') return { ts: raw }
  return raw
})

const ncNumber = computed(() => String(readJSON<string>(NC_MAP_KEY)[pubkey.value] || sent.value?.nc || ''))
const justAdded = computed(() => route.query.added === '1')

const state = computed<'friend' | 'pending' | 'applied' | 'stranger'>(() => {
  if (justAdded.value && contact.value) return 'applied'
  if (contact.value) return 'friend'
  if (sent.value) return 'pending'
  return 'stranger'
})

const name = computed(() =>
  contact.value?.remark
  || contact.value?.profile?.displayName
  || sent.value?.name
  || '这位朋友'
)

// 「已发 2 小时」：按分钟/小时/天分档，别把 43 分钟写成 0 小时
const sentAgo = computed(() => {
  const ts = sent.value?.ts || 0
  const ms = Date.now() - ts
  if (!ts || ms < 0) return ''
  const min = Math.floor(ms / 60000)
  if (min < 1) return '刚刚'
  if (min < 60) return `${min} 分钟`
  const hour = Math.floor(min / 60)
  if (hour < 24) return `${hour} 小时`
  return `${Math.floor(hour / 24)} 天`
})

watch(contact, c => {
  if (!c) return
  // 优先用已有备注；刚成为好友时，把发申请时填的备注带过来
  const pending = String(readJSON<string>(REMARK_KEY)[c.pubkey] || '')
  remarkEdit.value = c.remark || pending
}, { immediate: true })

async function saveRemark() {
  if (!contact.value) return
  try {
    await store.setRemark(contact.value.pubkey, remarkEdit.value.trim())
    flash('备注已收好')
  } catch { flash('没保存成功，再试一次') }
}

async function remove() {
  menuOpen.value = false
  if (!contact.value) return
  if (!confirm('确定删除这位好友？聊天记录只留在你自己设备上，不会动。')) return
  try {
    await store.removeFriend(contact.value.pubkey)
    flash('已删除好友')
    router.push('/contacts')
  } catch { flash('没删掉，再试一次') }
}

onMounted(() => store.refresh())
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ state === 'applied' ? '好友申请' : '好友资料' }}</span>
      <button v-if="state === 'friend'" class="nc-icon-btn" aria-label="更多" @click="menuOpen = !menuOpen">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="19" r="1.6" /></svg>
      </button>
      <span v-else class="nc-header__spacer"></span>
    </header>

    <!-- 刚刚通过：画布 #friend-applied 的 .result-big -->
    <div v-if="state === 'applied'" class="nc-page__body nc-page__scroll nc-u-p-4">
      <div class="nc-result">
        <svg class="nc-result__ico nc-result__ico--ok" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="9" />
          <path d="m8 12 3 3 5-6" />
        </svg>
        <div class="nc-result__title">已添加为好友</div>
        <div class="nc-result__sub">对方现在在你的通讯录里了。<br />可以直接发消息。</div>
      </div>
      <button class="nc-btn nc-btn--primary nc-btn--block nc-btn--lg" @click="router.push('/contacts')">去通讯录</button>
    </div>

    <!-- 好友资料：画布 .profile-hero + .cellgrp + .btn-solid -->
    <div v-else-if="state === 'friend'" class="nc-page__body nc-page__scroll nc-u-p-4">
      <div class="nc-profile-hero">
        <span class="nc-avatar nc-avatar--lg">
          <img v-if="contact?.profile?.avatar" :src="contact.profile.avatar" :alt="name" />
          <template v-else>{{ name.slice(0, 1) }}</template>
        </span>
        <div class="nc-profile-hero__meta">
          <div class="nc-profile-hero__name">{{ name }}</div>
          <div class="nc-profile-hero__id">{{ ncNumber ? 'NC号：' + ncNumber : '已加为好友' }}</div>
        </div>
      </div>

      <div class="nc-cellgrp">
        <div class="nc-cell">
          <span class="nc-cell__label">备注名</span>
          <input
            v-model="remarkEdit"
            class="nc-cell__input"
            placeholder="只你自己看得见"
            maxlength="20"
            @keyup.enter="saveRemark"
          />
          <button class="nc-cell__act" @click="saveRemark">保存</button>
        </div>
        <div v-if="contact?.profile?.bio" class="nc-cell">
          <span class="nc-cell__label">签名</span>
          <span class="nc-cell__value">{{ contact.profile.bio }}</span>
        </div>
        <div class="nc-cell nc-u-cursor" @click="router.push('/circle')" role="button" tabindex="0">
          <span class="nc-cell__label">圈子</span>
          <svg class="nc-cell__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m9 6 6 6-6 6" /></svg>
        </div>
      </div>
      <p class="nc-hint nc-u-mb-3">备注仅你可见，不会同步给对方。</p>

      <button class="nc-btn nc-btn--primary nc-btn--block nc-btn--lg" @click="router.push('/chat/' + pubkey)">发消息</button>

      <!-- 3 点菜单：删除好友（画布 navbar .act） -->
      <div v-if="menuOpen" class="nc-fp__menu" role="menu">
        <button class="nc-fp__menu-item nc-fp__menu-item--danger" role="menuitem" @click="remove">删除好友</button>
        <button class="nc-fp__menu-item" role="menuitem" @click="menuOpen = false">取消</button>
      </div>
    </div>

    <!-- 等待对方验证：画布 #friend-pending-self -->
    <div v-else-if="state === 'pending'" class="nc-page__body nc-page__scroll nc-u-p-4">
      <div class="nc-profile-hero">
        <span class="nc-avatar nc-avatar--lg">{{ name.slice(0, 1) }}</span>
        <div class="nc-profile-hero__meta">
          <div class="nc-profile-hero__name">{{ name }}</div>
          <div class="nc-profile-hero__id">{{ ncNumber ? 'NC号：' + ncNumber : '已发出好友申请' }}</div>
        </div>
      </div>

      <div class="nc-cellgrp">
        <div class="nc-cell">
          <span class="nc-cell__label">申请状态</span>
          <span class="nc-cell__value nc-fp__waiting">
            等待对方验证<template v-if="sentAgo"> · 已发 {{ sentAgo }}</template>
          </span>
        </div>
      </div>

      <!-- 已发过就不能再点一次，置灰且不可点 -->
      <button class="nc-btn nc-btn--secondary nc-btn--block nc-btn--lg nc-fp__sent" disabled>已发送好友申请</button>
      <p class="nc-hint nc-u-mt-3">对方同意之后，你会收到通知，届时就能直接聊天了。</p>
    </div>

    <!-- 陌生人：没加过、也没发过申请 -->
    <div v-else class="nc-page__body nc-page__scroll nc-u-p-4">
      <div class="nc-empty nc-empty--guide">
        <div class="nc-empty__icon">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="8" r="3.2" /><path d="M4 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /></svg>
        </div>
        <div class="nc-empty__title">这个人还不在你的通讯录里</div>
        <p class="nc-empty__desc">先按NC号或扫二维码发一条好友申请。</p>
      </div>
      <button class="nc-btn nc-btn--primary nc-btn--block nc-btn--lg" @click="router.push('/add-friend/no')">按NC号加好友</button>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<style scoped>
/* 画布 .result-big：居中、padding 46 20、图标 64、标题 18-600、说明 14-1.7 */
.nc-result { text-align: center; padding: 46px 20px; }
.nc-result__ico { width: 64px; height: 64px; margin: 0 auto 16px; display: block; color: var(--primary); }
.nc-result__ico--ok { color: var(--success); }
.nc-result__title { font-size: 18px; font-weight: 600; color: var(--text); }
.nc-result__sub { margin-top: 8px; font-size: 14px; line-height: 1.7; color: var(--text-secondary); }

/* 画布 #friend-pending-self：申请状态用暖色墨（canvas --amber-text） */
.nc-fp__waiting { color: var(--ember-ink); }

/* 已发申请：画布 color:--text-3、cursor:default，不可再点 */
.nc-fp__sent:disabled { color: var(--text-tertiary); cursor: default; }

/* 3 点菜单：贴右上角的小卡片 */
.nc-fp__menu {
  position: fixed;
  top: calc(var(--safe-top) + 52px);
  right: 12px;
  z-index: 30;
  min-width: 140px;
  padding: 6px;
  border-radius: var(--radius-sm);
  background: var(--surface);
  box-shadow: var(--shadow-raised);
  display: flex;
  flex-direction: column;
}
.nc-fp__menu-item {
  padding: 11px 12px;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  font-size: 15px;
  text-align: left;
  color: var(--text);
  cursor: pointer;
}
.nc-fp__menu-item:hover { background: var(--surface-tint); }
.nc-fp__menu-item--danger { color: var(--danger); }
</style>
