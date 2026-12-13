<script setup lang="ts">
// PC · 通讯录 + 好友资料（画布 #pc-contacts，01 篇 S38 / §4.2）
//
// 画布口径：
//   图标栏 62（通讯录选中）+ 左列表 230（--tabbar-bg，标题「通讯录」18-700 --brand-deep，
//   「新的朋友」/「群聊」两行，「我的好友」分组，好友行 = 头像 40 + 名字）
//   + 右详情（padding 30 --card-bg，标题「好友资料」16-600，.profile-hero = 66 头像 + 19-600 名字 + 13 --text-3 NC号）
//
// 数据与手机端同一套：store.contactList / requests / groupList，选中走 ?c=，
// 备注保存走 store.setRemark。右栏没选人时按 S38 显示「选择一个联系人」，不留空白。
//
// 窗口按钮只在桌面外壳里出现（§4.5 第 6 条），Web 上整条不渲染。
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type { Contact } from '../core/types'

const store = useAppStore()
const router = useRouter()
const route = useRoute()

const logoSrc = (window as unknown as { __NC_LOGO__?: string }).__NC_LOGO__
  || import.meta.env.BASE_URL + 'nc-logo-vector.svg'

const isDesktopShell = (() => {
  const w = window as unknown as Record<string, unknown>
  return !!(w.__TAURI__ || w.__TAURI_INTERNALS__ || w.__ELECTRON__)
})()

function winAction(kind: 'min' | 'max' | 'close') {
  const w = window as unknown as Record<string, Record<string, any> | undefined>
  try {
    const cur = w.__TAURI__?.window?.getCurrentWindow?.()
    if (cur) {
      if (kind === 'min') cur.minimize()
      else if (kind === 'max') cur.toggleMaximize()
      else cur.close()
      return
    }
    const e = w.__ELECTRON__
    if (e) (kind === 'min' ? e.minimize : kind === 'max' ? e.maximize : e.close)?.()
  } catch { /* 外壳没给这个能力就什么也不做 */ }
}

const query = ref('')
const remarkEdit = ref('')
const toast = ref('')
let toastTimer: ReturnType<typeof setTimeout> | null = null

function flash(msg: string) {
  toast.value = msg
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = '' }, 2600)
}

function nameOf(c: Contact): string {
  return c.remark || c.profile?.displayName || '未命名好友'
}

const selectedPub = computed(() => String(route.query.c || ''))
const selected = computed(() => store.contactList.find(c => c.pubkey === selectedPub.value) || null)

watch(selected, c => { remarkEdit.value = c?.remark || '' }, { immediate: true })

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  const list = [...store.contactList]
  if (!q) return list
  return list.filter(c => nameOf(c).toLowerCase().includes(q))
})

function openContact(c: Contact) {
  router.push({ path: '/contacts', query: { c: c.pubkey } })
}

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

onMounted(() => { void store.refresh() })
</script>

<template>
  <section class="pc">
    <div v-if="isDesktopShell" class="pc-win">
      <img class="pc-win__logo" :src="logoSrc" alt="" />
      <span class="pc-win__title">NoChat · 通讯录</span>
      <span class="pc-win__btns">
        <button class="pc-win__btn" aria-label="最小化" @click="winAction('min')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14" /></svg>
        </button>
        <button class="pc-win__btn" aria-label="最大化" @click="winAction('max')">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="5" width="14" height="14" rx="2" /><path d="M9 5V4" /></svg>
        </button>
        <button class="pc-win__btn pc-win__btn--close" aria-label="关闭" @click="winAction('close')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </span>
    </div>

    <div class="pc__body">
      <nav class="pc-rail" aria-label="主导航">
        <img class="pc-rail__logo" :src="logoSrc" alt="NoChat" />
        <button class="pc-rail__item" title="消息" @click="router.push('/pc')">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-3-.4-4.2-1L3 20l1.1-4.3A8.5 8.5 0 1 1 21 11.5z" /></svg>
        </button>
        <button class="pc-rail__item pc-rail__item--on" title="通讯录" aria-current="page">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.9" /></svg>
        </button>
        <button class="pc-rail__item" title="圈子" @click="router.push('/pc/circle')">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3" /></svg>
        </button>
        <button class="pc-rail__item" title="设置" @click="router.push('/pc/settings')">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 2h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 22h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z" /></svg>
        </button>
      </nav>

      <!-- 左列表 230 -->
      <aside class="pc-list">
        <div class="pc-list__title">通讯录</div>

        <button class="pc-cell" @click="router.push('/requests')">
          <span class="pc-cell__label">新的朋友</span>
          <span v-if="store.requests.length" class="nc-badge">{{ store.requests.length }}</span>
        </button>
        <!-- 群聊：本机群数量。没有独立的群列表路由，所以这一行只报数，不做假跳转。 -->
        <div class="pc-cell pc-cell--static">
          <span class="pc-cell__label">群聊</span>
          <span class="pc-cell__count">{{ store.groupList.length }}</span>
        </div>

        <label class="pc-list__field">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.2-3.2" /></svg>
          <input v-model="query" type="search" placeholder="搜索好友" aria-label="搜索好友" />
        </label>

        <div class="pc-list__scroll">
          <div class="pc-list__sec">我的好友</div>
          <button v-for="c in filtered" :key="c.pubkey" class="pc-cell" :class="{ 'pc-cell--on': selectedPub === c.pubkey }" @click="openContact(c)">
            <span class="nc-avatar nc-avatar--cell">
              <img v-if="c.profile?.avatar" :src="c.profile.avatar" :alt="nameOf(c)" />
              <template v-else>{{ nameOf(c).slice(0, 1) }}</template>
            </span>
            <span class="pc-cell__label">{{ nameOf(c) }}</span>
          </button>

          <div v-if="!store.contactList.length" class="pc-list__empty">
            <p>通讯录还是空的。</p>
            <button class="nc-btn nc-btn--primary nc-btn--sm" @click="router.push('/add-friend/no')">加第一个好友</button>
          </div>
          <div v-else-if="!filtered.length" class="pc-list__empty"><p>没找到这个人。</p></div>
        </div>
      </aside>

      <!-- 右详情 -->
      <main class="pc-detail">
        <template v-if="selected">
          <div class="pc-detail__head">好友资料</div>

          <div class="nc-profile-hero pc-hero">
            <span class="nc-avatar nc-avatar--lg">
              <img v-if="selected.profile?.avatar" :src="selected.profile.avatar" :alt="nameOf(selected)" />
              <template v-else>{{ nameOf(selected).slice(0, 1) }}</template>
            </span>
            <div class="nc-profile-hero__meta">
              <div class="nc-profile-hero__name">{{ nameOf(selected) }}</div>
              <div class="nc-profile-hero__id">
                {{ selected.profile?.bio || '还没有签名' }}
              </div>
            </div>
          </div>

          <div class="nc-cellgrp">
            <div class="nc-cell">
              <span class="nc-cell__label">备注名</span>
              <input v-model="remarkEdit" class="nc-cell__input" placeholder="只你自己看得见" @keyup.enter="saveRemark" />
              <button class="nc-cell__act" @click="saveRemark">保存</button>
            </div>
            <div v-if="selected.profile?.bio" class="nc-cell">
              <span class="nc-cell__label">签名</span>
              <span class="nc-cell__value">{{ selected.profile.bio }}</span>
            </div>
          </div>

          <div class="pc-detail__actions">
            <button class="nc-btn nc-btn--primary" @click="router.push('/chat/' + selected.pubkey)">发消息</button>
            <button class="nc-btn nc-btn--danger" @click="remove">删除好友</button>
          </div>
        </template>

        <div v-else class="nc-empty pc-detail__empty">
          <div class="nc-empty__icon">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="8" r="3.2" /><path d="M4 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M19 8v6M16 11h6" /></svg>
          </div>
          <div class="nc-empty__title">选择一个联系人</div>
          <p class="nc-empty__desc">左边点谁，右边就显示谁的资料。</p>
        </div>
      </main>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<style scoped>
.pc-win {
  flex: 0 0 38px; height: 38px; display: flex; align-items: center; gap: 8px;
  padding: 0 10px; background: var(--tabbar-bg); border-bottom: 1px solid var(--border);
}
.pc-win__logo { width: 19px; height: 19px; border-radius: 8px; display: block; }
.pc-win__title { font-size: 13px; font-weight: 600; color: var(--text-secondary); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pc-win__btns { margin-left: auto; display: flex; align-items: center; color: var(--text-secondary); }
.pc-win__btn {
  width: 36px; height: 28px; display: flex; align-items: center; justify-content: center;
  border: 0; background: transparent; color: inherit; border-radius: 8px; cursor: pointer;
  transition: background .14s ease, color .14s ease;
}
.pc-win__btn:hover { background: var(--search-bg); color: var(--text); }
.pc-win__btn--close { color: var(--danger); }
.pc-win__btn--close:hover { background: var(--danger-soft); }

.pc { display: flex; flex-direction: column; height: 100%; min-height: 0; background: var(--surface); overflow: hidden; }
.pc__body { flex: 1; min-height: 0; display: flex; }

.pc-rail {
  flex: 0 0 62px; display: flex; flex-direction: column; align-items: center;
  gap: 8px; padding: 12px 0;
  background: var(--topbar-bg); border-right: 1px solid var(--border);
}
.pc-rail__logo { width: 30px; height: 30px; border-radius: 8px; margin-bottom: 4px; display: block; }
.pc-rail__item {
  width: 42px; height: 38px; border: 0; border-radius: 12px; background: transparent;
  display: flex; align-items: center; justify-content: center;
  color: var(--text-secondary); cursor: pointer; transition: background .14s ease, color .14s ease;
}
.pc-rail__item:hover { background: var(--search-bg); color: var(--text); }
.pc-rail__item--on { color: var(--primary); background: var(--primary-soft); }
.pc-rail__item--on:hover { color: var(--primary); background: var(--primary-soft); }

/* 左列表 230 */
.pc-list {
  flex: 0 0 230px; min-width: 0; display: flex; flex-direction: column;
  background: var(--tabbar-bg); border-right: 1px solid var(--border); overflow: hidden;
}
.pc-list__title { padding: 16px; font-size: 18px; font-weight: 700; color: var(--primary-deep); }
.pc-list__scroll { flex: 1; min-height: 0; overflow-y: auto; }
.pc-list__sec { padding: 10px 14px 4px; font-size: 13px; color: var(--text-tertiary); }
.pc-list__field {
  margin: 8px 12px; height: 30px; display: flex; align-items: center; gap: 6px;
  padding: 0 10px; background: var(--search-bg); border-radius: 8px;
  color: var(--text-tertiary); font-size: 12px;
}
.pc-list__field input {
  flex: 1; min-width: 0; border: 0; outline: none; background: transparent;
  font-size: 12px; color: var(--text); font-family: inherit;
}
.pc-list__field input::placeholder { color: var(--text-tertiary); }
.pc-list__empty { padding: 20px 14px; text-align: center; font-size: 13px; color: var(--text-tertiary); }
.pc-list__empty p { margin: 0 0 12px; }

.pc-cell {
  width: 100%; display: flex; align-items: center; gap: 12px;
  padding: 12px 15px; min-height: 50px;
  border: 0; border-bottom: 1px solid var(--row-line);
  background: var(--surface); font-size: 15px; color: var(--text);
  font-family: inherit; text-align: left; cursor: pointer;
  transition: background .14s ease;
}
.pc-cell:hover { background: var(--surface-tint); }
.pc-cell--on { background: var(--primary-soft); }
.pc-cell--on:hover { background: var(--primary-soft); }
.pc-cell__label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pc-cell__count { flex: 0 0 auto; font-size: 13px; color: var(--text-tertiary); }
.pc-cell--static { cursor: default; }
.pc-cell--static:hover { background: var(--surface); }

/* 右详情 */
.pc-detail {
  flex: 1; min-width: 0; overflow-y: auto;
  padding: 30px; background: var(--surface);
}
.pc-detail__head { font-size: 16px; font-weight: 600; color: var(--text); margin-bottom: 18px; }
.pc-hero { padding: 0 0 18px; margin-bottom: 16px; background: transparent; }
.pc-detail__actions { display: flex; gap: 8px; }
.pc-detail__actions .nc-btn { flex: 1; }
.pc-detail__empty { min-height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; }

/* 响应式：≥900 三栏；760–899 两栏（列表 + 详情，列表收窄）；<760 单栏 */
@media (max-width: 899px) {
  .pc-list { flex: 0 0 200px; }
}
@media (max-width: 759px) {
  .pc-list { display: none; }
}
</style>
