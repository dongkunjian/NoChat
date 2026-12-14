<script setup lang="ts">
// 通话 · 语音 / 视频（画布 #chat-voice-call、#chat-video-call，01 篇 S67 / S101）
//
// 真实 WebRTC：进入本页即向对端发起通话信令（CALL_SIGNAL 1050，经中继交换 SDP/ICE），
// 收到 answer 且 ICE 连通后才显示「已接通」并开始计时。未接通不谎报。
// 被叫端由 App.vue 的来电浮层接听后跳转进来，此时会话已建立，本页只挂 UI。
// 媒体点对点直连，不经中继；信令密文封装，中继只见密文与路由标签。
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'
import {
  callAvailable, startOutgoing, setMuted, setSpeaker, endCall, reset,
  onState, onLocalStream, onRemoteStream, getState, getLocalStream, getRemoteStream,
  prewarmIce, onCallQuality,
  type CallState,
} from '../core/call'
import type { CallQuality } from '../core/call-turn'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t } = useI18n()

const convId = computed(() => String(route.params.convId || ''))
const isVideo = computed(() => String(route.query.video || '') === '1')
/** 被叫接听后跳进来：会话已在 App.vue 的 acceptIncoming 建立，本页不再发 offer。 */
const isIncoming = computed(() => String(route.query.incoming || '') === '1')

const peer = computed(() => store.contactList.find(c => c.pubkey === convId.value))
const peerName = computed(() =>
  peer.value ? (peer.value.remark || peer.value.profile?.displayName || t('common.unnamedFriend')) : t('common.unnamedFriend'))
const peerAvatar = computed(() => peer.value?.profile?.avatar || '')

const muted = ref(false)
const speakerOn = ref(true)
const flipped = ref(false)
const seconds = ref(0)
const status = ref<CallState>(getState())
const toast = ref('')
const localVideo = ref<HTMLVideoElement | null>(null)
const remoteVideo = ref<HTMLVideoElement | null>(null)

let timer: number | undefined
let startedAt = 0
let offState: (() => void) | null = null
let offLocal: (() => void) | null = null
let offRemote: (() => void) | null = null

const clock = computed(() => {
  const m = String(Math.floor(seconds.value / 60)).padStart(2, '0')
  const s = String(seconds.value % 60).padStart(2, '0')
  return `${m}:${s}`
})

const statusText = computed(() => {
  switch (status.value) {
    case 'connecting': return '正在呼叫…'
    case 'connected': return '已接通'
    case 'ended': return isIncoming.value ? '通话已结束' : '对方未接听'
    case 'error': return '通话未接通'
    default: return '准备中…'
  }
})

/** 层 0：主叫等待时的诚实提示 + 超时后的预约建议。 */
const connectingHint = computed(() => {
  if (status.value !== 'connecting') return ''
  if (connectSeconds.value <= 3) return '正在等待对方接听…'
  if (connectSeconds.value <= 10) return '对方可能需要几秒收到来电通知'
  return '对方可能不在手机旁，稍后会看到未接来电'
})

/** 主叫超时后显示：预约通话 + 重拨。 */
const showRetry = computed(() => !isIncoming.value && (status.value === 'ended' || status.value === 'error'))

const connectSeconds = ref(0)
const callQuality = ref<CallQuality>('unknown')
let offQuality: (() => void) | null = null

const qualityText = computed(() => {
  switch (callQuality.value) {
    case 'direct-fast': return t('call.quality.fast')
    case 'direct': return t('call.quality.direct')
    case 'relay': return t('call.quality.relay')
    default: return ''
  }
})
let connectTimer: number | undefined
function startConnectClock() {
  connectSeconds.value = 0
  if (connectTimer) clearInterval(connectTimer)
  connectTimer = window.setInterval(() => { connectSeconds.value++ }, 1000)
}
function stopConnectClock() {
  if (connectTimer) { clearInterval(connectTimer); connectTimer = undefined }
  connectSeconds.value = 0
}

/** 重拨：发完 offer 回到等待（保留媒体，重建 pc）。 */
function retry() {
  status.value = 'connecting'
  void doStartOutgoing()
}

function sendBookMsg() {
  router.replace({ path: '/chat/' + convId.value })
  setTimeout(() => { window.dispatchEvent(new CustomEvent('nochat:book-call', { detail: { peer: convId.value, video: isVideo.value } })) }, 350)
}

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 2400)
}

function stopTimer() {
  if (timer) { clearInterval(timer); timer = undefined }
}

function applyState(s: CallState) {
  status.value = s
  if (s === 'connecting') startConnectClock()
  else stopConnectClock()
  if (s === 'connected' && !startedAt) {
    startedAt = Date.now()
    seconds.value = 0
    stopTimer()
    timer = window.setInterval(() => { seconds.value = Math.floor((Date.now() - startedAt) / 1000) }, 1000)
  } else if (s === 'ended' || s === 'error') {
    stopTimer()
  }
}

function bindStreams() {
  if (localVideo.value) {
    const s = getLocalStream()
    if (s) localVideo.value.srcObject = s
  }
  if (remoteVideo.value) {
    const s = getRemoteStream()
    if (s) remoteVideo.value.srcObject = s
  }
}

function toggleMute() {
  muted.value = !muted.value
  setMuted(muted.value)
  flash(muted.value ? t('call.muted') : t('call.unmuted'))
}
function toggleSpeaker() {
  speakerOn.value = !speakerOn.value
  setSpeaker(speakerOn.value)
  flash(speakerOn.value ? t('call.speakerOn') : t('call.speakerOff'))
}
function toggleFlip() {
  flipped.value = !flipped.value
  flash(flipped.value ? t('call.flipOn') : t('call.flipOff'))
}

function switchMode() {
  router.replace({ path: `/call/${convId.value}`, query: isIncoming.value ? { video: isVideo.value ? undefined : '1', incoming: '1' } : (isVideo.value ? {} : { video: '1' }) })
}

function hangup() {
  endCall()
  router.replace(`/chat/${convId.value}`)
}
function backToChat() { hangup() }

onMounted(async () => {
  await store.refresh().catch(() => { /* 离线也能看到名字 */ })
  prewarmIce() // 层 0：通话页进入即预热候选

  // 挂全局 handler（单例会话，主叫/被叫共用）
  offState = onState(applyState)
  offQuality = onCallQuality(q => { callQuality.value = q })
  offLocal = onLocalStream(s => { if (localVideo.value && s) localVideo.value.srcObject = s })
  offRemote = onRemoteStream(s => { if (remoteVideo.value && s) remoteVideo.value.srcObject = s })

  if (isIncoming.value) {
    // 被叫：会话已在 App.vue 接听时建好，只回填状态与流
    applyState(getState())
    requestAnimationFrame(bindStreams)
    return
  }

  // 主叫：校验对端 + 能力，然后发起
  if (!peer.value) { applyState('error'); return }
  if (!callAvailable()) { applyState('error'); flash('当前环境不支持通话'); return }
  void doStartOutgoing()
})

async function doStartOutgoing() {
  const xpub = peer.value?.profile?.xpub || ''
  if (!xpub) { applyState('error'); flash('对方还没公开加密公钥')
    return
  }
  const ok = await startOutgoing({ video: isVideo.value, peer: { edPub: convId.value, xPub: xpub } })
  if (!ok) { applyState('error'); return }
}

onUnmounted(() => {
  stopTimer()
  stopConnectClock()
  offState?.(); offLocal?.(); offRemote?.()
  // 通话页卸载即挂断（除非是被叫还没接听就退回——那种情况 App.vue 会清浮层）
  if (getState() === 'connecting' || getState() === 'connected') endCall()
  else reset()
})
</script>

<template>
  <section class="call" :class="{ 'call--video': isVideo }">
    <!-- 语音：白底顶栏「语音通话」左返回 -->
    <header v-if="!isVideo" class="call__nav">
      <button class="call__back" :aria-label="t('aria.back')" @click="backToChat">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
      <span class="call__ttl">{{ t('call.voice') }}</span>
      <span class="call__act" />
    </header>

    <div class="call__screen">
      <!-- 视频：整屏对方画面 + 右下自己的小画面 -->
      <template v-if="isVideo">
        <video ref="remoteVideo" class="call__remote" autoplay playsinline />
        <video v-if="isIncoming || status !== 'idle'" ref="localVideo" class="call__self" :class="{ 'is-flip': flipped }" autoplay playsinline muted />
        <div class="call__video-top">
          <span class="call__name">{{ peerName }}</span>
          <span class="call__sub">{{ statusText }} · 端到端加密 · {{ clock }}</span>
        </div>
      </template>

      <!-- 语音：竖排头像 + 名字 + 状态 -->
      <template v-else>
        <div class="call__avatar">
          <img v-if="peerAvatar" :src="peerAvatar" alt="" />
          <span v-else class="call__avatar-ph">{{ peerName.slice(0, 1) }}</span>
        </div>
        <div class="call__who">
          <div class="call__name">{{ peerName }}</div>
          <div class="call__sub">{{ t('call.voice') }} · 端到端加密 · {{ clock }}</div>
          <div class="call__stat" :class="'is-' + status">{{ statusText }}<span v-if="qualityText && status === 'connected'" class="call__quality">{{ qualityText }}</span></div>
        </div>
      </template>
    </div>

    <!-- 操作条 -->
    <div class="call__acts">
      <button class="call__btn" :class="{ 'call__btn--on': !muted }" :aria-label="t('call.mute')" @click="toggleMute">
        <svg v-if="!muted" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>
        <svg v-else width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="1" y1="1" x2="23" y2="23"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/><path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"/><line x1="12" y1="19" x2="12" y2="23"/></svg>
      </button>
      <button class="call__btn" :class="{ 'call__btn--on': speakerOn }" :aria-label="t('call.speaker')" @click="toggleSpeaker">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
      </button>
      <button v-if="isVideo" class="call__btn" :class="{ 'call__btn--on': flipped }" :aria-label="t('call.flip')" @click="toggleFlip">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 4v6h-6"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
      </button>
      <button class="call__btn call__btn--switch" :aria-label="isVideo ? '切到语音' : '切到视频'" @click="switchMode">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="14" height="12" rx="2"/><path d="M22 8l-6 4 6 4V8z"/></svg>
      </button>
      <button class="call__btn call__btn--hang" :aria-label="t('call.hangup')" @click="hangup">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
      </button>
    </div>

    <transition name="fade">
      <div v-if="toast" class="call__toast">{{ toast }}</div>
    </transition>
  </section>
</template>

<style scoped>
.call {
  position: fixed; inset: 0; z-index: 120;
  display: flex; flex-direction: column;
  background: var(--surface);
}
.call__nav {
  flex: 0 0 56px; display: flex; align-items: center; justify-content: space-between;
  padding: 0 12px; background: var(--surface); border-bottom: 1px solid var(--row-line);
}
.call__back { border: 0; background: none; color: var(--text); cursor: pointer; display: flex; }
.call__ttl { font-size: 17px; font-weight: 600; color: var(--text); }
.call__act { width: 32px; }
.call__screen {
  flex: 1 1 auto; position: relative; overflow: hidden;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  background: var(--bg);
}
.call--video .call__screen { background: #10141c; }
.call__remote {
  position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: cover; background: #10141c;
}
.call__self {
  position: absolute; right: 16px; bottom: 132px;
  width: 96px; height: 132px; object-fit: cover;
  border-radius: 12px; background: #202532;
  border: 1px solid rgba(255, 255, 255, 0.25);
}
.call__self.is-flip { transform: scaleX(-1); }
.call__video-top {
  position: absolute; top: 0; left: 0; right: 0;
  padding: 20px 24px; text-align: center;
  background: rgba(0, 0, 0, 0.42);
  color: #fff;
}
.call__name { font-size: 19px; font-weight: 600; }
.call__sub { font-size: 13px; color: rgba(255, 255, 255, 0.82); margin-top: 4px; }
.call__avatar {
  width: 118px; height: 118px; border-radius: 50%; overflow: hidden;
  background: var(--primary-soft); display: flex; align-items: center; justify-content: center;
}
.call__avatar img { width: 100%; height: 100%; object-fit: cover; }
.call__avatar-ph { font-size: 40px; color: var(--primary); font-weight: 600; }
.call__who { margin-top: 28px; text-align: center; }
.call__who .call__name { color: var(--text); }
.call__who .call__sub { color: var(--muted); margin-top: 8px; }
.call__stat { margin-top: 10px; font-size: 14px; color: var(--muted); }
.call__stat.is-connected { color: var(--primary); }
.call__stat.is-error, .call__stat.is-ended { color: var(--danger); }
.call__hint { margin-top: 6px; font-size: 12px; color: var(--text-tertiary); }
.call__quality { margin-left: 8px; padding: 1px 8px; border-radius: 4px; background: var(--primary-soft); color: var(--primary); font-size: 11px; font-weight: 500; }
.call__retry { display: flex; gap: 12px; margin-top: 20px; }
.call__retry-btn { min-width: 112px; height: 40px; border: 1px solid var(--border-strong); border-radius: 20px; background: var(--surface); color: var(--text-secondary); font-size: 14px; cursor: pointer; }
.call__retry-btn--primary { border-color: var(--primary); background: var(--primary); color: var(--on-primary); }
.call__acts {
  flex: 0 0 104px; height: 104px;
  display: flex; align-items: center; justify-content: center; gap: 26px;
  background: var(--surface);
  border-top: 1px solid var(--row-line);
  padding-bottom: var(--safe-bottom);
}
.call__btn {
  width: 56px; height: 56px; flex: none;
  display: flex; align-items: center; justify-content: center;
  border: 0; border-radius: 50%;
  background: var(--primary-soft); color: var(--text);
  cursor: pointer;
}
.call__btn svg { width: 24px; height: 24px; }
.call__btn--on { background: var(--primary); color: var(--on-primary); }
.call__btn--hang { background: var(--danger); color: var(--on-danger); }
.call__btn--switch { background: var(--surface-2, var(--primary-soft)); }
.call--video .call__acts { border-top-color: var(--border); }
.call__toast {
  position: absolute; left: 50%; bottom: 130px; transform: translateX(-50%);
  background: rgba(0, 0, 0, 0.78); color: #fff;
  padding: 8px 16px; border-radius: 18px; font-size: 13px;
  pointer-events: none; max-width: 80%; text-align: center;
}
.fade-enter-active, .fade-leave-active { transition: opacity 0.2s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
