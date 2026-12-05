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

const store = useAppStore()
const route = useRoute()
const router = useRouter()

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
  if (!store.faceAvailable) { error.value = '这台设备没有可用的刷脸，请用下面的身份码。'; return }
  busy.value = true
  error.value = ''
  try {
    const ok = await store.unlockFace()
    if (ok) await afterUnlock()
    else error.value = '没认出来，再试一次；也可以用下面的身份码。'
  } catch {
    error.value = '没认出来，再试一次；也可以用下面的身份码。'
  } finally { busy.value = false }
}

async function unlockWithPhrase() {
  const words = phrase.value.trim().split(/\s+/).filter(Boolean)
  if (words.length !== 12) { error.value = '要 12 个词，用空格隔开。少一个都不行。'; return }
  busy.value = true
  error.value = ''
  try {
    const ok = await store.unlockByPhrase(phrase.value.trim())
    // S-7.5-2：不管成功失败，输入框立刻清空，别把身份码留在 DOM 里
    phrase.value = ''
    if (ok) { await afterUnlock(); return }
    phraseFails.value += 1
    error.value = phraseFails.value >= 3
      ? '还是不对。请核对你抄下的 12 个词，或用这台设备已开的刷脸。'
      : '这 12 个词不是这台设备上的号，请再核对一遍。'
  } catch {
    error.value = '没认出来，请再核对一遍。'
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
    flash('已退出，聊天记录还在本机')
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
      <div class="nc-lock__title">退出登录</div>
      <p class="nc-lock__lead">
        退出后本机聊天记录<strong>保留，不删除</strong>。<br />
        再次进入需要验证：刷脸 / 身份码。
      </p>
      <p class="nc-hint nc-u-hint-flush nc-u-mt-3">想连记录一起清掉，请到「设置 → 清除本机数据」。</p>
      <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" :disabled="busy" @click="confirmLogout">
        {{ busy ? '正在退出…' : '确认退出' }}
      </button>
      <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-3" @click="cancelLogout">取消</button>
    </div>

    <!-- 扫码唤醒：一次性码 + 倒计时 -->
    <div v-else-if="scanMode" class="nc-lock__card">
      <div class="nc-lock__title">用手机 NoChat 扫这个码唤醒</div>
      <img v-if="wakeQr" class="nc-qr nc-qr--lock" :src="wakeQr" alt="唤醒二维码" />
      <p class="nc-lock__lead">
        {{ Math.floor(wakeLeft / 60) }}:{{ String(wakeLeft % 60).padStart(2, '0') }} 内有效，过期会自动换一张。
      </p>
      <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-3" @click="newWakeSession">换一张码</button>
      <p class="nc-hint nc-u-hint-flush nc-u-mt-3">
        这个码只是一次性的唤醒请求，里面没有你的身份码。手机端配合上线前，请先用刷脸或身份码进入。
      </p>
      <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-3" @click="router.replace('/lock')">
        改用刷脸 / 身份码
      </button>
    </div>

    <!-- 锁屏：三条路都给 -->
    <div v-else class="nc-lock__card">
      <div class="nc-lock__title">NoChat 已锁定</div>
      <p class="nc-lock__lead">
        聊天内容已不可见，记录还在本机，一条都没删。<br />
        回来用刷脸、身份码，或手机扫码唤醒。
      </p>

      <button v-if="store.faceEnabled && store.faceAvailable" class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4"
        :disabled="busy" @click="unlockWithFace">
        {{ busy ? '正在识别…' : '刷脸唤醒' }}
      </button>
      <p v-else class="nc-hint nc-u-hint-flush nc-u-mt-4">这台设备没开刷脸，请用下面的身份码进入。</p>

      <div class="nc-field nc-u-mt-4">
        <label class="nc-label">或输入身份码（12 个词，用空格隔开）</label>
        <textarea v-model="phrase" class="nc-textarea" rows="3" placeholder="按顺序输入，用空格隔开"
          autocomplete="off" spellcheck="false"></textarea>
      </div>
      <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
      <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-2" :disabled="busy" @click="unlockWithPhrase">
        {{ busy ? '正在验证…' : '验证并唤醒' }}
      </button>

      <div class="nc-u-mt-5">
        <button class="nc-btn nc-btn--ghost nc-btn--block" @click="router.replace('/unlock')">手机扫码唤醒</button>
      </div>

      <p class="nc-lock__foot nc-u-mt-4">
        锁定只是把界面盖住，数据没有被加密——本机的聊天记录还在，谁也拿不走。
      </p>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>
