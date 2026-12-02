<script setup lang="ts">
// 添加设备（唯一入口，方案 §1.2 路径 B / §2.3）
//
// 单页双角色，用 query 区分：
//   无 query              → 发起页：新设备出码 + 180s 倒计时 + 「输入恢复码」兜底
//   ?s=<session>&x=<xPub> → 批准页：已登录的一端确认「把 NoChat 添加到这台新设备？」
//
// 方向铁律：**新设备永远出码，其它端永远扫**。不再有"谁是老设备谁是新的"。
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { restoreFromPhrase } from '../core/identity'
import { getIdentity } from '../core/db'
import { fromHex } from '../core/crypto'
import { bytesToPhrase } from '../core/mnemonic'
import { makeQr } from '../core/qr'

const route = useRoute()
const router = useRouter()
const store = useAppStore()

// 3 分钟：国内网络给足时间（core 侧 TTL 已同步提到 180s）
const TTL_MS = 180000

type Role = 'init' | 'new' | 'approve' | 'done' | 'error'
const role = ref<Role>('init')
const msg = ref('')
const detail = ref('')
const qr = ref('')
const approving = ref(false)
const remaining = ref(0)
const expired = ref(false)
let cancelWait: (() => void) | null = null
let tick: ReturnType<typeof setInterval> | null = null
let deadline = 0

const countdown = computed(() => {
  const s = Math.max(0, Math.ceil(remaining.value / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
})

// 批准页：老设备（已登录的一端）扫进来
const sessionId = computed(() => String(route.query.s || '').trim())
const newX = computed(() => String(route.query.x || '').trim())
const isApprove = computed(() => !!sessionId.value && !!newX.value)

function stopTick() {
  if (tick) { clearInterval(tick); tick = null }
}

function startCountdown() {
  deadline = Date.now() + TTL_MS
  remaining.value = TTL_MS
  stopTick()
  tick = setInterval(() => {
    remaining.value = Math.max(0, deadline - Date.now())
    if (remaining.value <= 0) {
      stopTick()
      expired.value = true
      cancelWait?.()
      cancelWait = null
    }
  }, 250)
}

// 二维码失效后点「换一张」：重新出码
async function restart() {
  expired.value = false
  qr.value = ''
  role.value = 'new'
  await beginClaim()
}

async function beginClaim() {
  try {
    const claim = await store.addDeviceClaim()
    qr.value = await makeQr(claim.url, { width: 300, margin: 2 })
    startCountdown()
    cancelWait?.()
    cancelWait = store.waitAddDevice(claim, async (phrase, _fromPub, meta) => {
      role.value = 'done'
      msg.value = '好了，正在同步…'
      stopTick()
      try {
        await restoreFromPhrase(phrase)
        await store.init()
        sessionStorage.setItem('nochat_face_bypass', '1')
        store.startListening()
        const backup = await store.restoreBackup()
        const n = backup?.contacts ?? meta?.deviceList?.length ?? 0
        detail.value = n ? `通讯录已同步（${n} 位好友）` : '通讯录会在你打开下一台设备时自动补齐。'
        sessionStorage.setItem('nochat_pair_notice', detail.value)
        await new Promise(r => setTimeout(r, 800))
        router.replace('/messages')
      } catch (e) {
        role.value = 'error'
        msg.value = e instanceof Error ? e.message : '没能把号带过来，请再试一次'
        detail.value = '也可以改用手输恢复码：点下面的「输入恢复码」。'
      }
    })
  } catch (e) {
    role.value = 'error'
    msg.value = e instanceof Error ? e.message : '二维码没生成出来，请再试一次'
    detail.value = '网络不稳时可以点下面的「输入恢复码」手动添加。'
  }
}

onMounted(async () => {
  if (isApprove.value) {
    const id = await getIdentity()
    if (!id) {
      role.value = 'error'
      msg.value = '这台设备还没设置过 NoChat，没法把号给出去。'
      detail.value = '请先用「输入恢复码」把号找回来，再扫这个码。'
      return
    }
    role.value = 'approve'
    return
  }
  role.value = 'new'
  await beginClaim()
})

// 同组件复用：SPA 内 query 变化不重跑 onMounted，这里显式响应（真实扫码是全新加载，走不到这，但保险）
watch(isApprove, async (yes) => {
  cancelWait?.(); cancelWait = null
  stopTick()
  expired.value = false
  if (yes) {
    const id = await getIdentity()
    if (!id) {
      role.value = 'error'
      msg.value = '这台设备还没设置过 NoChat，没法把号给出去。'
      detail.value = '请先用「输入恢复码」把号找回来，再扫这个码。'
      return
    }
    role.value = 'approve'
  } else {
    role.value = 'new'
    await beginClaim()
  }
})

onUnmounted(() => { cancelWait?.(); stopTick() })

// 批准页：「添加」
async function confirmApprove() {
  if (approving.value) return
  approving.value = true
  msg.value = ''
  try {
    const id = await getIdentity()
    if (!id) throw new Error('no identity')
    const phrase = bytesToPhrase(fromHex(id.seedHex))
    const ok = await store.approveAddDevice(sessionId.value, newX.value, phrase)
    if (!ok) throw new Error('relay offline')
    role.value = 'done'
    msg.value = '已添加，新设备正在进来…'
    // 3 秒自动关闭（方案 §1.2 B3）
    setTimeout(() => router.replace('/messages'), 3000)
  } catch {
    role.value = 'error'
    msg.value = '没能送出去，网络没连上，稍后再试。'
    detail.value = '确认这台设备能上网后，让新设备刷新二维码再扫一次。'
  } finally {
    approving.value = false
  }
}

function goRecovery() { router.push('/recovery') }
function back() {
  if (window.history.length > 1) router.back()
  else router.replace(store.myPub ? '/devices' : '/')
}
</script>

<template>
  <section class="nc-page nc-page--list">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="back">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">添加设备</span>
    </header>

    <div class="nc-page__body nc-page__scroll nc-u-p-4">
      <!-- ========== 发起页：新设备出码 ========== -->
      <template v-if="role === 'new' || role === 'init'">
        <div class="nc-card nc-u-center">
          <h2 class="nc-dev-lead">用你已经在用的 NoChat，扫这个码</h2>
          <p class="nc-hint nc-u-hint-flush nc-u-mb-4">手机上没有扫码的，可以点下面「输入恢复码」。</p>

          <div class="nc-qr nc-u-mt-2">
            <img v-if="qr && !expired" :src="qr" alt="添加设备的二维码" />
            <div v-else-if="expired" class="nc-dev-expired">
              <div class="nc-dev-expired__title">这个码过期了</div>
              <p class="nc-dev-expired__desc">换一张继续，不影响你已经做的事。</p>
            </div>
            <div v-else class="nc-dev-expired"><div class="nc-dev-expired__title nc-pair__spin">···</div></div>
          </div>

          <p v-if="!expired && qr" class="nc-dev-count">还有 <strong>{{ countdown }}</strong> 过期</p>

          <button v-if="expired" class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" @click="restart">
            换一张二维码
          </button>
          <button v-else class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-4" @click="goRecovery">
            输入恢复码
          </button>
          <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="back">返回</button>
        </div>

        <p class="nc-dev-foot">
          这个码 3 分钟内有效，只用于这一次。<br />
          只有你自己的设备才扫这个码。谁拿到它，谁就能用你的号。
        </p>
      </template>

      <!-- ========== 批准页：已登录的一端确认 ========== -->
      <template v-else-if="role === 'approve'">
        <div class="nc-card">
          <h2 class="nc-dev-lead">把 NoChat 添加到这台新设备？</h2>
          <ul class="nc-dev-points">
            <li>添加后，两边都能收发同一个号的消息</li>
            <li>通讯录会自动同步过去</li>
            <li>聊天记录不会同步</li>
          </ul>
          <p class="nc-dev-aside">只有你自己的设备才这么做。</p>
          <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-5" :disabled="approving" @click="confirmApprove">
            {{ approving ? '正在添加…' : '添加' }}
          </button>
          <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="router.replace('/messages')">
            不是我的设备
          </button>
        </div>
      </template>

      <!-- ========== 完成 / 出错 ========== -->
      <template v-else-if="role === 'done'">
        <div class="nc-invite">
          <div class="nc-invite__ok">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
          </div>
          <div class="nc-invite__name">{{ msg }}</div>
          <p v-if="detail" class="nc-hint">{{ detail }}</p>
        </div>
      </template>

      <template v-else-if="role === 'error'">
        <div class="nc-invite">
          <div class="nc-invite__ok nc-u-danger">×</div>
          <div class="nc-invite__name">没能添加</div>
          <p class="nc-hint nc-warn">{{ msg }}</p>
          <p v-if="detail" class="nc-hint">{{ detail }}</p>
          <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-5" @click="restart">再来一次</button>
          <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="goRecovery">输入恢复码</button>
        </div>
      </template>
    </div>
  </section>
</template>
