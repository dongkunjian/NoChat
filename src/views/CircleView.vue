<script setup lang="ts">
// 圈子 · 动态列表（画布 #circle / #circle-empty，01 篇 S34 / S73）
//
// 画布口径：顶栏 54「圈子」+ 右侧相机按钮；封面 210（渐变山景 SVG，我的头像 62 压在封面右下）；
// 列表 padding 34 12 12；每条 = 头像 44 + 名字 15 --link + 正文 15/1.6 + 九宫格图（3 列 gap 4）
// + 时间 12 --text-3 + 心/评论图标 + 点赞块（radius 6 浅底 --link 字）。
//
// 数据口径：本机缓存只做即时回显；真实动态来自 core/circle.ts（relay 1018/1019 聚合后解密）。
// 绝不把画布示例假数据（李舟/王悦）混进真实动态当真人发的：示例数据已从 feed 移除，
// 一条真实动态都没有时按 S73 走空态。
// 绝不伪造点赞数 / 已同步状态：心与评论图标只负责进详情页，计数一律以详情页的真实数据为准。
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'
import { getProfile } from '../core/db'
import { loadCirclePosts, type CirclePost as CoreCirclePost } from '../core/circle'

const router = useRouter()
const store = useAppStore()
const { t, locale } = useI18n()

const POSTS_KEY = 'nochat-circle-posts'

/** 一条动态。owner 就是协议里的 ['o', author]（归属身份）：这条数据属于谁。 */
interface CirclePost {
  id: string
  owner: string
  name: string
  /** 头像占位图 id；owner 是真实联系人且设了头像时优先用真实头像 */
  art: string
  text: string
  /** 图片：art 为内置插画 id，src 为本机选图（dataUrl） */
  imgs: { art?: string; src?: string }[]
  time: string
  likes: string[]
  comments: { owner: string; name: string; text: string }[]
}

function readMine(): CirclePost[] {
  try {
    const raw = localStorage.getItem(POSTS_KEY)
    if (!raw) return []
    const list = JSON.parse(raw) as CirclePost[]
    return Array.isArray(list) ? list : []
  } catch { return [] }
}

/** core 解密后的真实动态 → 列表展示形态。媒体明文只留本机缓存，远端不展示伪造图片。 */
function fromCore(p: CoreCirclePost): CirclePost {
  const c = store.contactList.find(x => x.pubkey === p.author)
  const name = p.author === store.myPub ? '我'
    : (c?.remark || c?.profile?.displayName || p.author.slice(0, 8))
  const ago = Date.now() - p.createdAt
  const time = ago < 60_000 ? t('time.justNow')
    : ago < 3_600_000 ? t('time.minutesAgo', { n: Math.floor(ago / 60_000) })
    : ago < 86_400_000 ? t('time.hoursAgo', { n: Math.floor(ago / 3_600_000) })
    : (() => { const d = new Date(p.createdAt); const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; return t('time.monthDay', { m: d.getMonth() + 1, d: d.getDate(), time }) })()
  return { id: `core-${p.q}`, owner: p.author, name, art: '', text: p.text, imgs: [], time, likes: [], comments: [] }
}

/** 本机缓存先显示；再从 core 聚合 relay 动态，按 (作者,正文,图片数) 去重防自己的帖子重复出现。 */
async function mergeFromCore(): Promise<void> {
  try {
    const core = await loadCirclePosts()
    const seen = new Set(mine.value.map(p => `${p.owner}|${p.text}|${p.imgs.length}`))
    const fresh = core.map(fromCore).filter(p => !seen.has(`${p.owner}|${p.text}|${p.imgs.length}`))
    mine.value = [...mine.value, ...fresh]
  } catch { /* 离线时本机即时缓存照常显示 */ }
}

const mine = ref<CirclePost[]>([])

/** 画布封面右下角那张头像：自己有头像用头像，否则用内置 logo（与 App / 欢迎页同一路径约定）。 */
const myAvatar = ref('')
const meAvatar = computed(() =>
  myAvatar.value || ((window as any).__NC_LOGO__ || import.meta.env.BASE_URL + 'nc-logo-vector.svg'))

/** 只有真实动态（本机 + relay 聚合）才进列表；一条都没有就走 S73 空态。 */
const posts = computed<CirclePost[]>(() => mine.value)

function avatarOf(post: CirclePost): string {
  if (!post.owner || post.owner.startsWith('demo:')) return ''
  return store.contactList.find(c => c.pubkey === post.owner)?.profile?.avatar || ''
}

function openPost(id: string) { router.push(`/circle/${id}`) }
function goPost() { router.push('/circle/post') }

onMounted(async () => {
  mine.value = readMine()
  try { await store.refresh() } catch { /* 离线也能看本机内容 */ }
  await mergeFromCore()
  // 自己的头像存在 profile 表里（与 MeView 一致），不在 contactList 里
  if (store.myPub) {
    try { myAvatar.value = (await getProfile(store.myPub))?.avatar || '' } catch { /* 读不到就用 logo */ }
  }
})
</script>

<template>
  <section class="nc-page nc-page--list">
    <!-- 画布 .feedtop：54 高、--topbar-bg、标题 18-600 居中；相机按钮在右 16 -->
    <header class="c-feedtop">
      <!-- 画布 #circle-empty 的顶栏左返回（#circle 那一屏因为是底部 tab 才没有）；
           本应用 圈子 不是 tab，没有返回就出不去，所以两态都留返回。 -->
      <button class="nc-icon-btn c-feedtop__back" aria-label="返回" @click="router.push('/messages')">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 5 8 12l7 7"/></svg>
      </button>
      <span class="c-feedtop__title">{{ t('home.tab.circle') }}</span>
      <button class="nc-icon-btn c-feedtop__cam" aria-label="发圈子" @click="goPost">
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h16a1.6 1.6 0 0 1 1.6 1.6v7a1.6 1.6 0 0 1-1.6 1.6H4a1.6 1.6 0 0 1-1.6-1.6v-7A1.6 1.6 0 0 1 4 9.5z"/><path d="M8.4 9.5l1.3-2.2a1.2 1.2 0 0 1 1-.6h2.6a1.2 1.2 0 0 1 1 .6l1.3 2.2"/><circle cx="12" cy="14.3" r="3.3"/><circle cx="17.4" cy="12" r=".9" fill="currentColor" stroke="none"/></svg>
      </button>
    </header>

    <div class="c-feedscroll">
      <!-- 画布 .cover：210 高，渐变山景全部画在 SVG 里（组件内不写裸 hex 到 CSS） -->
      <div class="c-cover">
        <svg class="c-cover__art" viewBox="0 0 390 210" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="cvSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#1b3a7a" />
              <stop offset="0.42" stop-color="#2f5fc0" />
              <stop offset="0.78" stop-color="#6f9be0" />
              <stop offset="1" stop-color="#a9c6ee" />
            </linearGradient>
            <linearGradient id="cvSun" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#fff8dd" />
              <stop offset="1" stop-color="#ffcf72" />
            </linearGradient>
            <linearGradient id="cvFar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#bcd4f4" />
              <stop offset="1" stop-color="#89a9d8" />
            </linearGradient>
            <linearGradient id="cvMid" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#557bb0" />
              <stop offset="1" stop-color="#3a5c8e" />
            </linearGradient>
            <linearGradient id="cvNear" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#22405f" />
              <stop offset="1" stop-color="#0f1e33" />
            </linearGradient>
          </defs>
          <rect width="390" height="210" fill="url(#cvSky)" />
          <circle cx="300" cy="56" r="42" fill="#ffe9a8" opacity=".13" />
          <circle cx="300" cy="56" r="23" fill="url(#cvSun)" />
          <path d="M0 152 C24 130 44 114 66 122 C90 131 100 102 122 90 C144 78 158 106 180 118 C202 130 216 110 240 102 C262 94 278 118 300 130 C322 142 340 126 362 114 L390 106 V210 H0 Z" fill="url(#cvFar)" opacity=".92" />
          <path d="M0 174 C26 152 50 140 74 150 C98 160 110 134 134 126 C158 118 172 144 196 154 C220 164 236 146 260 140 C284 134 300 156 324 166 C346 175 366 164 390 154 V210 H0 Z" fill="url(#cvMid)" opacity=".96" />
          <path d="M0 198 C40 182 70 174 100 186 C132 198 150 182 180 178 C212 174 232 192 264 198 C296 204 320 188 352 184 L390 188 V210 H0 Z" fill="url(#cvNear)" />
        </svg>
        <span class="c-cover__me">
          <img :src="meAvatar" alt="" />
        </span>
      </div>

      <!-- 有内容：画布 .feedlist（padding 34 12 12） -->
      <div v-if="posts.length" class="c-feedlist">
        <article v-for="p in posts" :key="p.id" class="c-frow">
          <span class="c-favatar">
            <img v-if="avatarOf(p)" :src="avatarOf(p)" :alt="p.name" />
            <svg v-else-if="p.art === 'li'" viewBox="0 0 48 48" aria-hidden="true">
              <rect width="48" height="48" fill="#cfe0f5" />
              <circle cx="24" cy="20" r="10" fill="#f3c9a2" />
              <path d="M13 19 Q13 8 24 8 Q35 8 35 19 Q31 13 24 13 Q17 13 13 19 Z" fill="#33312f" />
              <circle cx="20" cy="20" r="1" fill="#333" />
              <circle cx="28" cy="20" r="1" fill="#333" />
              <ellipse cx="24" cy="48" rx="15" ry="12" fill="#3f5f96" />
            </svg>
            <svg v-else-if="p.art === 'wang'" viewBox="0 0 48 48" aria-hidden="true">
              <rect width="48" height="48" fill="#f7dfe4" />
              <circle cx="24" cy="20" r="10" fill="#f7d2b0" />
              <path d="M13 19 Q13 8 24 8 Q35 8 35 19 Q31 12 24 12 Q17 12 13 19 Z" fill="#5a3a2a" />
              <rect x="12" y="16" width="5" height="16" rx="2.5" fill="#5a3a2a" />
              <rect x="31" y="16" width="5" height="16" rx="2.5" fill="#5a3a2a" />
              <circle cx="20" cy="20" r="1" fill="#333" />
              <circle cx="28" cy="20" r="1" fill="#333" />
              <ellipse cx="24" cy="48" rx="14" ry="11" fill="#d76a8a" />
            </svg>
            <template v-else>{{ p.name.slice(0, 1) }}</template>
          </span>

          <div class="c-fbody">
            <div class="c-fname">{{ p.name }}</div>
            <div class="c-ftext">{{ p.text }}</div>

            <div v-if="p.imgs.length" class="c-fimgs">
              <span v-for="(im, i) in p.imgs" :key="i" class="c-fimg">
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
                  <path d="M10 20l4-8 4 8-4 4z" fill="#fff" />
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

            <div class="c-fmeta">
              <span class="c-ftime">{{ p.time }}</span>
              <span class="c-fact">
                <button class="c-fact__btn" aria-label="查看动态与点赞" @click="openPost(p.id)">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-8-4.8-8-10a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 11c0 5.2-8 10-8 10z"/></svg>
                </button>
                <button class="c-fact__btn" aria-label="查看评论" @click="openPost(p.id)">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 11.5a8 8 0 0 1-9 8 8 8 0 0 1-3-.6L4 20l1.2-3.6A8 8 0 0 1 12 3.5a8 8 0 0 1 9 8z"/></svg>
                </button>
              </span>
            </div>

            <div v-if="p.likes.length" class="c-likes">{{ p.likes.join('　') }}</div>
          </div>
        </article>
      </div>

      <!-- 空态：画布 #circle-empty（.empty-hint：padding 56 30 0、图标 54、标题 16-600、副文案 14） -->
      <div v-else class="c-empty">
        <svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="3" />
          <circle cx="12" cy="3" r="1.5" fill="currentColor" stroke="none" />
          <circle cx="19.8" cy="16.5" r="1.5" fill="currentColor" stroke="none" />
          <circle cx="4.2" cy="16.5" r="1.5" fill="currentColor" stroke="none" />
        </svg>
        <div class="c-empty__title">{{ t('circle.empty.title') }}</div>
        <div class="c-empty__sub">{{ t('circle.empty.sub') }}</div>
        <button class="nc-btn nc-btn--primary c-empty__btn" @click="goPost">{{ t('circle.empty.postFirst') }}</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 画布 .feedtop */
.c-feedtop {
  height: 54px; flex: 0 0 auto; position: relative;
  display: flex; align-items: center; justify-content: center;
  background: var(--topbar-bg);
}
.c-feedtop__title { font-size: var(--font-lg); font-weight: 600; color: var(--text); }
.c-feedtop__back { position: absolute; left: 8px; }
.c-feedtop__cam { position: absolute; right: 8px; }

/* 画布 .feedscroll / .cover */
.c-feedscroll { flex: 1; min-height: 0; overflow-y: auto; background: var(--list-bg); }
.c-cover { height: 210px; position: relative; background: var(--brand-deep-bg); }
.c-cover__art { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.c-cover__me { position: absolute; right: 14px; bottom: -24px; display: block; }
.c-cover__me img {
  width: 62px; height: 62px; display: block;
  border: 3px solid var(--surface); border-radius: var(--radius-xs);
}

/* 画布 .feedlist / .frow */
.c-feedlist { padding: 34px 12px 12px; }
.c-frow {
  display: flex; gap: 10px; padding: 12px 0;
  border-bottom: 1px solid var(--row-line);
}
.c-favatar {
  flex: 0 0 44px; width: 44px; height: 44px; overflow: hidden;
  border-radius: var(--radius-xs); background: var(--primary-soft);
  display: flex; align-items: center; justify-content: center;
  color: var(--primary); font-weight: 700; font-size: var(--font-md);
}
.c-favatar img, .c-favatar svg { width: 44px; height: 44px; display: block; object-fit: cover; }

.c-fbody { flex: 1; min-width: 0; }
.c-fname { color: var(--link); font-size: 15px; font-weight: 600; }
.c-ftext { font-size: 15px; color: var(--text); line-height: 1.6; margin: 5px 0 8px; }

.c-fimgs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; max-width: 240px; }
.c-fimg { display: block; }
.c-fimg img, .c-fimg svg {
  width: 100%; aspect-ratio: 1; display: block;
  border-radius: var(--radius-xs); object-fit: cover;
}

.c-fmeta { display: flex; align-items: center; justify-content: space-between; margin-top: 8px; }
.c-ftime { font-size: var(--font-xs); color: var(--text-tertiary); }
.c-fact { display: flex; gap: 14px; }
.c-fact__btn {
  display: inline-flex; align-items: center; justify-content: center;
  width: 18px; height: 18px; padding: 0; border: 0; background: transparent;
  color: var(--text-tertiary); cursor: pointer;
}
.c-fact__btn svg { width: 18px; height: 18px; }

/* 画布 .likes：浅底、radius 6、14 号 --link */
.c-likes {
  margin-top: 8px; padding: 8px 10px; border-radius: var(--radius-xs);
  background: var(--primary-soft); color: var(--link);
  font-size: 14px; line-height: 1.6;
}

/* 画布 .empty-hint / .eh-title / .eh-sub（#circle-empty 里是 padding-top:56px） */
.c-empty {
  display: flex; flex-direction: column; align-items: center; text-align: center;
  padding: 56px 30px 0; color: var(--text-tertiary);
}
.c-empty svg { margin-bottom: 16px; color: var(--text-tertiary); }
.c-empty__title { font-size: var(--font-md); font-weight: 600; color: var(--text-secondary); margin-bottom: 8px; }
.c-empty__sub { font-size: 14px; color: var(--text-tertiary); line-height: 1.7; }
.c-empty__btn { max-width: 260px; margin-top: var(--space-5); }
</style>
