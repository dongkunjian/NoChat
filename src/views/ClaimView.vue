<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { createClaim, approveHandoff, waitForHandoff } from '../core/handoff'
import { restoreFromPhrase } from '../core/identity'
import { getIdentity } from '../core/db'
import { listRelays } from '../core/db'
import { relay } from '../core/relay'
import QRCode from 'qrcode'

const route = useRoute()
const router = useRouter()
const store = useAppStore()

// s/x 参数存在 = 这是「老设备扫码打开」的批准页；没有 = 这是「新设备显示二维码」的发起页
const sessionId = String(route.query.s || '').trim()
const newX = String(route.query.x || '').trim()

const role = ref<'init' | 'new' | 'approve' | 'done' | 'error'>('init')
const msg = ref('')
const detail = ref('')
const qr = ref('')
const approving = ref(false)
let cancelWait: (() => void) | null = null

async function ensureRelay() {
  // 新设备没有身份，relay 尚未配置；这里单独连上（空 pub 只用于收取交接事件）
  if (!relay.hasConnection()) {
    const relays = await listRelays()
    relay.configure(store.myPub || '', relays, [])
    relay.connect()
    for (let i = 0; i < 40 && !relay.hasConnection(); i++) await new Promise(r => setTimeout(r, 200))
  }
}

onMounted(async () => {
  const s = String(route.query.s || '').trim()
  const x = String(route.query.x || '').trim()
  if (s && x) {
    // 老设备扫码打开：如果有身份，显示批准界面；否则引导先恢复身份
    const id = await getIdentity()
    if (!id) {
      role.value = 'error'
      msg.value = '这台设备还没有身份，没法把身份交出去。'
      detail.value = '请先用「我有恢复码」恢复你的身份，再回来批准。'
      return
    }
    role.value = 'approve'
    return
  }
  // 新设备：生成一次性二维码，等待老设备批准
  try {
    const claim = await createClaim()
    role.value = 'new'
    msg.value = '请用你手机上的 NoChat 扫这个码'
    qr.value = await QRCode.toDataURL(claim.url, {
      width: 300, margin: 2, color: { dark: '#2E3A8C', light: '#FFFFFF' }
    })
    await ensureRelay()
    cancelWait = waitForHandoff(claim.sessionId, claim.xSeedHex, async (phrase, fromPub) => {
      msg.value = '收到你手机的交代了，正在把身份带过来…'
      try {
        await restoreFromPhrase(phrase)
        await store.init()
        sessionStorage.setItem('nochat_face_bypass', '1')
        // 手机批准交接，本机成为副设备，记下批准方控制公钥（若有）
        await store.becomeSecondary('')
        store.startListening()
        const backup = await store.restoreBackup()
        detail.value = backup
          ? `已带回 ${backup.contacts} 位好友${backup.groups ? `、${backup.groups} 个群` : ''}；聊天记录不会带过来。`
          : '身份已带过来；原设备没有可带回的通讯录备份。'
        role.value = 'done'
        if (backup?.contacts) sessionStorage.setItem('nochat_pair_notice', `已带回 ${backup.contacts} 位好友`)
        await new Promise(r => setTimeout(r, 800))
        router.replace('/messages')
      } catch (e) {
        role.value = 'error'
        msg.value = e instanceof Error ? e.message : '没能把身份带过来，请再试一次'
        detail.value = '也可以改回去，用当初抄好的恢复词手动找回。'
      }
    }, 180000)
  } catch (e) {
    role.value = 'error'
    msg.value = e instanceof Error ? e.message : '二维码没生成出来，请再试一次'
  }
})

onUnmounted(() => { cancelWait?.() })

async function confirmApprove() {
  if (approving.value) return
  approving.value = true
  msg.value = ''
  try {
    const id = await getIdentity()
    if (!id) throw new Error('no identity')
    const phraseBytes = (await import('../core/crypto')).fromHex(id.seedHex)
    const phrase = (await import('../core/mnemonic')).bytesToPhrase(phraseBytes)
    await ensureRelay()
    const ok = await approveHandoff(sessionId, newX, phrase, id.edSeedHex, id.edPubHex)
    if (!ok) throw new Error('relay offline')
    role.value = 'done'
    msg.value = '身份已经送过去了，对方会自动进入。'
  } catch {
    role.value = 'error'
    msg.value = '没能送出去，网络没连上，稍后再试。'
    detail.value = '确认手机能上网后，让对方刷新二维码再扫一次。'
  } finally {
    approving.value = false
  }
}
</script>

<template>
  <section class="nc-page">
    <header class="nc-topbar">
      <span class="nc-header__spacer"></span>
      <span class="nc-topbar__title">换新设备继续用</span>
      <span class="nc-header__spacer"></span>
    </header>

    <div class="nc-invite">
      <div class="nc-warning-box nc-u-mb-5">
        只在你自己的两台设备之间交接。恢复码等于身份，别把二维码给别人扫。
      </div>

      <!-- 新设备：显示二维码，等手机批准 -->
      <template v-if="role === 'new'">
        <div v-if="qr" class="nc-qr"><img :src="qr" alt="身份交接二维码" /></div>
        <div v-else class="nc-invite__ok nc-pair__spin">···</div>
        <div class="nc-invite__name">{{ msg }}</div>
        <p class="nc-hint">用手机 NoChat 扫这个码，在手机上点确认，身份和通讯录就会带过来。聊天记录不会带过来。</p>
        <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-4" @click="router.replace('/recovery')">我有恢复码，手动输入</button>
      </template>

      <!-- 老设备扫码打开：确认批准 -->
      <template v-else-if="role === 'approve'">
        <div class="nc-invite__ok">?</div>
        <div class="nc-invite__name">把你的身份交给这台新设备？</div>
        <p class="nc-hint">确认后，新设备会用同一个号，通讯录也一起带过去。只确认你自己的设备。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-5" :disabled="approving" @click="confirmApprove">
          {{ approving ? '正在送过去…' : '确认交接' }}
        </button>
        <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="router.replace('/messages')">先不交接</button>
      </template>

      <template v-else-if="role === 'done'">
        <div class="nc-invite__ok">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
        </div>
        <div class="nc-invite__name">{{ msg }}</div>
        <p v-if="detail" class="nc-hint">{{ detail }}</p>
      </template>

      <template v-else-if="role === 'error'">
        <div class="nc-invite__ok nc-u-danger">×</div>
        <div class="nc-invite__name">没能交接</div>
        <p class="nc-hint nc-warn">{{ msg }}</p>
        <p v-if="detail" class="nc-hint">{{ detail }}</p>
        <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-5" @click="router.replace('/recovery')">我有恢复码，手动输入</button>
      </template>

      <div v-else class="nc-invite__ok nc-pair__spin">···</div>
    </div>
  </section>
</template>
