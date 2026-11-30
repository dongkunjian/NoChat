<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { compressImage } from '../core/image'
import type { Message } from '../core/types'

const store = useAppStore()
const route = useRoute()
const router = useRouter()
const id = computed(() => String(route.params.id || ''))

const draft = ref('')
const showEmoji = ref(false)
const toast = ref('')
const recording = ref(false)
const recordingSeconds = ref(0)
const listEl = ref<HTMLElement | null>(null)
let recorder: MediaRecorder | null = null
let recChunks: Blob[] = []
let recStart = 0
let timer: number | undefined

const EMOJIS = ['😀','😂','🥹','😍','🤔','😎','😭','😡','👍','👎','👏','🙏','💪','❤️','✨','🎉','🔥','🌹','☕','🍺','🐶','🐱','🌈','🚀']

const peer = computed(() => store.contactList.find(c => c.pubkey === id.value))
const title = computed(() => peer.value
  ? (peer.value.remark || peer.value.profile?.displayName || '未命名好友')
  : '未命名好友')

function flash(msg: string) { toast.value = msg; setTimeout(() => (toast.value = ''), 3000) }

async function sendHello() { draft.value = '你好，在吗？'; await sendText() }

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error('读取失败'))
    r.readAsDataURL(blob)
  })
}

async function scrollBottom() {
  await nextTick()
  if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight
}

async function sendText() {
  const text = draft.value.trim()
  if (!text) return
  draft.value = ''
  showEmoji.value = false
  try { await store.send(id.value, { type: 'text', text }) } catch { flash('发送失败，请重试'); draft.value = text }
  scrollBottom()
}

async function sendEmoji(e: string) {
  showEmoji.value = false
  try { await store.send(id.value, { type: 'emoji', text: e }) } catch { flash('发送失败，请重试') }
  scrollBottom()
}

async function onImage(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const { dataUrl, mime } = await compressImage(file)
    await store.send(id.value, { type: 'image', media: { mime, dataUrl } })
  } catch { flash('图片发送失败') }
  scrollBottom()
}

async function toggleRecord() {
  if (recording.value) { recorder?.stop(); return }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    flash('当前环境不支持语音录制'); return
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    recChunks = []
    recorder = new MediaRecorder(stream)
    recorder.ondataavailable = ev => { if (ev.data.size > 0) recChunks.push(ev.data) }
    recorder.onstop = async () => {
      if (timer) window.clearInterval(timer)
      stream.getTracks().forEach(t => t.stop())
      recording.value = false
      const durationMs = Math.max(1000, Date.now() - recStart)
      const blob = new Blob(recChunks, { type: recorder?.mimeType || 'audio/webm' })
      if (!blob.size) return
      try {
        const dataUrl = await blobToDataUrl(blob)
        await store.send(id.value, { type: 'voice', media: { mime: blob.type || 'audio/webm', dataUrl, durationMs } })
      } catch { flash('语音发送失败') }
      scrollBottom()
    }
    recStart = Date.now()
    recordingSeconds.value = 0
    recorder.start()
    recording.value = true
    timer = window.setInterval(() => (recordingSeconds.value = Math.floor((Date.now() - recStart) / 1000)), 500)
  } catch { flash('无法使用麦克风，请检查权限') }
}

function playVoice(m: Message) {
  if (!m.media?.dataUrl) return
  const a = new Audio(m.media.dataUrl)
  a.play().catch(() => flash('播放失败'))
}

function voiceLabel(m: Message): string {
  const s = Math.max(1, Math.round((m.media?.durationMs || 1000) / 1000))
  return `${s} 秒`
}

function timeLabel(ts: number): string {
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

watch(() => store.messages.length, scrollBottom)
watch(() => store.messages.map(m => m.id).join(','), scrollBottom)

onMounted(async () => { await store.loadMessages(id.value); scrollBottom() })
onUnmounted(() => { if (timer) window.clearInterval(timer); if (recorder?.state === 'recording') recorder.stop() })
</script>

<template>
  <section class="nc-page nc-page--chat">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ title }}</span>
    </header>

    <div ref="listEl" class="nc-chat__messages">
      <div v-if="!store.messages.length" class="nc-empty nc-empty--guide">
        <div class="nc-empty__icon">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z"/></svg>
        </div>
        <div class="nc-empty__title">还没有消息</div>
        <p class="nc-empty__desc">一句你好，就是聊天的开始。<br/>你们说的话只留在这两台设备上。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" @click="sendHello">打个招呼 👋</button>
        <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="router.push('/add-friend')">去加好友</button>
      </div>
      <div v-for="m in store.messages" :key="m.id" class="nc-msg" :class="{ 'nc-msg--self': m.from === store.myPub }">
        <span class="nc-avatar nc-avatar--sm">
          {{ m.from === store.myPub ? '我' : title.slice(0, 1) }}
        </span>
        <div class="nc-msg__body">
          <div class="nc-msg__sender">{{ m.from === store.myPub ? '我' : title }} · {{ timeLabel(m.ts) }}</div>
          <!-- text -->
          <div v-if="m.type === 'text'" class="nc-bubble">{{ m.plaintext }}</div>
          <!-- emoji -->
          <div v-else-if="m.type === 'emoji'" class="nc-bubble nc-bubble--emoji">{{ m.plaintext }}</div>
          <!-- image -->
          <div v-else-if="m.type === 'image'" class="nc-bubble nc-bubble--image">
            <img v-if="m.media?.dataUrl" :src="m.media.dataUrl" alt="图片消息" />
            <span v-else>[图片]</span>
          </div>
          <!-- voice -->
          <button v-else-if="m.type === 'voice'" class="nc-bubble nc-voice" @click="playVoice(m)">
            <span class="nc-voice__play">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
            </span>
            <span>{{ voiceLabel(m) }}</span>
          </button>
          <div v-else class="nc-bubble">{{ m.plaintext || '[消息]' }}</div>
        </div>
      </div>
    </div>

    <div class="nc-compose">
      <div v-if="recording" class="nc-compose__recording">正在录音 {{ recordingSeconds }} 秒 · 再次点击发送</div>
      <div class="nc-compose__row">
        <button class="nc-icon-btn" aria-label="表情" @click="showEmoji = !showEmoji">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c.9 1.1 2.1 1.7 3.5 1.7s2.6-.6 3.5-1.7"/><path d="M9 9.5h.01M15 9.5h.01"/></svg>
        </button>
        <label class="nc-icon-btn nc-u-cursor" aria-label="图片">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 17 5-5 4 4 3-3 4 4"/></svg>
          <input type="file" accept="image/*" class="nc-u-hidden" @change="onImage" />
        </label>
        <button class="nc-icon-btn" :class="{ 'nc-u-danger': recording }" aria-label="语音" @click="toggleRecord">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>
        </button>
        <textarea v-model="draft" class="nc-compose__input" rows="1" placeholder="说点什么…"
          @keydown.enter.exact.prevent="sendText" />
        <button class="nc-btn nc-btn--primary nc-btn--sm" :disabled="!draft.trim()" @click="sendText">发送</button>
      </div>
      <div v-if="showEmoji" class="nc-emoji-panel">
        <button v-for="e in EMOJIS" :key="e" @click="sendEmoji(e)">{{ e }}</button>
      </div>
    </div>
    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
