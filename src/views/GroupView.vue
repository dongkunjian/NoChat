<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { compressImage } from '../core/image'
import type { Message, Contact } from '../core/types'

const store = useAppStore()
const route = useRoute()
const router = useRouter()
const gid = computed(() => String(route.params.id || ''))

const draft = ref('')
const showEmoji = ref(false)
const showManage = ref(false)
const showInvite = ref(false)
const toast = ref('')
const recording = ref(false)
const recordingSeconds = ref(0)
const listEl = ref<HTMLElement | null>(null)
let recorder: MediaRecorder | null = null
let recChunks: Blob[] = []
let recStart = 0
let timer: number | undefined

const EMOJIS = ['😀','😂','🥹','😍','🤔','😎','😭','😡','👍','👎','👏','🙏','💪','❤️','✨','🎉','🔥','🌹','☕','🍺','🐶','🐱','🌈','🚀']

const group = computed(() => store.groupList.find(g => g.id === gid.value))
const memberCount = computed(() => group.value?.members.length || 0)
const groupName = computed(() => group.value?.name || '群聊')
const announcement = computed(() => group.value?.announcement || '')
const editingName = ref(false)
const nameDraft = ref('')
const editingAnn = ref(false)
const annDraft = ref('')

function flash(msg: string) { toast.value = msg; setTimeout(() => (toast.value = ''), 3000) }
function nameOf(c: Contact) { return c.remark || c.profile?.displayName || '未命名好友' }
function memberName(pub: string) {
  if (pub === store.myPub) return '我'
  const c = store.contactList.find(c => c.pubkey === pub)
  return c ? nameOf(c) : '未命名好友'
}
function canKick(pub: string): boolean {
  const m = group.value?.members.find(x => x.pubkey === pub)
  return !!m && m.invitedBy === store.myPub && pub !== store.myPub
}

function startEditName() { nameDraft.value = groupName.value; editingName.value = true }
async function saveName() { await store.renameGroup(gid.value, nameDraft.value); editingName.value = false; flash('群名已更新') }
function startEditAnn() { annDraft.value = announcement.value; editingAnn.value = true }
async function saveAnn() { await store.setGroupAnnouncement(gid.value, annDraft.value); editingAnn.value = false; flash('群公告已更新') }
async function rotateKey() {
  if (!confirm('更换群钥匙？之后请群里其他人重新获取新钥匙才能继续群聊。')) return
  const ok = await store.rotateGroupKey(gid.value)
  flash(ok ? '群钥匙已更换，已通知成员' : '没能更换群钥匙')
}
async function leave() {
  if (!confirm('确定退出这个群？本机的群聊记录会清掉，身份码也找不回来。')) return
  await store.leaveGroup(gid.value)
  router.push('/messages')
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error('读取失败'))
    r.readAsDataURL(blob)
  })
}
async function scrollBottom() { await nextTick(); if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight }

async function sendText() {
  const text = draft.value.trim()
  if (!text) return
  draft.value = ''; showEmoji.value = false
  try { await store.send(gid.value, { type: 'text', text }) } catch { flash('发送失败，请重试'); draft.value = text }
  scrollBottom()
}
async function sendEmoji(e: string) {
  showEmoji.value = false
  try { await store.send(gid.value, { type: 'emoji', text: e }) } catch { flash('发送失败，请重试') }
  scrollBottom()
}
async function onImage(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const { dataUrl, mime } = await compressImage(file)
    await store.send(gid.value, { type: 'image', media: { mime, dataUrl } })
  } catch { flash('图片发送失败') }
  scrollBottom()
}
async function toggleRecord() {
  if (recording.value) { recorder?.stop(); return }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { flash('当前环境不支持语音录制'); return }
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
        await store.send(gid.value, { type: 'voice', media: { mime: blob.type || 'audio/webm', dataUrl, durationMs } })
      } catch { flash('语音发送失败') }
      scrollBottom()
    }
    recStart = Date.now(); recordingSeconds.value = 0
    recorder.start(); recording.value = true
    timer = window.setInterval(() => (recordingSeconds.value = Math.floor((Date.now() - recStart) / 1000)), 500)
  } catch { flash('无法使用麦克风，请检查权限') }
}
function playVoice(m: Message) {
  if (!m.media?.dataUrl) return
  new Audio(m.media.dataUrl).play().catch(() => flash('播放失败'))
}
function voiceLabel(m: Message) { return `${Math.max(1, Math.round((m.media?.durationMs || 1000) / 1000))} 秒` }
/** 画布 .chat-time：消息区顶部居中一条「今天 09:18」 */
const chatTimeLabel = computed(() => {
  const first = store.messages[0]
  if (!first) return ''
  const d = new Date(first.ts)
  const now = new Date()
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  const yest = new Date(now.getTime() - 86400000)
  const isYest = d.getFullYear() === yest.getFullYear() && d.getMonth() === yest.getMonth() && d.getDate() === yest.getDate()
  const pad = (n: number) => String(n).padStart(2, '0')
  const day = sameDay ? '今天' : isYest ? '昨天' : `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  return `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}`
})

async function kick(pub: string) {
  if (!confirm('确定移出这位成员？移出后他将看不到群消息。')) return
  const ok = await store.kick(gid.value, pub)
  flash(ok ? '已移出' : '没能移出这位成员')
}
async function invite(pub: string) {
  try { await store.invite(gid.value, pub); showInvite.value = false; flash('已邀请加入群聊') }
  catch { flash('邀请失败，请重试') }
}

const invitable = computed(() => store.contactList.filter(c => !group.value?.members.some(m => m.pubkey === c.pubkey)))

watch(() => store.messages.map(m => m.id).join(','), scrollBottom)
onMounted(async () => { await store.refresh(); await store.loadMessages(gid.value); scrollBottom() })
onUnmounted(() => { if (timer) window.clearInterval(timer); if (recorder?.state === 'recording') recorder.stop() })
</script>

<template>
  <section class="nc-page nc-page--chat">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <div class="nc-u-clickable-title" @click="showManage = true">
        <div class="nc-header__title">{{ groupName }} <span class="nc-header__sub">{{ memberCount }} 位成员</span></div>
      </div>
      <button class="nc-icon-btn" aria-label="群管理" @click="showManage = true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4v-.2a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H3v-4h.2a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.6V3h4v.2a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4h-.2a1.7 1.7 0 0 0-1.6 1Z"/></svg>
      </button>
    </header>

    <div ref="listEl" class="nc-chat__messages">
      <div v-if="chatTimeLabel" class="nc-chat__time">{{ chatTimeLabel }}</div>
      <div v-if="!store.messages.length" class="nc-empty nc-empty--guide">
        <div class="nc-empty__icon">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z"/></svg>
        </div>
        <div class="nc-empty__title">群里还没有人说话</div>
        <p class="nc-empty__desc">把认识的人请进来，这里才热闹得起来。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" @click="showInvite = true">邀请好友入群</button>
      </div>
      <div v-for="m in store.messages" :key="m.id" class="nc-msg" :class="{ 'nc-msg--self': m.from === store.myPub }">
        <span class="nc-avatar nc-avatar--sm">{{ memberName(m.from).slice(0,1) }}</span>
        <div class="nc-msg__body">
          <div v-if="m.from !== store.myPub" class="nc-msg__sender">{{ memberName(m.from) }}</div>
          <div v-if="m.type === 'text'" class="nc-bubble">{{ m.plaintext }}</div>
          <div v-else-if="m.type === 'emoji'" class="nc-bubble nc-bubble--emoji">{{ m.plaintext }}</div>
          <div v-else-if="m.type === 'image'" class="nc-bubble nc-bubble--image">
            <img v-if="m.media?.dataUrl" :src="m.media.dataUrl" alt="图片消息" /><span v-else>[图片]</span>
          </div>
          <button v-else-if="m.type === 'voice'" class="nc-bubble nc-voice" @click="playVoice(m)">
            <span class="nc-voice__play"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>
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
        <textarea v-model="draft" class="nc-compose__input" rows="1" placeholder="说点什么…" @keydown.enter.exact.prevent="sendText" />
        <button class="nc-btn nc-btn--primary nc-btn--sm" :disabled="!draft.trim()" @click="sendText">发送</button>
      </div>
      <div v-if="showEmoji" class="nc-emoji-panel">
        <button v-for="e in EMOJIS" :key="e" @click="sendEmoji(e)">{{ e }}</button>
      </div>
    </div>

    <!-- 群管理抽屉 -->
    <div v-if="showManage" class="nc-overlay" @click.self="showManage = false">
      <div class="nc-sheet">
        <div class="nc-sheet__title">群管理</div>
        <p class="nc-hint nc-u-hint-flush nc-u-mb-3">谁拉进来的人，谁负责。只能移出自己邀请的成员；移出后群钥匙会更换。</p>
        <div class="nc-group-settings">
          <div v-if="!editingName" class="nc-list-item nc-list-item--compact" @click="startEditName">
            <div class="nc-list-item__body"><div class="nc-list-item__title">群名</div><div class="nc-list-item__desc">{{ groupName }}</div></div>
            <span class="nc-u-clickable-text">修改</span>
          </div>
          <div v-else class="nc-group-edit">
            <input v-model="nameDraft" class="nc-input" maxlength="40" placeholder="群名" />
            <button class="nc-btn nc-btn--primary nc-btn--sm" @click="saveName">保存</button>
          </div>
          <div v-if="!editingAnn" class="nc-list-item nc-list-item--compact" @click="startEditAnn">
            <div class="nc-list-item__body"><div class="nc-list-item__title">群公告</div><div class="nc-list-item__desc">{{ announcement || '还没写公告' }}</div></div>
            <span class="nc-u-clickable-text">修改</span>
          </div>
          <div v-else class="nc-group-edit">
            <textarea v-model="annDraft" class="nc-input" rows="2" maxlength="300" placeholder="写点公告…" />
            <button class="nc-btn nc-btn--primary nc-btn--sm" @click="saveAnn">保存</button>
          </div>
        </div>
        <div class="nc-sheet__title nc-u-mt-3">群成员（{{ memberCount }}）</div>
        <ul class="nc-list nc-list--bordered">
          <li v-for="m in group?.members || []" :key="m.pubkey" class="nc-list-item nc-list-item--compact">
            <span class="nc-avatar nc-avatar--sm">{{ memberName(m.pubkey).slice(0,1) }}</span>
            <div class="nc-list-item__body"><div class="nc-list-item__title">{{ memberName(m.pubkey) }}</div></div>
            <button v-if="canKick(m.pubkey)" class="nc-btn nc-btn--danger nc-btn--sm" @click="kick(m.pubkey)">移出</button>
          </li>
        </ul>
        <div class="nc-btn-stack">
          <button class="nc-btn nc-btn--primary nc-btn--block" @click="showManage=false;showInvite=true">邀请好友</button>
          <button class="nc-btn nc-btn--ghost nc-btn--block" @click="rotateKey">更换群钥匙</button>
          <button class="nc-btn nc-btn--danger nc-btn--block" @click="leave">退出这个群</button>
          <button class="nc-btn nc-btn--ghost nc-btn--block" @click="showManage=false">关闭</button>
        </div>
      </div>
    </div>

    <!-- 邀请好友 -->
    <div v-if="showInvite" class="nc-overlay" @click.self="showInvite = false">
      <div class="nc-sheet">
        <div class="nc-sheet__title">邀请好友入群</div>
        <div v-if="!invitable.length" class="nc-empty">通讯录里没有可邀请的好友</div>
        <div class="nc-menu">
          <button v-for="c in invitable" :key="c.pubkey" @click="invite(c.pubkey)">
            <span class="nc-avatar nc-avatar--sm">{{ nameOf(c).slice(0,1) }}</span>
            {{ nameOf(c) }}
          </button>
        </div>
        <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="showInvite=false">取消</button>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
