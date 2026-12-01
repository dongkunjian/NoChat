<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { inviteUrl } from '../core/config'
import QRCode from 'qrcode'

const store = useAppStore()
const router = useRouter()
const myName = ref('')
const myCardJson = ref('')
const qrDataUrl = ref('')
const inviteLink = ref('')
const peerInput = ref('')
const greeting = ref('')
const ncInput = ref('')
const ncGreeting = ref('')
const ncBusy = ref(false)
const ncResult = ref('')
const toast = ref('')
const result = ref('')
const busy = ref(false)
let nameTimer: number | undefined

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}

function copy(text: string, okMsg: string) {
  navigator.clipboard.writeText(text).then(() => flash(okMsg)).catch(() => flash('复制没成功，请手动复制'))
}

async function loadCard() {
  try {
    const card = JSON.stringify(await store.myCard(myName.value.trim() || '我'))
    myCardJson.value = card
    inviteLink.value = inviteUrl(card)
    qrDataUrl.value = await QRCode.toDataURL(inviteLink.value, {
      width: 320, margin: 2, color: { dark: '#2E3A8C', light: '#FFFFFF' }
    })
  } catch { flash('这张码没做好，请重试') }
}

function onNameInput() {
  if (nameTimer) clearTimeout(nameTimer)
  nameTimer = window.setTimeout(() => { void loadCard() }, 300)
}

// 完整链接里取 c= 里的名片码；不是链接就按裸名片码处理
function extractCardJson(input: string): string {
  const text = input.trim()
  if (/^(https?:\/\/|#)/i.test(text) || text.includes('?c=')) {
    const q = text.indexOf('?')
    if (q < 0) throw new Error('no-card')
    const code = new URLSearchParams(text.slice(q + 1).split('#')[0]).get('c')
    if (!code) throw new Error('no-card')
    return code
  }
  return text
}

// 先做基本结构校验，签名验真交给 store.sendFriendRequest
function checkCardShape(json: string) {
  const card = JSON.parse(json) as { p?: { pubkey?: string; xpub?: string } }
  if (!card?.p?.pubkey || !card.p.xpub) throw new Error('bad-card')
}

async function send() {
  if (!peerInput.value.trim()) { flash('请先粘贴对方的邀请链接或名片码'); return }
  result.value = ''
  ncResult.value = ''
  let code: string
  try {
    code = extractCardJson(peerInput.value)
    checkCardShape(code)
  } catch {
    flash('这张邀请链接或名片码看不懂，请核对后再试')
    return
  }
  busy.value = true
  try {
    const peer = await store.sendFriendRequest(code, greeting.value.trim())
    result.value = peer.displayName
      ? `请求已发出，等 ${peer.displayName} 通过`
      : '请求已发出，等对方通过'
    flash('请求已发出，等对方通过')
  } catch {
    flash('请求没发出去，请稍后再试')
  } finally { busy.value = false }
}

async function sendByNC() {
  if (!ncInput.value.trim()) { flash('请输入对方的 NC号'); return }
  result.value = ''
  ncResult.value = ''
  ncBusy.value = true
  try {
    await store.addByNCNumber(ncInput.value.trim(), ncGreeting.value.trim())
    ncResult.value = '请求已发出，等对方通过'
    flash('请求已发出，等对方通过')
  } catch (e) {
    ncResult.value = ''
    const msg = e instanceof Error ? e.message : ''
    flash(msg.includes('没找到') ? '没找到这个 NC号' : '网络没连上，稍后再试')
  } finally { ncBusy.value = false }
}

onMounted(loadCard)
</script>

<template>
  <section class="nc-page nc-page--list nc-page--add-friend">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">加好友</span>
    </header>

    <div class="nc-page__body nc-page__scroll nc-u-p-4">
      <h2 class="nc-add__section-title">我的邀请码</h2>
      <div class="nc-card nc-u-center">
        <p class="nc-hint nc-u-hint-flush nc-u-mb-3">把这个码给别人，谁扫都能请求加你；你可以通过，也可以不通过。<strong>请让对方用浏览器扫码</strong>——用微信等聊天工具或系统相机扫可能打不开、会被拦。</p>
        <input v-model="myName" class="nc-input" placeholder="显示给对方的昵称（可留空）"
          @input="onNameInput" @change="loadCard" @keyup.enter="loadCard" />
        <div class="nc-qr nc-u-mt-4">
          <img v-if="qrDataUrl" :src="qrDataUrl" alt="我的邀请二维码" />
        </div>
        <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-4"
          :disabled="!inviteLink" @click="copy(inviteLink, '邀请链接已复制')">复制我的邀请链接</button>
      </div>

      <h2 class="nc-add__section-title nc-u-mt-5">加别人</h2>
      <div class="nc-card">
        <p class="nc-hint nc-u-hint-flush nc-u-mb-3">粘贴对方发来的邀请链接或名片码，发一条好友请求给他。</p>
        <div class="nc-field">
          <label class="nc-label">对方的邀请链接或名片码</label>
          <textarea v-model="peerInput" class="nc-textarea" placeholder="粘贴链接（#/invite?c=…）或名片码"></textarea>
        </div>
        <div class="nc-field">
          <label class="nc-label">我是谁（可选，对方会看到）</label>
          <input v-model="greeting" class="nc-input" placeholder="例如：我是小张" maxlength="60" />
        </div>
        <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="busy" @click="send">
          {{ busy ? '正在发送…' : '发送请求' }}
        </button>
        <p v-if="result" class="nc-hint nc-u-success">{{ result }}</p>
        <p class="nc-hint nc-add__safe">恢复码任何时候都不要告诉别人。</p>
      </div>

      <h2 class="nc-add__section-title nc-u-mt-5">用 NC号加人</h2>
      <div class="nc-card">
        <p class="nc-hint nc-u-hint-flush nc-u-mb-3">知道对方的 NC号，也可以直接发请求；通不通过还是他说了算。</p>
        <div class="nc-field">
          <label class="nc-label">对方的 NC号</label>
          <input v-model="ncInput" class="nc-input" placeholder="例如：XIAOWANG7K3M" maxlength="32"
            @keyup.enter="sendByNC" />
        </div>
        <div class="nc-field">
          <label class="nc-label">我是谁（可选，对方会看到）</label>
          <input v-model="ncGreeting" class="nc-input" placeholder="例如：我是小张" maxlength="60" />
        </div>
        <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="ncBusy" @click="sendByNC">
          {{ ncBusy ? '正在查找…' : '发送好友请求' }}
        </button>
        <p v-if="ncResult" class="nc-hint nc-u-success">{{ ncResult }}</p>
        <p class="nc-hint nc-add__safe">找不到这个号，或网络没连上，都会提示你。</p>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
