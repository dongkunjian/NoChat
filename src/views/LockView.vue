<script setup lang="ts">
// 锁屏 / 唤醒 / 退出确认（02 篇 §3.2 第 9–11 条，04 篇 §7.2–§7.5）
//
// 三条路必须都给（S-7.2-3）：手机扫码唤醒 / 刷脸（Windows Hello）/ 输身份码。
// A-3 硬红线：这里**只锁界面**。锁上以后聊天记录一条不删、身份还在本机，
// 数据仍在 IndexedDB（S-7.2-2：锁屏不是加密，文案不许说"已加密"）。
// 解锁校验只比对派生公钥，不比对种子明文（S-7.5-1），用完清空输入框（S-7.5-2）。
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { makeQr } from '../core/qr'
import { useI18n } from '../i18n/composables/useI18n'

const store = useAppStore()
const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
// 译文含 <strong>/<br />：按标记切段插值，禁 v-html
const logoutLead = computed(() => {
  const [first, second = ''] = t('lock.logout.lead').split(/<br \/>/)
  const [a, b, c] = first.split(/<\/?strong>/)
  return { a, b, c, second }
})
const lockedLead = computed(() => t('lock.locked.lead').split(/<br \/>/))

const logoSrc = (window as any).__NC_LOGO__ || (import.meta.env.BASE_URL + 'nc-round-v5.png')

/** 退出确认态：/logout 先问一遍，确认后也只是锁界面。 */
const confirming = computed(() => route.meta.action === 'logout')
/** 扫码唤醒态：/unlock 只显示一次性二维码。 */
const scanMode = computed(() => route.name === 'unlock')

const phrase = ref('')
const busy = ref(false)
const error = ref('')
const toast = ref('')
/** 身份码输错次数：失败 3 次给「换个方式」的提示，但不锁死（S-7.4-2 同理，无中心锁死等于自毁）。 */
const phraseFails = ref(0)

function flash(msg: string) { toast.value = msg; setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3200) }

// ---- 一次性唤醒码（S-7.3-4：TTL 180s，过期自动重生成）----
const WAKE_TTL = 180
const wakeLeft = ref(WAKE_TTL)
const wakeId = ref('')
const wakeQr = ref('')
let wakeTimer: ReturnType<typeof setInterval> | null = null

function newWakeSession() {
  wakeId.value = (crypto.randomUUID?.() || String(Date.now() + Math.random())).replace(/-/g, '').slice(0, 20)
  const base = location.href.split('#')[0].split('?')[0]
  // 码里只有一次性 session，不含身份码、不含任何密钥（S-7.3-1）
  makeQr(`${base}#/unlock?s=${wakeId.value}`).then(url => { wakeQr.value = url }).catch(() => { wakeQr.value = '' })
  wakeLeft.value = WAKE_TTL
}

function startWakeTimer() {
  stopWakeTimer()
  wakeTimer = setInterval(() => {
    wakeLeft.value -= 1
    if (wakeLeft.value <= 0) newWakeSession()
  }, 1000)
}
function stopWakeTimer() { if (wakeTimer) { clearInterval(wakeTimer); wakeTimer = null } }

// ---- 三条唤醒路径 ----
async function unlockWithFace() {
  if (busy.value) return
  if (!store.faceAvailable) { error.value = t('lock.faceUnavailable'); return }
  busy.value = true
  error.value = ''
  try {
    const ok = await store.unlockFace()
    if (ok) await afterUnlock()
    else error.value = t('common.phrase.faceFail')
  } catch {
    error.value = t('common.phrase.faceFail')
  } finally { busy.value = false }
}

async function unlockWithPhrase() {
  const words = phrase.value.trim().split(/\s+/).filter(Boolean)
  if (words.length !== 12) { error.value = t('common.phrase.countShort'); return }
  busy.value = true
  error.value = ''
  try {
    const ok = await store.unlockByPhrase(phrase.value.trim())
    // S-7.5-2：不管成功失败，输入框立刻清空，别把身份码留在 DOM 里
    phrase.value = ''
    if (ok) { await afterUnlock(); return }
    phraseFails.value += 1
    error.value = phraseFails.value >= 3
      ? t('lock.tooManyFails')
      : t('common.phrase.wrongDevice')
  } catch {
    error.value = t('common.phrase.recheck')
  } finally { busy.value = false }
}

async function afterUnlock() {
  await store.markUnlocked()
  stopWakeTimer()
  const next = typeof route.query.next === 'string' ? route.query.next : ''
  router.replace(next && next.startsWith('/') ? next : '/messages')
}

// ---- 退出确认（S50：二次确认，只锁界面，记录保留）----
async function confirmLogout() {
  if (busy.value) return
  busy.value = true
  try {
    await store.logout('self')
    flash(t('lock.logoutFlash'))
    router.replace('/lock')
  } finally { busy.value = false }
}
function cancelLogout() { router.replace('/me') }

onMounted(() => {
  if (confirming.value) return
  if (scanMode.value) { newWakeSession(); startWakeTimer(); return }
  // 锁屏页也放一个小码：手机扫一下就能进「扫码唤醒」页
  newWakeSession()
})

// 从锁屏切到扫码页时补上倒计时
watch(scanMode, (v) => { if (v) { newWakeSession(); startWakeTimer() } else stopWakeTimer() })

onUnmounted(() => { stopWakeTimer(); phrase.value = '' })
</script>

<template>
  <section class="nc-lock">
    <img class="nc-lock__logo" :src="logoSrc" alt="NoChat" />

    <!-- 退出登录：二次确认（A-3：保留记录，不注销身份） -->
    <div v-if="confirming" class="nc-lock__card">
      <div class="nc-lock__title">{{ t('me.logout') }}</div>
      <p class="nc-lock__lead">
        {{ logoutLead.a }}<strong>{{ logoutLead.b }}</strong>{{ logoutLead.c }}<br />
        {{ logoutLead.second }}
      </p>
      <p class="nc-hint nc-u-hint-flush nc-u-mt-3">{{ t('lock.logout.clearHint') }}</p>
      <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" :disabled="busy" @click="confirmLogout">
        {{ busy ? t('lock.logout.busy') : t('lock.logout.confirm') }}
      </button>
      <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-3" @click="cancelLogout">{{ t('common.cancel') }}</button>
    </div>

    <!-- 扫码唤醒：一次性码 + 倒计时 -->
    <div v-else-if="scanMode" class="nc-lock__card">
      <div class="nc-lock__title">{{ t('lock.wake.title') }}</div>
      <img v-if="wakeQr" class="nc-qr nc-qr--lock" :src="wakeQr" alt="唤醒二维码" />
      <p class="nc-lock__lead">
        {{ t('lock.wake.valid', { time: Math.floor(wakeLeft / 60) + ':' + String(wakeLeft % 60).padStart(2, '0') }) }}
      </p>
      <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-3" @click="newWakeSession">{{ t('lock.wake.refresh') }}</button>
      <p class="nc-hint nc-u-hint-flush nc-u-mt-3">
        {{ t('lock.wake.hint') }}
      </p>
      <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-3" @click="router.replace('/lock')">
        {{ t('lock.wake.fallback') }}
      </button>
    </div>

    <!-- 锁屏：三条路都给 -->
    <div v-else class="nc-lock__card">
      <div class="nc-lock__title">{{ t('security.locked') }}</div>
      <p class="nc-lock__lead">
        {{ lockedLead[0] }}<br />
        {{ lockedLead[1] }}
      </p>

      <button v-if="store.faceEnabled && store.faceAvailable" class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4"
        :disabled="busy" @click="unlockWithFace">
        {{ busy ? t('common.busy.recognizing') : t('lock.locked.faceButton') }}
      </button>
      <p v-else class="nc-hint nc-u-hint-flush nc-u-mt-4">{{ t('lock.locked.noFaceHint') }}</p>

      <div class="nc-field nc-u-mt-4">
        <label class="nc-label">{{ t('lock.locked.codeLabel') }}</label>
        <textarea v-model="phrase" class="nc-textarea" rows="3" :placeholder="t('lock.locked.codePlaceholder')"
          autocomplete="off" spellcheck="false"></textarea>
      </div>
      <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
      <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-2" :disabled="busy" @click="unlockWithPhrase">
        {{ busy ? t('common.busy.verifying') : t('lock.locked.verifyButton') }}
      </button>

      <div class="nc-u-mt-5">
        <button class="nc-btn nc-btn--ghost nc-btn--block" @click="router.replace('/unlock')">{{ t('security.wakeByScan') }}</button>
      </div>

      <p class="nc-lock__foot nc-u-mt-4">
        {{ t('lock.locked.foot') }}
      </p>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
