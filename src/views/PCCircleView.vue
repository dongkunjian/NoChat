<script setup lang="ts">
import NcIcon from '../components/NcIcon.vue'
// PC · 圈子（画布 #pc-circle，01 篇 S39 / §4.2）
//
// 画布口径（S39 明确：PC 圈子是「列表 + 内容」两栏，不套聊天三栏）：
//   图标栏 62（圈子选中）+ 左列表 230（--tabbar-bg，标题「圈子」18-700 --brand-deep，
//   「全部动态」/「我的动态」两行）+ 右内容（顶条 44 标题 + 相机按钮，动态流 padding 15）
//
// 动态数据与手机端同源：localStorage `nochat-circle-posts` 里的本机动态 + 画布示例两条
// （仅在有通讯录时出现，一条好友都没有时走空态）。不伪造点赞数、不伪造同步状态。
//
// 窗口按钮只在桌面外壳里出现（§4.5 第 6 条），Web 上整条不渲染。
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { getProfile } from '../core/db'

const router = useRouter()
const store = useAppStore()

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

const POSTS_KEY = 'nochat-circle-posts'

interface CirclePost {
  id: string
  owner: string
  name: string
  art: string
  text: string
  imgs: { art?: string; src?: string }[]
  time: string
  likes: string[]
  /** 画布示例动态的点赞数（S39：李舟 ❤️12、王悦 ❤️8）；真动态不填，用 likes.length */
  likeCount?: number
  comments: { owner: string; name: string; text: string }[]
}

/** 画布 #pc-circle 原文两条。owner 用稳定假 id，仅用于归属判定。 */
const DEMO_POSTS: CirclePost[] = [
  {
    id: 'demo-lizhou-hike',
    owner: 'demo:lizhou',
    name: '李舟',
    art: 'li',
    text: '周末爬了趟山，天气好到不像话。',
    imgs: [{ art: 'm1' }, { art: 'm2' }, { art: 'm3' }],
    time: '今天 09:18',
    likes: ['王悦'],
    likeCount: 12,
    comments: []
  },
  {
    id: 'demo-wangyue-coffee',
    owner: 'demo:wangyue',
    name: '王悦',
    art: 'wang',
    text: '今天这杯咖啡绝了 ☕',
    imgs: [{ art: 'coffee' }],
    time: '昨天',
    likes: ['李舟'],
    likeCount: 8,
    comments: []
  }
]

function readMine(): CirclePost[] {
  try {
    const raw = localStorage.getItem(POSTS_KEY)
    if (!raw) return []
    const list = JSON.parse(raw) as CirclePost[]
    return Array.isArray(list) ? list : []
  } catch { return [] }
}

const mine = ref<CirclePost[]>([])
const scope = ref<'all' | 'mine'>('all')
const myAvatar = ref('')

const meAvatar = computed(() => myAvatar.value || logoSrc)

/** 全部动态 = 自己的 + 画布示例（有好友才给示例，S73）；我的动态 = 只自己发的。 */
const allPosts = computed<CirclePost[]>(() =>
  mine.value.length || store.contactList.length ? [...mine.value, ...DEMO_POSTS] : []
)
const posts = computed<CirclePost[]>(() => (scope.value === 'mine' ? mine.value : allPosts.value))

function avatarOf(post: CirclePost): string {
  if (!post.owner || post.owner.startsWith('demo:')) return ''
  return store.contactList.find(c => c.pubkey === post.owner)?.profile?.avatar || ''
}

function openPost(id: string) { router.push(`/circle/${id}`) }
function goPost() { router.push('/circle/post') }

/** 点赞数：示例动态用画布给的数字，真动态数真名单 */
function likeCountOf(p: CirclePost): number {
  return typeof p.likeCount === 'number' ? p.likeCount : p.likes.length
}

onMounted(async () => {
  mine.value = readMine()
  try { await store.refresh() } catch { /* 离线也能看本机内容 */ }
  if (store.myPub) {
    try { myAvatar.value = (await getProfile(store.myPub))?.avatar || '' } catch { /* 读不到就用 logo */ }
  }
})
</script>

<template>
  <section class="pc">
    <div v-if="isDesktopShell" class="pc-win">
      <img class="pc-win__logo" :src="logoSrc" alt="" />
      <span class="pc-win__title">NoChat · 圈子</span>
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
        <button class="pc-rail__item" title="通讯录" @click="router.push('/pc/contacts')">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.9" /></svg>
        </button>
        <button class="pc-rail__item pc-rail__item--on" title="圈子" aria-current="page">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3" /></svg>
        </button>
        <button class="pc-rail__item" title="设置" @click="router.push('/pc/settings')">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 2h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 22h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z" /></svg>
        </button>
      </nav>

      <!-- 左列表 230 -->
      <aside class="pc-list">
        <div class="pc-list__title">圈子</div>
        <button class="pc-cell" :class="{ 'pc-cell--on': scope === 'all' }" @click="scope = 'all'">
          <span class="pc-cell__label">全部动态</span>
          <span class="pc-cell__count">{{ allPosts.length }}</span>
        </button>
        <button class="pc-cell" :class="{ 'pc-cell--on': scope === 'mine' }" @click="scope = 'mine'">
          <span class="pc-cell__label">我的动态</span>
          <span class="pc-cell__count">{{ mine.length }}</span>
        </button>
      </aside>

      <!-- 右内容 -->
      <main class="pc-feed">
        <header class="pc-feed__top">
          <span class="pc-feed__title">{{ scope === 'mine' ? '我的动态' : '圈子' }}</span>
          <button class="pc-feed__cam" aria-label="发圈子" @click="goPost">
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3 8.6A2.6 2.6 0 0 1 5.6 6h1.8l1.3-1.7a1 1 0 0 1 .8-.4h5a1 1 0 0 1 .8.4L16.6 6h1.8A2.6 2.6 0 0 1 21 8.6v9.8A2.6 2.6 0 0 1 18.4 21H5.6A2.6 2.6 0 0 1 3 18.4z" /><circle cx="12" cy="13" r="3.6" /></svg>
          </button>
        </header>

        <div class="pc-feed__scroll">
          <div v-if="!posts.length" class="nc-empty">
            <div class="nc-empty__icon">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3" /></svg>
            </div>
            <div class="nc-empty__title">{{ scope === 'mine' ? '你还没发过动态' : '这里还没有动态' }}</div>
            <p class="nc-empty__desc">圈子只显示你通讯录里的人。<br />先把身边的人加进来，或者自己发一条。</p>
            <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" @click="goPost">发一条动态</button>
          </div>

          <article v-for="p in posts" :key="p.id" class="pc-moment" role="button" tabindex="0"
            @click="openPost(p.id)" @keyup.enter="openPost(p.id)">
            <span class="pc-moment__av">
              <img v-if="avatarOf(p)" :src="avatarOf(p)" :alt="p.name" />
              <svg v-else-if="p.art === 'li'" viewBox="0 0 48 48" aria-hidden="true">
                <rect width="48" height="48" fill="#cfe0f5" />
                <circle cx="24" cy="20" r="10" fill="#f3c9a2" />
                <path d="M13 19 Q13 8 24 8 Q35 8 35 19 Q31 13 24 13 Q17 13 13 19 Z" fill="#33312f" />
                <ellipse cx="24" cy="48" rx="15" ry="12" fill="#3f5f96" />
              </svg>
              <svg v-else-if="p.art === 'wang'" viewBox="0 0 48 48" aria-hidden="true">
                <rect width="48" height="48" fill="#f7dfe4" />
                <circle cx="24" cy="20" r="10" fill="#f7d2b0" />
                <path d="M13 19 Q13 8 24 8 Q35 8 35 19 Q31 12 24 12 Q17 12 13 19 Z" fill="#5a3a2a" />
                <ellipse cx="24" cy="48" rx="14" ry="11" fill="#d76a8a" />
              </svg>
              <img v-else-if="p.owner === store.myPub && meAvatar" :src="meAvatar" alt="" />
              <template v-else>{{ p.name.slice(0, 1) }}</template>
            </span>

            <div class="pc-moment__body">
              <div class="pc-moment__name">{{ p.name }}</div>
              <div class="pc-moment__text">{{ p.text }}</div>

              <div v-if="p.imgs.length" class="pc-moment__imgs">
                <span v-for="(im, i) in p.imgs" :key="i" class="pc-moment__img">
                  <img v-if="im.src" :src="im.src" alt="" />
                  <svg v-else-if="im.art === 'm1'" viewBox="0 0 60 60" aria-hidden="true">
                    <rect width="60" height="60" fill="#8fc7ee" />
                    <circle cx="45" cy="15" r="8" fill="#fff3b0" />
                    <path d="M0 60L25 22L50 60Z" fill="#5b9e6b" />
                    <path d="M20 60L42 28L60 60Z" fill="#3f7d52" />
                  </svg>
                  <svg v-else-if="im.art === 'm2'" viewBox="0 0 60 60" aria-hidden="true">
                    <rect width="60" height="60" fill="#a9d8f0" />
                    <path d="M0 45 Q15 30 30 45 T60 45 V60 H0Z" fill="#6f9fb5" />
                  </svg>
                  <svg v-else-if="im.art === 'm3'" viewBox="0 0 60 60" aria-hidden="true">
                    <rect width="60" height="60" fill="#bfe3f5" />
                    <path d="M0 60 Q30 10 60 60Z" fill="#4e8a5e" />
                    <circle cx="30" cy="18" r="6" fill="#fff2a8" />
                  </svg>
                  <svg v-else-if="im.art === 'coffee'" viewBox="0 0 120 60" aria-hidden="true">
                    <rect width="120" height="60" fill="#e8d5b7" />
                    <ellipse cx="60" cy="34" rx="26" ry="18" fill="#fff" />
                    <ellipse cx="60" cy="34" rx="20" ry="13" fill="#a86b3c" />
                    <path d="M52 34q8-10 16 0" stroke="#fff" stroke-width="3" fill="none" />
                  </svg>
                </span>
              </div>

              <!-- 画布 .mmeta：左时间、右 ❤️ 数，整行可点进动态详情 -->
              <div class="pc-moment__meta">
                <span class="pc-moment__time">{{ p.time }}</span>
                <span class="pc-moment__like"><NcIcon name="heart" :size="14" /> {{ likeCountOf(p) }}</span>
              </div>
            </div>
          </article>
        </div>
      </main>
    </div>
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

/* 右内容 */
.pc-feed { flex: 1; min-width: 0; display: flex; flex-direction: column; background: var(--surface); }
.pc-feed__top {
  flex: 0 0 44px; height: 44px; display: flex; align-items: center; gap: 8px;
  padding: 0 16px; background: var(--topbar-bg); border-bottom: 1px solid var(--border);
}
.pc-feed__title { flex: 1; min-width: 0; font-size: 15px; font-weight: 600; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pc-feed__cam {
  flex: 0 0 auto; width: 32px; height: 32px; border: 0; border-radius: 8px;
  background: transparent; color: var(--text-secondary); cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  transition: background .14s ease, color .14s ease;
}
.pc-feed__cam:hover { background: var(--search-bg); color: var(--text); }
.pc-feed__scroll { flex: 1; min-height: 0; overflow-y: auto; }

.pc-moment {
  display: flex; gap: 11px; padding: 15px 13px;
  border-bottom: 1px solid var(--row-line); background: var(--surface);
  cursor: pointer; transition: background .14s ease;
}
.pc-moment:hover { background: var(--surface-tint); }
.pc-moment__av {
  flex: 0 0 42px; width: 42px; height: 42px; border-radius: 8px; overflow: hidden;
  display: flex; align-items: center; justify-content: center;
  background: var(--primary-soft); color: var(--primary); font-weight: 700; font-size: 15px;
}
.pc-moment__av img, .pc-moment__av svg { width: 100%; height: 100%; object-fit: cover; display: block; }
.pc-moment__body { flex: 1; min-width: 0; }
.pc-moment__name { font-size: 15px; font-weight: 600; color: var(--link); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pc-moment__text { font-size: 15px; line-height: 1.6; color: var(--text); margin-top: 5px; overflow-wrap: anywhere; }
.pc-moment__imgs { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; }
.pc-moment__img { flex: 0 0 74px; width: 74px; height: 74px; border-radius: 8px; overflow: hidden; display: block; }
.pc-moment__img img, .pc-moment__img svg { width: 100%; height: 100%; object-fit: cover; display: block; }
.pc-moment__meta { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 9px; }
.pc-moment__time { font-size: 12px; color: var(--text-tertiary); }
.pc-moment__like { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--text-tertiary); white-space: nowrap; }

/* 响应式：≥900 两栏；760–899 列表收窄；<760 单栏 */
@media (max-width: 899px) {
  .pc-list { flex: 0 0 180px; }
}
@media (max-width: 759px) {
  .pc-list { display: none; }
}
</style>
