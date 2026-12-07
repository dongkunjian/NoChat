<script setup lang="ts">
// 授权确认 · 04 篇 §6.5（S-6.5-1..5）
//
// 这是"已经登录的一端"在扫码之后看到的确认页：**不是一键批准**。
// 必须同时满足三件事才允许授权：
//   S-6.5-1  6 位核验码（SAS）与新设备屏幕上的一致；
//   S-6.5-2  身份指纹（公钥前 6 hex）与另一台设备上显示的一致；
//   S-6.5-3  页面明确写出"正在给哪台设备授权"（设备类型 + 时间 + 核验码）；
//   S-6.5-4  批准载荷带 exp（≤180s），过期即作废；
//   S-6.5-5  同一个 sessionId 只能成功一次。
// 说明边界（不吹牛）：新设备此刻还没有身份，无法验签，所以签名只作事后审计，
// 认证完全靠用户肉眼比对这两串数字。
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { prepareHandoff } from '../core/handoff'
import type { HandoffApproval } from '../core/handoff'
import { getIdentity } from '../core/db'
import { fromHex } from '../core/crypto'
import { bytesToPhrase } from '../core/mnemonic'
import type { DeviceInfo } from '../core/types'
import { useI18n } from '../i18n/composables/useI18n'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t, locale } = useI18n()

type Stage = 'loading' | 'confirm' | 'done' | 'error'

const stage = ref<Stage>('loading')
const msg = ref('')
const detail = ref('')

const sas = ref('')
const fingerprint = ref('')
const remaining = ref(0)
const expired = ref(false)
const busy = ref(false)

// 双确认：两串数字各自勾一次，缺一不可
const okSas = ref(false)
const okFp = ref(false)

let approval: HandoffApproval | null = null
let deadline = 0
let tick: ReturnType<typeof setInterval> | null = null

const sessionId = computed(() => String(route.query.s || '').trim())
const newX = computed(() => String(route.query.x || '').trim())
/** 新设备可以在码里自报类型（t=phone|tablet|desktop）；没报就如实写"未声明" */
const claimedType = computed(() => {
  const t = String(route.query.t || '').trim().toLowerCase()
  return t === 'phone' || t === 'tablet' || t === 'desktop' ? t : ''
})

const DEVICE_LABEL = computed<Record<DeviceInfo['type'], string>>(() => ({
  phone: t('grant.device.phone'),
  tablet: t('grant.device.tablet'),
  desktop: t('grant.device.desktop')
}))

const targetLabel = computed(() => (claimedType.value ? DEVICE_LABEL.value[claimedType.value as DeviceInfo['type']] : t('grant.device.unknown')))
const shortSession = computed(() => (sessionId.value ? sessionId.value.slice(0, 8) : '—'))

/** 本机（授权方）是哪台设备：从本号设备清单里按 deviceMe 找 */
const meDevice = computed<DeviceInfo | null>(() => {
  const list = store.deviceList as DeviceInfo[]
  return list.find(d => d.id === store.deviceMe) || null
})
const meLabel = computed(() => (meDevice.value ? `${DEVICE_LABEL.value[meDevice.value.type] || t('device.fallbackName')} · ${meDevice.value.name}` : t('grant.thisDevice')))

/** 请求进入本页的时刻：码里没有生成时间，这里如实标成"收到请求的时间"，不假装是生成时间 */
const receivedAt = ref('')

const countdown = computed(() => {
  const s = Math.max(0, Math.ceil(remaining.value / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
})
/** 倒计时按译文占位符分段，<strong> 只包住数字，不用 v-html */
const countdownParts = computed(() => {
  const value = countdown.value
  const full = t('grant.countdown', { countdown: value })
  const i = full.indexOf(value)
  return i < 0 ? [full, '', ''] : [full.slice(0, i), value, full.slice(i + value.length)]
})
const sasParts = computed(() => {
  const v = sas.value
  return v.length === 6 ? [v.slice(0, 3), v.slice(3)] : ['—', '—']
})
const canApprove = computed(() => okSas.value && okFp.value && !expired.value && !busy.value && !!approval)

function stopTick() {
  if (tick) { clearInterval(tick); tick = null }
}

function stamp(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

async function begin() {
  stage.value = 'loading'
  msg.value = ''
  detail.value = ''
  receivedAt.value = stamp(new Date())
  okSas.value = false
  okFp.value = false
  expired.value = false

  if (!sessionId.value || !newX.value) {
    stage.value = 'error'
    msg.value = t('grant.linkIncomplete')
    detail.value = t('grant.linkIncompleteDetail')
    return
  }

  try {
    const id = await getIdentity()
    if (!id) {
      stage.value = 'error'
      msg.value = t('handoff.noIdentity')
      detail.value = t('grant.noIdentityDetail')
      return
    }
    approval = await prepareHandoff(sessionId.value, newX.value)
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
    stage.value = 'confirm'
    stopTick()
    tick = setInterval(() => {
      remaining.value = Math.max(0, deadline - Date.now())
      if (remaining.value <= 0) {
        stopTick()
        expired.value = true
        approval = null   // S-6.5-4：过期即作废，不能事后补批
      }
    }, 250)
  } catch {
    stage.value = 'error'
    msg.value = t('handoff.sasFail')
    detail.value = t('handoff.sasFailDetail')
  }
}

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
    approval = null      // S-6.5-5：这个 session 到此为止，不能再批一次
    stopTick()
    stage.value = 'done'
    msg.value = t('handoff.done')
    detail.value = t('grant.doneDetail')
    await store.refresh()
    window.setTimeout(() => router.replace('/devices'), 2400)
  } catch {
    stage.value = 'error'
    msg.value = t('handoff.sendFail')
    detail.value = t('handoff.sendFailDetail')
  } finally {
    busy.value = false
  }
}

function refuse() {
  approval = null
  stopTick()
  router.replace('/devices')
}

function back() {
  if (window.history.length > 1) router.back()
  else router.replace(store.myPub ? '/devices' : '/')
}

onMounted(begin)
onUnmounted(stopTick)
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="back">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ t('grant.title') }}</span>
    </header>

    <div class="nc-page__body nc-page__scroll nc-u-p-4">
      <template v-if="stage === 'loading'">
        <div class="nc-card nc-u-center">
          <p class="nc-hint nc-pair__spin">{{ t('handoff.computing') }}</p>
        </div>
      </template>

      <!-- ========== 确认：S-6.5-3 明确写出正在给哪台设备授权 ========== -->
      <template v-else-if="stage === 'confirm'">
        <div class="nc-card">
          <h2 class="gr__lead">{{ t('grant.confirmTitle') }}</h2>
          <p class="gr__sub">{{ t('grant.confirmHint') }}</p>

          <div class="nc-cellgrp gr__cells">
            <div class="gr__cell">
              <span class="gr__label">{{ t('grant.field.newDeviceType') }}</span>
              <span class="gr__value" :class="{ 'gr__value--dim': !claimedType }">{{ targetLabel }}</span>
            </div>
            <div class="gr__cell">
              <span class="gr__label">{{ t('grant.field.requestTime') }}</span>
              <span class="gr__value">{{ receivedAt }}</span>
            </div>
            <div class="gr__cell">
              <span class="gr__label">{{ t('grant.field.requestId') }}</span>
              <span class="gr__value gr__value--mono">{{ shortSession }}</span>
            </div>
            <div class="gr__cell">
              <span class="gr__label">{{ t('grant.field.authorizer') }}</span>
              <span class="gr__value">{{ meLabel }}</span>
            </div>
          </div>

          <!-- S-6.5-1：6 位核验码 -->
          <div class="gr__sas" :class="{ 'gr__sas--dead': expired }">
            <span class="gr__saspart">{{ sasParts[0] }}</span>
            <span class="gr__sasgap">·</span>
            <span class="gr__saspart">{{ sasParts[1] }}</span>
          </div>
          <p class="gr__caption">{{ t('grant.sas.caption') }}</p>

          <!-- S-6.5-2：身份指纹 -->
          <div class="gr__fp">
            <span class="gr__fplabel">{{ t('identity.fingerprint') }}</span>
            <span class="gr__fpvalue">{{ fingerprint || '—' }}</span>
          </div>
          <p class="gr__caption">{{ t('grant.fp.caption') }}</p>

          <p class="gr__expiry" :class="{ 'nc-warn': expired }">
            <template v-if="expired">{{ t('grant.expired') }}</template>
            <template v-else>{{ countdownParts[0] }}<strong>{{ countdownParts[1] }}</strong>{{ countdownParts[2] }}</template>
          </p>

          <!-- 双确认：两串数字各勾一次 -->
          <label class="nc-check nc-check--strong">
            <input type="checkbox" v-model="okSas" :disabled="expired" /> {{ t('grant.check.sas') }}
          </label>
          <label class="nc-check nc-check--strong">
            <input type="checkbox" v-model="okFp" :disabled="expired" /> {{ t('grant.check.fp') }}
          </label>

          <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-3" :disabled="!canApprove" @click="approve">
            {{ busy ? t('handoff.authorizing') : expired ? t('handoff.expired') : t('grant.approve') }}
          </button>
          <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="refuse">{{ t('grant.notMine') }}</button>

          <p class="gr__foot">
            {{ t('grant.foot.synced') }}<br />
            {{ t('grant.foot.warning') }}
          </p>
        </div>

        <p class="gr__boundary">
          {{ t('grant.boundary') }}
        </p>
      </template>

      <!-- ========== 完成 ========== -->
      <template v-else-if="stage === 'done'">
        <div class="nc-invite">
          <div class="nc-invite__ok">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
          </div>
          <div class="nc-invite__name">{{ msg }}</div>
          <p v-if="detail" class="nc-hint">{{ detail }}</p>
        </div>
      </template>

      <!-- ========== 出错 ========== -->
      <template v-else>
        <div class="nc-invite">
          <div class="nc-invite__ok nc-u-danger">×</div>
          <div class="nc-invite__name">{{ t('grant.failed') }}</div>
          <p class="nc-hint nc-warn">{{ msg }}</p>
          <p v-if="detail" class="nc-hint">{{ detail }}</p>
          <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-5" @click="begin">{{ t('grant.retry') }}</button>
          <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="refuse">{{ t('grant.backToDevices') }}</button>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.gr__lead { margin: 0 0 6px; font-size: 18px; font-weight: 700; color: var(--text); line-height: 1.4; }
.gr__sub { margin: 0 0 14px; font-size: 13px; line-height: 1.7; color: var(--text-secondary); }

/* 设备信息表：底 --surface，行间 --row-line */
.gr__cells {
  margin: 0 0 16px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
}
.gr__cell {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
  min-height: 44px; padding: 11px 14px;
  border-bottom: 1px solid var(--row-line);
  font-size: 13px;
}
.gr__cell:last-child { border-bottom: 0; }
.gr__label { flex: none; color: var(--text-tertiary); }
.gr__value {
  color: var(--text); font-weight: 600; text-align: right;
  word-break: break-word; line-height: 1.5;
}
.gr__value--dim { color: var(--text-secondary); font-weight: 400; }
.gr__value--mono { font-variant-numeric: tabular-nums; letter-spacing: .04em; }

/* 6 位核验码：等宽大号、品牌色底 */
.gr__sas {
  display: flex; align-items: center; justify-content: center; gap: 10px;
  margin: 4px auto 6px; padding: 16px 12px;
  background: var(--primary-soft);
  border: 1px solid var(--brand-line);
  border-radius: 14px;
}
.gr__sas--dead { opacity: .45; }
.gr__saspart {
  font-size: 34px; font-weight: 800; letter-spacing: .16em;
  color: var(--primary-deep); font-variant-numeric: tabular-nums;
}
.gr__sasgap { font-size: 26px; font-weight: 700; color: var(--brand-line); }
.gr__caption {
  margin: 0 0 14px; text-align: center;
  font-size: 12px; color: var(--text-tertiary);
}

/* 身份指纹：6 hex 等宽 */
.gr__fp {
  display: flex; align-items: center; justify-content: center; gap: 10px;
  padding: 12px; margin-bottom: 6px;
  background: var(--bg-subtle); border: 1px solid var(--border);
  border-radius: 10px;
}
.gr__fplabel { font-size: 13px; color: var(--text-tertiary); }
.gr__fpvalue {
  font-size: 20px; font-weight: 700; letter-spacing: .12em;
  color: var(--text); font-variant-numeric: tabular-nums;
}

.gr__expiry { margin: 0 0 4px; text-align: center; font-size: 13px; color: var(--text-secondary); }
.gr__expiry strong { color: var(--primary); font-variant-numeric: tabular-nums; }

.gr__foot {
  margin: 14px 0 0; font-size: 12px; line-height: 1.7;
  color: var(--text-tertiary);
}
.gr__boundary {
  margin: 12px 0 0; padding: 10px 12px;
  font-size: 12px; line-height: 1.7;
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border-left: 3px solid var(--brand-line);
  border-radius: 0 8px 8px 0;
}
</style>
