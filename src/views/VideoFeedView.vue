<script setup lang="ts">
// 视频号 · 公开 feed（P2 MVP）：只显示签名可验的 public 视频清单，视频本体走外部 URL。
import NcIcon from '../components/NcIcon.vue'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { fetchPublicVideos, publishCircleVideoLink, type CircleVideo } from '../core/circle-video'
import { listFollows } from '../core/video-follows'
import { useI18n } from '../i18n/composables/useI18n'

const router = useRouter()
const store = useAppStore()
const { t } = useI18n()

const videos = ref<CircleVideo[]>([])
const loading = ref(true)
const toast = ref('')
const tab = ref<'all' | 'follow'>('all')
const follows = ref<string[]>([])

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}
function nameOf(pub: string): string {
  const c = store.contactList.find(x => x.pubkey === pub)
  return (c && (c.remark || c.profile?.displayName)) || pub.slice(0, 8)
}
function avatarOf(pub: string): string {
  return store.contactList.find(x => x.pubkey === pub)?.profile?.avatar || ''
}
async function load() {
  loading.value = true
  follows.value = await listFollows()
  try { videos.value = await fetchPublicVideos({ ttlMs: 3000 }) }
  finally { loading.value = false }
}
async function publish() {
  const url = window.prompt(t('circle.video.linkPrompt'))
  if (!url) return
  if (!/^https?:\/\//i.test(url.trim())) { flash(t('circle.video.linkInvalid')); return }
  const caption = window.prompt(t('video.feed.captionPrompt')) || ''
  try {
    await publishCircleVideoLink({ url: url.trim(), mime: 'video/mp4', caption, visibility: 'public' })
    await load()
    flash(t('circle.video.posted'))
  } catch { flash(t('circle.video.failed')) }
}
const shown = computed(() => tab.value === 'follow' ? videos.value.filter(v => follows.value.includes(v.author)) : videos.value)

onMounted(async () => { try { await store.refresh() } catch { /* offline */ }; await load() })
</script>

<template>
  <section class="nc-page nc-page--list">
    <header class="nc-header">
      <button class="nc-icon-btn" :aria-label="t('aria.back')" @click="router.push('/circle')"><NcIcon name="arrow-left" :size="24" /></button>
      <span class="nc-header__title">{{ t('video.feed.title') }}</span>
      <button class="nc-icon-btn" :aria-label="t('video.feed.publish')" @click="publish">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
      </button>
    </header>

    <div class="v-tabs">
      <button type="button" :class="{ 'is-on': tab === 'all' }" @click="tab = 'all'">{{ t('video.feed.all') }}</button>
      <button type="button" :class="{ 'is-on': tab === 'follow' }" @click="tab = 'follow'">{{ t('video.feed.following') }}</button>
    </div>
    <div class="nc-page__body nc-page__scroll v-feed">
      <div v-if="loading" class="v-empty">{{ t('common.loading') }}</div>
      <div v-else-if="!videos.length" class="v-empty">{{ t('video.feed.empty') }}</div>
      <div v-else class="v-grid">
        <article v-for="v in shown" :key="v.q" class="v-card">
          <video v-if="v.remoteUrl" :src="v.remoteUrl" controls preload="metadata" playsinline></video>
          <div class="v-card__body">
            <button type="button" class="v-card__author" @click="router.push('/v/' + v.author)">
              <span class="v-avatar"><img v-if="avatarOf(v.author)" :src="avatarOf(v.author)" alt="" /><template v-else>{{ nameOf(v.author).slice(0, 1) }}</template></span>
              <span class="v-card__name">{{ nameOf(v.author) }}</span>
            </button>
            <p v-if="v.caption" class="v-card__cap">{{ v.caption }}</p>
            <span class="v-card__meta">{{ Math.round(v.durationSec) }}s</span>
          </div>
        </article>
      </div>
    </div>
    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<style scoped>
.v-tabs { display: flex; gap: 16px; padding: 0 16px; border-bottom: 1px solid var(--row-line); background: var(--surface); }
.v-tabs button { height: 40px; padding: 0; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--text-secondary); font-size: 14px; cursor: pointer; }
.v-tabs button.is-on { border-bottom-color: var(--primary); color: var(--text); font-weight: 600; }
.v-feed { padding: 12px; }
.v-empty { padding: 48px 0; text-align: center; color: var(--text-tertiary); font-size: 13px; }
.v-grid { display: flex; flex-direction: column; gap: 12px; }
.v-card { border: 1px solid var(--row-line); border-radius: 12px; overflow: hidden; background: var(--surface); }
.v-card video { display: block; width: 100%; max-height: 380px; background: #000; }
.v-card__body { padding: 8px 12px 10px; }
.v-card__author { display: inline-flex; align-items: center; gap: 8px; padding: 0; border: 0; background: transparent; cursor: pointer; }
.v-avatar { width: 28px; height: 28px; border-radius: 6px; overflow: hidden; background: var(--surface-tint); color: var(--text-secondary); font-size: 12px; display: inline-flex; align-items: center; justify-content: center; }
.v-avatar img { width: 100%; height: 100%; object-fit: cover; }
.v-card__name { font-size: 13px; color: var(--text); }
.v-card__cap { margin: 6px 0 0; font-size: 14px; color: var(--text); }
.v-card__meta { display: block; margin-top: 4px; font-size: 11px; color: var(--text-tertiary); }
</style>
