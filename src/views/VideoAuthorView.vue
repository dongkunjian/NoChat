<script setup lang="ts">
// 视频号 · 作者主页（P2）：某作者的全部公开视频。
import NcIcon from '../components/NcIcon.vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { fetchAuthorVideos, type CircleVideo } from '../core/circle-video'
import { isFollowing, toggleFollow } from '../core/video-follows'
import { useI18n } from '../i18n/composables/useI18n'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t } = useI18n()

const pub = computed(() => String(route.params.pub || ''))
const videos = ref<CircleVideo[]>([])
const following = ref(false)
const loading = ref(true)
const contact = computed(() => store.contactList.find(c => c.pubkey === pub.value))
const name = computed(() => (contact.value && (contact.value.remark || contact.value.profile?.displayName)) || pub.value.slice(0, 8))
const avatar = computed(() => contact.value?.profile?.avatar || '')

onMounted(async () => {
  try { await store.refresh() } catch { /* offline */ }
  following.value = await isFollowing(pub.value)
  try { videos.value = await fetchAuthorVideos(pub.value, { ttlMs: 3000 }) }
  finally { loading.value = false }
})
async function toggle() { following.value = await toggleFollow(pub.value) }
</script>

<template>
  <section class="nc-page nc-page--list">
    <header class="nc-header">
      <button class="nc-icon-btn" :aria-label="t('aria.back')" @click="router.push('/v')"><NcIcon name="arrow-left" :size="24" /></button>
      <span class="nc-header__title">{{ name }}</span>
      <span class="nc-header__spacer"></span>
    </header>
    <div class="nc-page__body nc-page__scroll va-body">
      <div class="va-hero">
        <span class="va-avatar"><img v-if="avatar" :src="avatar" alt="" /><template v-else>{{ name.slice(0, 1) }}</template></span>
        <div class="va-name">{{ name }}</div>
        <div class="va-sub">{{ t('video.author.count', { n: videos.length }) }}</div>
        <button class="va-follow" :class="{ 'is-on': following }" @click="toggle">{{ following ? t('video.follow.on') : t('video.follow.off') }}</button>
      </div>
      <div v-if="loading" class="va-empty">{{ t('common.loading') }}</div>
      <div v-else-if="!videos.length" class="va-empty">{{ t('video.author.empty') }}</div>
      <div v-else class="va-grid">
        <article v-for="v in videos" :key="v.q" class="va-card">
          <video v-if="v.remoteUrl" :src="v.remoteUrl" controls preload="metadata" playsinline></video>
          <p v-if="v.caption" class="va-cap">{{ v.caption }}</p>
        </article>
      </div>
    </div>
  </section>
</template>

<style scoped>
.va-body { padding: 16px; }
.va-hero { display: flex; flex-direction: column; align-items: center; padding: 16px 0 20px; }
.va-avatar { width: 72px; height: 72px; border-radius: 14px; overflow: hidden; background: var(--surface-tint); color: var(--text-secondary); font-size: 26px; display: inline-flex; align-items: center; justify-content: center; }
.va-avatar img { width: 100%; height: 100%; object-fit: cover; }
.va-name { margin-top: 10px; font-size: 18px; font-weight: 600; color: var(--text); }
.va-sub { margin-top: 4px; font-size: 12px; color: var(--text-tertiary); }
.va-follow { margin-top: 10px; min-width: 96px; height: 34px; border: 1px solid var(--primary); border-radius: 17px; background: var(--primary); color: var(--on-primary); font-size: 13px; cursor: pointer; }
.va-follow.is-on { background: var(--surface); color: var(--primary); }
.va-empty { padding: 40px 0; text-align: center; color: var(--text-tertiary); font-size: 13px; }
.va-grid { display: flex; flex-direction: column; gap: 12px; }
.va-card { border: 1px solid var(--row-line); border-radius: 12px; overflow: hidden; background: var(--surface); }
.va-card video { display: block; width: 100%; max-height: 380px; background: #000; }
.va-cap { margin: 8px 12px 10px; font-size: 14px; color: var(--text); }
</style>
