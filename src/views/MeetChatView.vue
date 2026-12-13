<script setup lang="ts">
// 遇见 · 临时对话（E-F / v1.1）：最后一条消息起 7 天；名片 24h 到期不影响对话。
import NcIcon from '../components/NcIcon.vue'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { relay } from '../core/relay'
import type { MeetProfile } from '../core/meet'
import { useI18n } from '../i18n/composables/useI18n'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t } = useI18n()

const tempPub = computed(() => String(route.params.id || ''))
const profile = ref<MeetProfile | null>(null)
const loading = ref(true)
const draft = ref('')
const busy = ref(false)
const toast = ref('')
const menuOpen = ref(false)
const confirmAction = ref<'' | 'end' | 'forget'>('')
const listEl = ref<HTMLElement | null>(null)

const chat = computed(() => store.meetChats.find(c => c.tempPub === tempPub.value) || null)
const alias = computed(() => chat.value?.alias || profile.value?.alias || t('meet.chat.aliasFallback'))
const avatar = computed(() => chat.value?.avatar || profile.value?.avatar || '')
const expiredProfile = computed(() => !!profile.value && (profile.value.expired || !!profile.value.revoked))
const offline = computed(() => relay.getStatus() === 'offline')
const gone = computed(() => !loading.value && !chat.value && !!profile.value && (profile.value.expired || !!profile.value.revoked))

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}
function timeOf(ts: number): string {
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
async function scrollBottom() {
  await nextTick()
  if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight
}

onMounted(async () => {
  await store.meetRefresh()
  profile.value = (await store.meetProfile(tempPub.value)) || null
  await store.meetMarkChatSeen(tempPub.value)
  loading.value = false
  await scrollBottom()
})

function openProfile() {
  router.push({ path: `/meet/u/${tempPub.value}`, query: { from: 'chat' } })
}

async function send() {
  const text = draft.value.trim()
  if (!text || busy.value) return
  busy.value = true
  try {
    const msg = await store.meetSendMessage(tempPub.value, text)
    if (!msg) { flash(t('meet.chat.sendFail')); return }
    draft.value = ''
    await scrollBottom()
    if (msg.status === 'failed') flash(t('meet.chat.sendFail'))
  } catch { flash(t('meet.chat.sendFail')) }
  finally { busy.value = false }
}

async function addFriend() {
  menuOpen.value = false
  if (busy.value) return
  busy.value = true
  try {
    const ok = await store.meetAddFriend(tempPub.value, t('meet.hellos.addGreeting'))
    flash(ok ? t('meet.chat.friendSent') : t('meet.chat.sendFail'))
  } catch { flash(t('meet.chat.sendFail')) }
  finally { busy.value = false }
}

async function doConfirm() {
  const action = confirmAction.value
  confirmAction.value = ''
  if (!action) return
  if (action === 'end') await store.meetEndChat(tempPub.value)
  else await store.meetForget(tempPub.value)
  flash(action === 'end' ? t('meet.chat.ended') : t('meet.profile.hidden'))
  setTimeout(() => router.replace('/meet'), 300)
}
</script>

<template>
  <section class="nc-page nc-page--chat nc-meet-chat">
    <header class="nc-header">
      <button class="nc-icon-btn" :aria-label="t('aria.back')" @click="router.push('/meet/hellos')">
        <NcIcon name="arrow-left" :size="24" />
      </button>
      <button type="button" class="nc-meet-chat__peer" @click="openProfile">
        <span class="nc-avatar nc-meet-chat__avatar">
          <img v-if="avatar" :src="avatar" :alt="alias" />
          <template v-else>{{ alias.slice(0, 1) }}</template>
        </span>
        <span class="nc-meet-chat__name">{{ alias }}</span>
      </button>
      <button class="nc-icon-btn" :aria-label="t('aria.more')" @click="menuOpen = !menuOpen">···</button>
    </header>

    <div class="nc-meet-chat__tip">{{ t('meet.chat.tip') }}</div>
    <div v-if="offline" class="nc-meet-chat__net">{{ t('meet.chat.network') }}</div>
    <div v-if="profile?.revoked" class="nc-meet-chat__status">{{ t('meet.chat.cardRevoked') }}</div>
    <div v-else-if="expiredProfile" class="nc-meet-chat__status">{{ t('meet.chat.cardExpired') }}</div>

    <div v-if="loading" class="nc-meet-chat__loading">
      <span class="nc-spinner"></span>{{ t('common.loading') }}
    </div>

    <div v-else-if="gone" class="nc-meet-chat__gone">
      <p>{{ t('meet.chat.expired') }}</p>
      <button class="nc-btn nc-btn--ghost" @click="router.replace('/meet')">{{ t('meet.chat.backSquare') }}</button>
    </div>

    <template v-else>
      <div ref="listEl" class="nc-meet-chat__messages">
        <div v-if="!chat?.messages.length" class="nc-meet-chat__empty">{{ t('meet.chat.empty') }}</div>
        <div
          v-for="m in chat?.messages || []"
          :key="m.id"
          class="nc-meet-bubble"
          :class="m.from === 'me' ? 'is-me' : 'is-them'"
        >
          <span class="nc-meet-bubble__text">{{ m.text }}</span>
          <span class="nc-meet-bubble__meta">
            {{ timeOf(m.ts) }}<template v-if="m.status === 'failed'"> · {{ t('meet.chat.failed') }}</template>
          </span>
        </div>
      </div>

      <div class="nc-meet-chat__input">
        <input v-model="draft" class="nc-input" maxlength="500" :placeholder="t('meet.chat.placeholder')" @keyup.enter="send" />
        <button class="nc-btn nc-btn--primary" :disabled="busy || !draft.trim()" @click="send">{{ t('meet.chat.send') }}</button>
      </div>
    </template>

    <div v-if="menuOpen" class="nc-meet-menu" @click.self="menuOpen = false">
      <button type="button" class="nc-meet-menu__item" @click="addFriend">{{ t('meet.chat.menuAdd') }}</button>
      <button type="button" class="nc-meet-menu__item" @click="menuOpen = false; confirmAction = 'end'">{{ t('meet.chat.menuEnd') }}</button>
      <button type="button" class="nc-meet-menu__item nc-meet-menu__item--danger" @click="menuOpen = false; confirmAction = 'forget'">{{ t('meet.chat.menuForget') }}</button>
    </div>

    <div v-if="confirmAction" class="nc-modal-scrim" @click.self="confirmAction = ''">
      <div class="nc-modal">
        <p class="nc-modal__text">{{ confirmAction === 'end' ? t('meet.chat.endConfirm') : t('meet.chat.forgetConfirm') }}</p>
        <div class="nc-modal__actions">
          <button class="nc-btn nc-btn--ghost" @click="confirmAction = ''">{{ t('common.cancel') }}</button>
          <button class="nc-btn nc-btn--primary" @click="doConfirm">{{ t('common.confirm') }}</button>
        </div>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<style scoped>
.nc-meet-chat { display: flex; flex-direction: column; }
.nc-meet-chat__peer { display: inline-flex; align-items: center; gap: var(--space-2); min-width: 0; border: 0; background: transparent; cursor: pointer; }
.nc-meet-chat__avatar { width: 28px; height: 28px; flex: none; border-radius: 8px; overflow: hidden; background: var(--surface-tint); color: var(--text-secondary); font-size: 12px; }
.nc-meet-chat__avatar img { width: 100%; height: 100%; object-fit: cover; }
.nc-meet-chat__name { font-size: var(--font-sm); font-weight: 600; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nc-meet-chat__tip { flex: none; padding: 6px var(--space-4); background: #fff4e5; color: #8a5a00; font-size: var(--font-xs); text-align: center; }
.nc-meet-chat__net { flex: none; padding: 5px var(--space-4); background: var(--danger-soft); color: var(--danger-ink); font-size: var(--font-xs); text-align: center; }
.nc-meet-chat__status { flex: none; padding: 5px var(--space-4); background: var(--surface-tint); color: var(--text-tertiary); font-size: var(--font-xs); text-align: center; }
.nc-meet-chat__loading { display: flex; align-items: center; justify-content: center; gap: var(--space-2); padding: var(--space-8) 0; color: var(--text-tertiary); }
.nc-meet-chat__gone { display: flex; flex-direction: column; align-items: center; gap: var(--space-4); padding: var(--space-8) 0; color: var(--text-secondary); }
.nc-meet-chat__messages { flex: 1; overflow-y: auto; padding: var(--space-4); background: var(--chat-bg); display: flex; flex-direction: column; gap: var(--space-3); }
.nc-meet-chat__empty { margin: auto; color: var(--text-tertiary); font-size: var(--font-sm); }
.nc-meet-bubble { max-width: 78%; display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border-radius: 10px; font-size: var(--font-md); line-height: 1.45; word-break: break-word; }
.nc-meet-bubble.is-me { align-self: flex-end; background: var(--bubble-self); color: var(--bubble-self-ink); }
.nc-meet-bubble.is-them { align-self: flex-start; background: var(--bubble-other); color: var(--bubble-other-ink); border: 1px solid var(--bubble-other-line); }
.nc-meet-bubble__meta { font-size: 10px; opacity: .65; align-self: flex-end; }
.nc-meet-chat__input { flex: none; display: flex; gap: var(--space-2); padding: var(--space-3); border-top: 1px solid var(--row-line); background: var(--surface); }
.nc-meet-chat__input .nc-input { flex: 1; }
.nc-meet-menu { position: fixed; top: 52px; right: 12px; z-index: 240; min-width: 160px; padding: var(--space-2); border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface); }
.nc-meet-menu__item { width: 100%; padding: 10px 12px; border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--text); font-size: var(--font-sm); text-align: left; cursor: pointer; }
.nc-meet-menu__item:hover { background: var(--surface-tint); }
.nc-meet-menu__item--danger { color: var(--danger); }
</style>
