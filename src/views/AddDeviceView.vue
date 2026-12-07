<script setup lang="ts">
// 添加设备（唯一入口，方案 §1.2 路径 B / §2.3）
//
// 单页双角色，用 query 区分：
//   无 query              → 发起页：新设备出码 + 180s 倒计时 + 「输入身份码」兜底
//   ?s=<session>&x=<xPub> → 批准页：已登录的一端核对 6 位核验码 + 身份指纹后再授权
//
// 方向铁律：**新设备永远出码，其它端永远扫**。不再有"谁是老设备谁是新的"。
//
// 安全铁律（04 篇 §6.5 S-6.5-1..4）：
//   - 扫到 ≠ 授权。两端都必须把 6 位核验码（SAS）与身份指纹（公钥前 6 位）摆到屏幕上，
//     用户肉眼比对一致并勾选后，才允许接入。
//   - 没有 SAS 的旧版载荷一律拒绝（拒绝静默恢复）；exp 过期或超出上限一律拒收。
//   - 同一 sessionId 只成功一次，成功即 cancel 并关订阅。
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { restoreFromPhrase } from '../core/identity'
import { getIdentity } from '../core/db'
import { fromHex } from '../core/crypto'
import { bytesToPhrase } from '../core/mnemonic'
import { makeQr } from '../core/qr'
import { prepareHandoff, waitForHandoffOffer } from '../core/handoff'
import type { HandoffApproval, HandoffOffer } from '../core/handoff'

const route = useRoute()
const router = useRouter()
const store = useAppStore()

// 3 分钟：国内网络给足时间（core 侧 TTL 已同步提到 180s）
const TTL_MS = 180000

type Role = 'init' | 'new' | 'approve' | 'verify' | 'done' | 'error'
const role = ref<Role>('init')
const msg = ref('')
const detail = ref('')
const qr = ref('')
const busy = ref(false)
const remaining = ref(0)
const expired = ref(false)

// 6 位核验码（SAS）、身份指纹（公钥前 6 hex）、用户勾选
const sas = ref('')
const fingerprint = ref('')
const agreeMatch = ref(false)
// 新设备收到的、已通过 core 全套校验的载荷。等用户勾选后再落库（不自动接受）。
const pendingOffer = ref<HandoffOffer | null>(null)
// 老设备的待批准句柄（prepareHandoff 的副产品，approve 是闭包）
const approval = ref<HandoffApproval | null>(null)
// 「正在给哪台设备授权」的发起时间（S-6.5-3 不能一键无感批准）
const openedAt = ref('')

let cancelWait: (() => void) | null = null
let tick: ReturnType<typeof setInterval> | null = null
let deadline = 0

const countdown = computed(() => {
  const s = Math.max(0, Math.ceil(remaining.value / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
})

// 三三分组：6 位拆成 3 + 3，方便两端逐位读（04 篇 §6.5）
const sasParts = computed<[string, string]>(() => [sas.value.slice(0, 3), sas.value.slice(3, 6)])

// 批准页：老设备（已登录的一端）扫进来
const sessionId = computed(() => String(route.query.s || '').trim())
const newX = computed(() => String(route.query.x || '').trim())
const isApprove = computed(() => !!sessionId.value && !!newX.value)

// 双确认：核验码 + 指纹都摆出来了、没过期、用户勾了"一致"
const canMatch = computed(() => !!sas.value && !!fingerprint.value && !expired.value && agreeMatch.value && !busy.value)
const canApprove = computed(() => !!approval.value && canMatch.value)

function stopTick() {
  if (tick) { clearInterval(tick); tick = null }
}

function startCountdown(until: number) {
  deadline = until
  remaining.value = Math.max(0, deadline - Date.now())
  stopTick()
  tick = setInterval(() => {
    remaining.value = Math.max(0, deadline - Date.now())
    if (remaining.value > 0) return
    stopTick()
    expired.value = true
    if (role.value === 'new') { cancelWait?.(); cancelWait = null }
    if (role.value === 'verify') { cancelWait?.(); cancelWait = null; pendingOffer.value = null }
  }, 250)
}

function hhmmss(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

function resetVerify() {
  sas.value = ''
  fingerprint.value = ''
  agreeMatch.value = false
  pendingOffer.value = null
}

// 二维码失效后点「换一张」：重新出码
async function restart() {
  expired.value = false
  qr.value = ''
  role.value = 'new'
  await beginClaim()
}

// ── 新设备：出码，并把收到的载荷先摆给用户看（不自动接受） ─────────────
async function beginClaim() {
  try {
    resetVerify()
    approval.value = null
    const claim = await store.addDeviceClaim()
    qr.value = await makeQr(claim.url, { width: 300, margin: 2 })
    expired.value = false
    role.value = 'new'
    startCountdown(Date.now() + TTL_MS)
    cancelWait?.()
    cancelWait = waitForHandoffOffer(
      claim.sessionId,
      claim.xSeedHex,
      // check 只负责"接不接受"，永远返回 false：真正的接受在用户勾选后的 confirmMatch 里。
      onOffer,
      () => { /* 不会走到：onOffer 永不返回 true */ },
      TTL_MS
    )
  } catch (e) {
    role.value = 'error'
    msg.value = e instanceof Error ? e.message : '二维码没生成出来，请再试一次'
    detail.value = '网络不稳时可以点下面的「输入身份码」手动添加。'
  }
}

/** core 已验签/解密过的载荷；这里再守一遍 SAS、指纹、exp 三道门（04 §6.5）。 */
function onOffer(offer: HandoffOffer): boolean {
  if (role.value === 'done') return false
  // 旧版载荷（v1/v2）没有 SAS 可对，攻击者最容易伪造 → 一律拒绝，绝不静默恢复。
  if (offer.legacy || offer.verified !== true) {
    msg.value = '收到一份没有核验码的旧版载荷，已拒绝。请让对方更新到最新版后重新扫码。'
    detail.value = '没有核验码就没法确认对面是本人的设备，这类载荷不能用来恢复身份。'
    return false
  }
  if (!/^\d{6}$/.test(offer.sas) || !/^[0-9a-f]{6}$/.test(offer.fingerprint)) {
    msg.value = '这份载荷的核验码或身份指纹格式不对，已拒绝。'
    detail.value = '请让对方重新生成二维码再扫一次。'
    return false
  }
  const now = Date.now()
  // S-6.5-4：过期拒收；超长 exp 也拒收（防事后补投）
  if (!offer.exp || now > offer.exp || offer.exp > now + TTL_MS) {
    msg.value = '这串核验码已经过期，已拒绝。'
    detail.value = '请让对方重新生成二维码再扫一次。'
    return false
  }
  // 同一个载荷可能被中继重复投递：别把用户已经勾好的状态冲掉
  const prev = pendingOffer.value
  if (prev && prev.sas === offer.sas && prev.fingerprint === offer.fingerprint) return false
  if (expired.value) return false
  pendingOffer.value = offer
  sas.value = offer.sas
  fingerprint.value = offer.fingerprint.toLowerCase()
  agreeMatch.value = false
  msg.value = ''
  detail.value = ''
  role.value = 'verify'
  startCountdown(offer.exp)
  return false
}

/** 新设备：用户确认两边的核验码/指纹一致后，才真正落库。 */
async function confirmMatch() {
  const offer = pendingOffer.value
  if (!offer || !canMatch.value) return
  if (Date.now() > offer.exp) { expired.value = true; stopTick(); return }
  cancelWait?.(); cancelWait = null
  stopTick()
  busy.value = true
  role.value = 'done'
  msg.value = '好了，正在同步…'
  try {
    await restoreFromPhrase(offer.phrase)
    await store.init()
    sessionStorage.setItem('nochat_face_bypass', '1')
    store.startListening()
    const backup = await store.restoreBackup()
    const n = backup?.contacts ?? (Array.isArray(offer.meta?.deviceList) ? offer.meta.deviceList.length : 0)
    detail.value = n ? `通讯录已同步（${n} 位好友）` : '通讯录会在你打开下一台设备时自动补齐。'
    sessionStorage.setItem('nochat_pair_notice', detail.value)
    await new Promise(r => setTimeout(r, 800))
    router.replace('/messages')
  } catch (e) {
    role.value = 'error'
    msg.value = e instanceof Error ? e.message : '没能把号带过来，请再试一次'
    detail.value = '也可以改用手输身份码：点下面的「输入身份码」。'
  } finally {
    busy.value = false
  }
}

/** 新设备：用户看到对不上 → 明确拒绝，不留任何东西。 */
function rejectMatch() {
  cancelWait?.(); cancelWait = null
  stopTick()
  resetVerify()
  role.value = 'error'
  msg.value = '已拒绝这次接入。'
  detail.value = '如果确认对面是本人的设备，重新扫一次就好。对不上，就别继续——可能是有人在冒充。'
}

// ── 老设备：先算核验码/指纹摆出来，用户确认后才批准 ───────────────────
async function beginApprove() {
  role.value = 'approve'
  busy.value = true
  msg.value = ''
  detail.value = ''
  resetVerify()
  approval.value = null
  try {
    const prep = await prepareHandoff(sessionId.value, newX.value)
    if (!prep) {
      role.value = 'error'
      msg.value = '没能算出这串核验码。'
      detail.value = '本机还没设过身份，或者新设备的码已经不全。请让新设备刷新二维码再扫一次。'
      return
    }
    approval.value = prep
    sas.value = prep.sas
    fingerprint.value = prep.fingerprint
    agreeMatch.value = false
    expired.value = false
    openedAt.value = hhmmss()
    startCountdown(prep.exp)
  } catch {
    role.value = 'error'
    msg.value = '没能算出这串核验码。'
    detail.value = '确认本机能上网后，让新设备刷新二维码再扫一次。'
  } finally {
    busy.value = false
  }
}

// 批准页：「添加」
async function confirmApprove() {
  const prep = approval.value
  if (!prep || !canApprove.value) return
  busy.value = true
  msg.value = ''
  try {
    const id = await getIdentity()
    if (!id) throw new Error('no identity')
    const phrase = bytesToPhrase(fromHex(id.seedHex))
    const ok = await prep.approve(phrase)
    if (!ok) throw new Error('relay offline')
    stopTick()
    role.value = 'done'
    msg.value = '已添加，新设备正在进来…'
    // 3 秒自动关闭（方案 §1.2 B3）
    setTimeout(() => router.replace('/messages'), 3000)
  } catch {
    role.value = 'error'
    msg.value = '没能送出去，网络没连上，稍后再试。'
    detail.value = '确认这台设备能上网后，让新设备刷新二维码再扫一次。'
  } finally {
    busy.value = false
  }
}

function goRecovery() { router.push('/recovery') }
function back() {
  if (window.history.length > 1) router.back()
  else router.replace(store.myPub ? '/devices' : '/')
}

onMounted(async () => {
  if (isApprove.value) {
    const id = await getIdentity()
    if (!id) {
      role.value = 'error'
      msg.value = '这台设备还没设置过 NoChat，没法把号给出去。'
      detail.value = '请先用「输入身份码」把号找回来，再扫这个码。'
      return
    }
    await beginApprove()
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
  resetVerify()
  approval.value = null
  if (yes) {
    const id = await getIdentity()
    if (!id) {
      role.value = 'error'
      msg.value = '这台设备还没设置过 NoChat，没法把号给出去。'
      detail.value = '请先用「输入身份码」把号找回来，再扫这个码。'
      return
    }
    await beginApprove()
  } else {
    role.value = 'new'
    await beginClaim()
  }
})

onUnmounted(() => { cancelWait?.(); stopTick() })
</script>

<template>
  <section class="nc-page nc-page--form">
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
          <p class="nc-hint nc-u-hint-flush nc-u-mb-4">手机上没有扫码的，可以点下面「输入身份码」。</p>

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
            输入身份码
          </button>
          <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="back">返回</button>
        </div>

        <p class="nc-dev-foot">
          这个码 3 分钟内有效，只用于这一次。<br />
          只有你自己的设备才扫这个码。谁拿到它，谁就能用你的号。
        </p>
      </template>

      <!-- ========== 新设备：收到载荷后，双确认（核验码 + 指纹） ========== -->
      <template v-else-if="role === 'verify'">
        <div class="nc-card">
          <h2 class="nc-dev-lead">核对这 6 位核验码</h2>
          <p class="nc-hint nc-u-hint-flush nc-u-mb-4">
            你刚才那台设备的屏幕上也会显示同一串数字，还有同一枚身份指纹。两边一模一样，才算接上。
          </p>

          <div class="nc-sas" :class="{ 'nc-sas--dead': expired }">
            <span class="nc-sas__part">{{ sasParts[0] }}</span>
            <span class="nc-sas__gap">·</span>
            <span class="nc-sas__part">{{ sasParts[1] }}</span>
          </div>

          <p v-if="expired" class="nc-hint nc-warn">这串核验码已经过期，请让那台设备重新生成二维码。</p>

          <div class="nc-cells">
            <div class="nc-cell">
              <span class="nc-cell__label">身份指纹 · 公钥前 6 位</span>
              <span class="nc-cell__value">{{ fingerprint || '—' }}</span>
            </div>
            <div class="nc-cell">
              <span class="nc-cell__label">还有效</span>
              <span class="nc-cell__value" :class="{ 'nc-warn': expired }">{{ countdown }}</span>
            </div>
          </div>

          <label class="nc-check nc-check--strong">
            <input type="checkbox" v-model="agreeMatch" :disabled="expired" />
            两边的 6 位核验码和身份指纹都一样
          </label>

          <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" :disabled="!canMatch" @click="confirmMatch">
            {{ expired ? '已过期，重新扫码' : '一致，接入这台设备' }}
          </button>
          <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="rejectMatch">不一致，取消</button>

          <p class="nc-dev-foot">
            对不上就别点。接上以后，这个号上的通讯录会同步过来，聊天记录不会。
          </p>
        </div>
      </template>

      <!-- ========== 批准页：已登录的一端核对后授权 ========== -->
      <template v-else-if="role === 'approve'">
        <div class="nc-card">
          <h2 class="nc-dev-lead">把 NoChat 添加到这台新设备？</h2>
          <p class="nc-hint nc-u-hint-flush nc-u-mb-4">
            先核对：新设备屏幕上必须是同一串 6 位核验码、同一枚身份指纹。扫到不等于授权。
          </p>

          <div class="nc-sas" :class="{ 'nc-sas--dead': expired }">
            <span class="nc-sas__part">{{ sasParts[0] }}</span>
            <span class="nc-sas__gap">·</span>
            <span class="nc-sas__part">{{ sasParts[1] }}</span>
          </div>

          <p v-if="expired" class="nc-hint nc-warn">这串核验码已经过期，请让新设备刷新二维码再扫一次。</p>

          <div class="nc-cells">
            <div class="nc-cell">
              <span class="nc-cell__label">正在给哪台设备授权</span>
              <span class="nc-cell__value">新设备（扫这个码进来的）</span>
            </div>
            <div class="nc-cell">
              <span class="nc-cell__label">这个码生成时间</span>
              <span class="nc-cell__value">{{ openedAt || '—' }}</span>
            </div>
            <div class="nc-cell">
              <span class="nc-cell__label">身份指纹 · 公钥前 6 位</span>
              <span class="nc-cell__value">{{ fingerprint || '—' }}</span>
            </div>
            <div class="nc-cell">
              <span class="nc-cell__label">还有效</span>
              <span class="nc-cell__value" :class="{ 'nc-warn': expired }">{{ countdown }}</span>
            </div>
          </div>

          <ul class="nc-dev-points">
            <li>添加后，两边都能收发同一个号的消息</li>
            <li>通讯录会自动同步过去</li>
            <li>聊天记录不会同步</li>
          </ul>

          <label class="nc-check nc-check--strong">
            <input type="checkbox" v-model="agreeMatch" :disabled="expired" />
            两边的 6 位核验码和身份指纹都一样
          </label>

          <p class="nc-dev-aside">只有你自己的设备才这么做。</p>

          <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" :disabled="!canApprove" @click="confirmApprove">
            {{ expired ? '已过期，重新扫码' : busy ? '正在添加…' : '一致，添加' }}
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
          <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="goRecovery">输入身份码</button>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
/* 6 位核验码：等宽数字、大号、品牌色底（口径同 PairView 的 pr__sas） */
.nc-sas {
  display: flex; align-items: center; justify-content: center; gap: 10px;
  margin: 18px auto 12px; padding: 16px 12px; max-width: 360px;
  background: var(--primary-soft); border: 1px solid var(--brand-line);
  border-radius: 14px;
}
.nc-sas--dead { opacity: .5; }
.nc-sas__part {
  font-size: 34px; font-weight: 800; letter-spacing: .16em;
  color: var(--primary-deep); font-variant-numeric: tabular-nums;
}
.nc-sas__gap { font-size: 26px; font-weight: 700; color: var(--brand-line); }

/* 指纹 / 有效期两行 */
.nc-cells { margin: 0 auto 4px; max-width: 360px; }
.nc-cell {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  min-height: 44px; padding: 0 14px; border-bottom: 1px solid var(--row-line);
  font-size: 14px;
}
.nc-cell:last-child { border-bottom: 0; }
.nc-cell__label { color: var(--text-secondary); flex: none; }
.nc-cell__value {
  color: var(--text); font-variant-numeric: tabular-nums;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
</style>