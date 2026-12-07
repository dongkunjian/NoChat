<script setup lang="ts">
// 扫码配对 · 画布 #identity-scan（取景框口径）+ 04 篇 §6.5（S-6.5-1..4）
//
// 方向铁律：**新设备永远出码，其它端永远扫**。本页是"已经登录的一端"扫新设备屏幕上的码。
// 扫到码不等于授权：先在本机算出 6 位核验码（SAS）与身份指纹，用户与另一台设备屏幕上
// 的同一串比对一致，才真正把身份交出去 —— 这是 §6.5 防中间人的唯一落点
// （新设备此刻还没有身份，无法验签，认证只能靠 SAS）。
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { prepareHandoff } from '../core/handoff'
import type { HandoffApproval } from '../core/handoff'
import { getIdentity } from '../core/db'
import { fromHex } from '../core/crypto'
import { bytesToPhrase } from '../core/mnemonic'
import { useI18n } from '../i18n/composables/useI18n'

const router = useRouter()
const store = useAppStore()
const { t, locale } = useI18n()

type Stage = 'scan' | 'confirm' | 'done' | 'error'
type CamState = 'idle' | 'starting' | 'scanning' | 'denied' | 'unsupported' | 'failed'

const stage = ref<Stage>('scan')
const cam = ref<CamState>('idle')
const camMsg = ref('')
const manual = ref('')
const manualOpen = ref(false)
const msg = ref('')
const detail = ref('')

const sessionId = ref('')
const newX = ref('')
const sas = ref('')
const fingerprint = ref('')
const remaining = ref(0)
const expired = ref(false)
const busy = ref(false)
const agreeSas = ref(false)

let approval: HandoffApproval | null = null
let deadline = 0
let tick: ReturnType<typeof setInterval> | null = null
let stream: MediaStream | null = null
let raf = 0
const video = ref<HTMLVideoElement | null>(null)

const countdown = computed(() => {
  const s = Math.max(0, Math.ceil(remaining.value / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
})
/** 核验码拆成 3+3，方便人眼逐段比对 */
const sasParts = computed(() => {
  const v = sas.value
  return v.length === 6 ? [v.slice(0, 3), v.slice(3)] : ['—', '—']
})
const canApprove = computed(() => agreeSas.value && !expired.value && !busy.value && !!approval)

function stopCam() {
  if (raf) { cancelAnimationFrame(raf); raf = 0 }
  stream?.getTracks().forEach(t => t.stop())
  stream = null
}

function stopTick() {
  if (tick) { clearInterval(tick); tick = null }
}

/** 从扫到的文本里取出 s / x（兼容 #/add-device?s=..&x=.. 与 ?s=..&x=.. 两种写法） */
function parseClaim(raw: string): { s: string; x: string } | null {
  const text = String(raw || '').trim()
  if (!text) return null
  const qs = text.includes('?') ? text.slice(text.indexOf('?') + 1).split('#')[0] : text
  const params = new URLSearchParams(qs)
  const s = (params.get('s') || '').trim()
  const x = (params.get('x') || '').trim()
  if (!/^[0-9a-f]{32}$/i.test(s) || !/^[A-Za-z0-9_-]{20,}$/.test(x)) return null
  return { s, x }
}

/** 拿到 s/x 后：算 SAS + 指纹，进入"比对"阶段。此时还没有发布任何东西。 */
async function beginConfirm(s: string, x: string) {
  stopCam()
  sessionId.value = s
  newX.value = x
  sas.value = ''
  fingerprint.value = ''
  agreeSas.value = false
  expired.value = false
  stage.value = 'confirm'
  busy.value = true
  try {
    const id = await getIdentity()
    if (!id) {
      stage.value = 'error'
      msg.value = t('handoff.noIdentity')
      // 字典无对应逐字词条：保留原文，不套用 grant.noIdentityDetail（字面是「再回来授权」）
      detail.value = '先在「我」里创建或找回身份，再回来扫这个码。'
      return
    }
    approval = await prepareHandoff(s, x)
    if (!approval) {
      stage.value = 'error'
      msg.value = t('handoff.sasFail')
      detail.value = t('handoff.sasFailDetail')
      return
    }
    sas.value = approval.sas
    fingerprint.value = approval.fingerprint
    deadline = approval.exp
    remaining.value = Math.max(0, deadline - Date.now())
    stopTick()
    tick = setInterval(() => {
      remaining.value = Math.max(0, deadline - Date.now())
      if (remaining.value <= 0) {
        stopTick()
        expired.value = true
        approval = null
      }
    }, 250)
  } catch {
    stage.value = 'error'
    msg.value = t('handoff.sasFail')
    detail.value = t('handoff.sasFailDetail')
  } finally {
    busy.value = false
  }
}

/** 有 BarcodeDetector 就真扫；没有就只给取景框 + 手动输入（不假成功） */
async function startCam() {
  cam.value = 'starting'
  camMsg.value = ''
  const hasDetector = typeof (window as any).BarcodeDetector !== 'undefined'
  if (!navigator.mediaDevices?.getUserMedia) {
    cam.value = 'unsupported'
    camMsg.value = t('pair.cam.noCamera')
    return
  }
  if (!hasDetector) {
    cam.value = 'unsupported'
    camMsg.value = t('pair.cam.noDetector')
    return
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
    cam.value = 'scanning'
    if (video.value) {
      video.value.srcObject = stream
      await video.value.play().catch(() => { /* 自动播放被拦就等用户点 */ })
    }
    loop()
  } catch (e) {
    const name = e instanceof Error ? e.name : ''
    cam.value = name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'failed'
    camMsg.value = cam.value === 'denied' ? t('pair.cam.denied') : t('pair.cam.failed')
  }
}

function loop() {
  const detector = new (window as any).BarcodeDetector({ formats: ['qr_code'] })
  const step = async () => {
    if (cam.value !== 'scanning' || stage.value !== 'scan' || !video.value) return
    try {
      const codes = await detector.detect(video.value)
      const raw = codes?.[0]?.rawValue
      if (typeof raw === 'string' && raw.trim()) {
        const parsed = parseClaim(raw)
        if (parsed) { void beginConfirm(parsed.s, parsed.x); return }
        camMsg.value = t('pair.cam.wrongCode')
      }
    } catch { /* 单帧失败继续扫 */ }
    raf = requestAnimationFrame(() => void step())
  }
  void step()
}

function submitManual() {
  const parsed = parseClaim(manual.value)
  if (!parsed) {
    camMsg.value = t('pair.manual.notFound')
    return
  }
  void beginConfirm(parsed.s, parsed.x)
}

/** 用户点「一致，授权」：这时才把身份码加密发出去（S-6.5-3：绝不一键无感批准） */
async function approve() {
  if (!canApprove.value || !approval) return
  busy.value = true
  msg.value = ''
  try {
    const id = await getIdentity()
    if (!id) throw new Error('no identity')
    const phrase = bytesToPhrase(fromHex(id.seedHex))
    const ok = await approval.approve(phrase)
    if (!ok) throw new Error('relay offline')
    approval = null
    stopTick()
    stage.value = 'done'
    msg.value = t('handoff.done')
    detail.value = t('pair.doneDetail')
    await store.refresh()
    window.setTimeout(() => router.replace('/devices'), 2200)
  } catch {
    stage.value = 'error'
    msg.value = t('handoff.sendFail')
    detail.value = t('handoff.sendFailDetail')
  } finally {
    busy.value = false
  }
}

function reject() {
  approval = null
  stopTick()
  stopCam()
  sas.value = ''
  fingerprint.value = ''
  agreeSas.value = false
  expired.value = false
  stage.value = 'scan'
  msg.value = ''
  detail.value = ''
  camMsg.value = ''
  void startCam()
}

function back() {
  if (window.history.length > 1) router.back()
  else router.replace(store.myPub ? '/devices' : '/')
}

onMounted(startCam)
onUnmounted(() => { stopCam(); stopTick() })
</script>

<template>
  <section class="nc-page nc-page--list">
    <div class="nc-page__body nc-page__scroll nc-subpage pr">
      <button class="pr__back" aria-label="返回" @click="back">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg>
      </button>

      <!-- ========== 阶段一：扫码 ========== -->
      <template v-if="stage === 'scan'">
        <h2 class="pr__h2">{{ t('pair.title') }}</h2>
        <div class="pr__lead">{{ t('pair.scan.lead') }}</div>

        <div class="scan-frame">
          <video ref="video" class="scan-frame__video" playsinline muted></video>
          <span class="scan-frame__corner scan-frame__corner--tl"></span>
          <span class="scan-frame__corner scan-frame__corner--tr"></span>
          <span class="scan-frame__corner scan-frame__corner--bl"></span>
          <span class="scan-frame__corner scan-frame__corner--br"></span>
          <div class="scan-frame__line"></div>
        </div>

        <div class="pr__tip">{{ cam === 'starting' ? t('pair.cam.starting') : t('pair.cam.align') }}</div>

        <p v-if="camMsg" class="nc-warning-box pr__warn">{{ camMsg }}</p>
        <button v-if="cam === 'denied' || cam === 'failed'" class="pr__retry" @click="startCam">{{ t('pair.cam.retry') }}</button>

        <button class="pr__ghost" @click="manualOpen = !manualOpen">
          {{ manualOpen ? t('pair.manual.hide') : t('pair.manual.show') }}
        </button>
        <div v-if="manualOpen" class="pr__manual">
          <textarea
            v-model="manual"
            class="nc-textarea"
            rows="3"
            :placeholder="t('pair.manual.placeholder')"
          ></textarea>
          <button class="pr__main" @click="submitManual">{{ t('pair.manual.submit') }}</button>
        </div>

        <p class="pr__foot">{{ t('pair.validity') }}</p>
      </template>

      <!-- ========== 阶段二：比对核验码（S-6.5-1 / S-6.5-2） ========== -->
      <template v-else-if="stage === 'confirm'">
        <h2 class="pr__h2">{{ t('pair.confirm.title') }}</h2>
        <div class="pr__lead">{{ t('pair.confirm.lead') }}</div>

        <div class="pr__sas" :class="{ 'pr__sas--dead': expired }">
          <span class="pr__saspart">{{ sasParts[0] }}</span>
          <span class="pr__sasgap">·</span>
          <span class="pr__saspart">{{ sasParts[1] }}</span>
        </div>
        <p v-if="busy && !sas" class="pr__tip nc-pair__spin">{{ t('handoff.computing') }}</p>
        <p v-else-if="expired" class="pr__tip nc-warn">{{ t('pair.sas.expired') }}</p>
        <p v-else class="pr__tip">{{ t('pair.sas.hint') }}</p>

        <div class="nc-cellgrp pr__cells">
          <div class="pr__cell">
            <span class="pr__celllabel">{{ t('identity.fingerprint') }}</span>
            <span class="pr__cellvalue">{{ fingerprint || '—' }}</span>
          </div>
          <div class="pr__cell">
            <span class="pr__celllabel">{{ t('pair.validFor') }}</span>
            <span class="pr__cellvalue" :class="{ 'nc-warn': expired }">{{ countdown }}</span>
          </div>
        </div>

        <label class="nc-check nc-check--strong">
          <input type="checkbox" v-model="agreeSas" :disabled="expired" /> {{ t('pair.check.sas') }}
        </label>

        <button class="pr__main" :disabled="!canApprove" @click="approve">
          {{ busy ? t('handoff.authorizing') : expired ? t('handoff.expired') : t('pair.approve') }}
        </button>
        <button class="pr__ghost" @click="reject">{{ t('pair.reject') }}</button>

        <p class="pr__foot">{{ t('pair.doneHint') }}</p>
      </template>

      <!-- ========== 完成 / 出错 ========== -->
      <template v-else-if="stage === 'done'">
        <div class="pr__result">
          <div class="pr__ok">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
          </div>
          <div class="pr__resulttitle">{{ msg }}</div>
          <p v-if="detail" class="nc-hint">{{ detail }}</p>
        </div>
      </template>

      <template v-else>
        <div class="pr__result">
          <div class="pr__ok nc-u-danger">×</div>
          <div class="pr__resulttitle">{{ t('pair.failed') }}</div>
          <p class="nc-hint nc-warn">{{ msg }}</p>
          <p v-if="detail" class="nc-hint">{{ detail }}</p>
          <button class="pr__main" @click="reject">{{ t('pair.rescan') }}</button>
          <button class="pr__ghost" @click="back">{{ t('common.back') }}</button>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
/* 页面骨架复用 .nc-subpage（底 --list-bg / padding 22 24 30 / flex 列） */
.pr { flex: 1; overflow-y: auto; }
.pr__back {
  width: 26px; height: 26px; padding: 0; display: block; flex: none;
  color: var(--text-secondary); background: transparent; border: 0; cursor: pointer;
}
.pr__h2 { margin: 10px 0 8px; font-size: 21px; font-weight: 600; color: var(--text); }
.pr__lead { font-size: 14px; line-height: 1.7; color: var(--text-secondary); margin-bottom: 4px; }

/* 取景框：画布 #identity-scan 口径 210×210 / radius 12 / 黑底 / 四角 26 白 3px / 扫描线品牌色 */
.scan-frame {
  position: relative; width: 210px; height: 210px; margin: 14px auto 12px;
  border-radius: 12px; overflow: hidden; display: flex;
  align-items: center; justify-content: center;
  background: var(--toast-bg);
}
.scan-frame__video { width: 100%; height: 100%; object-fit: cover; display: block; }
.scan-frame__corner { position: absolute; width: 26px; height: 26px; border: 3px solid var(--qr-bg); }
.scan-frame__corner--tl { top: 10px; left: 10px; border-right: none; border-bottom: none; border-radius: 5px 0 0 0; }
.scan-frame__corner--tr { top: 10px; right: 10px; border-left: none; border-bottom: none; border-radius: 0 5px 0 0; }
.scan-frame__corner--bl { bottom: 10px; left: 10px; border-right: none; border-top: none; border-radius: 0 0 0 5px; }
.scan-frame__corner--br { bottom: 10px; right: 10px; border-left: none; border-top: none; border-radius: 0 0 5px 0; }
.scan-frame__line {
  position: absolute; left: 20px; right: 20px; top: 50%; height: 2px;
  background: var(--primary); box-shadow: 0 0 8px var(--primary);
}

.pr__tip { text-align: center; font-size: 13px; color: var(--text-secondary); margin-bottom: 14px; }
.pr__warn { margin-bottom: 12px; }
.pr__retry {
  width: 100%; margin-bottom: 12px; padding: 12px; font-family: inherit; cursor: pointer;
  background: var(--surface); color: var(--primary-deep);
  border: 1px solid var(--brand-line); border-radius: 11px;
  font-size: 14px; font-weight: 600;
}
.pr__ghost {
  width: 100%; margin-top: 10px; padding: 12px; font-family: inherit; cursor: pointer;
  background: transparent; color: var(--text-secondary);
  border: 1px solid var(--border); border-radius: 11px;
  font-size: 14px; font-weight: 600;
}
.pr__main {
  width: 100%; display: block; margin-top: 14px; padding: 15px;
  font-family: inherit; font-size: 16px; font-weight: 600; text-align: center;
  background: var(--primary); color: var(--on-primary);
  border: 0; border-radius: 12px; cursor: pointer;
}
.pr__main:disabled { opacity: .45; cursor: default; }
.pr__manual { margin-top: 10px; }
.pr__manual .nc-textarea { width: 100%; font-family: inherit; }
.pr__foot {
  margin: 16px 0 0; font-size: 12px; line-height: 1.7;
  color: var(--text-tertiary); text-align: center;
}

/* 6 位核验码：等宽数字、大号、品牌色底 */
.pr__sas {
  display: flex; align-items: center; justify-content: center; gap: 10px;
  margin: 18px auto 12px; padding: 16px 12px;
  max-width: 360px;
  background: var(--primary-soft); border: 1px solid var(--brand-line);
  border-radius: 14px;
}
.pr__sas--dead { opacity: .5; }
.pr__saspart {
  font-size: 34px; font-weight: 800; letter-spacing: .16em;
  color: var(--primary-deep); font-variant-numeric: tabular-nums;
}
.pr__sasgap { font-size: 26px; font-weight: 700; color: var(--brand-line); }

.pr__cells { margin: 0 auto 4px; max-width: 360px; }
.pr__cell {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  min-height: 44px; padding: 0 14px; border-bottom: 1px solid var(--row-line);
  font-size: 14px;
}
.pr__cell:last-child { border-bottom: 0; }
.pr__celllabel { color: var(--text-secondary); flex: none; }
.pr__cellvalue {
  color: var(--text); font-variant-numeric: tabular-nums;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

.pr__result { padding-top: 40px; text-align: center; }
.pr__ok {
  width: 60px; height: 60px; margin: 0 auto 14px;
  display: grid; place-items: center; border-radius: 50%;
  background: var(--success-soft); color: var(--success);
  font-size: 30px; font-weight: 700;
}
.pr__resulttitle { font-size: 17px; font-weight: 700; color: var(--text); margin-bottom: 8px; }
</style>
