<script setup lang="ts">
// 扫一扫 · 全屏扫码相机（老板 2026-12-13 定稿口径）
//
// 老板原话：「14-扫一扫 应该是一个全屏扫码相机，其他按钮文字，都不需要。
// 扫到好友的NC二维码，就加好友。扫到PC、平板端的登录码，就让这两端登录，其他没有了。」
//
// 所以这一屏只做三件事，别的一律不做：
//   1) 相机画面铺满全屏（fixed inset:0 + object-fit:cover）：没有标题栏、没有返回键、没有加号、
//      没有说明文字、没有任何按钮。退出只靠系统返回手势 / 返回键。
//   2) 扫到「设备登录码」（#/add-device?s=<32位hex>&x=<base64url>）→ 先关相机 → 跳 /add-device，
//      由 AddDeviceView 走它自己的批准流程（本屏不碰设备逻辑，也不改那个文件）。
//   3) 扫到「好友名片码」（?c=<名片JSON> 或裸 JSON，且带 p.pubkey / p.xpub）→ 发好友请求；
//      成功盖一层对勾 + 一行「已发送好友请求」，1.2s 后返回上一页。
//   4) 其余任何码（WiFi、网址、纯文本、别人家的码）→ 什么都不做，继续扫，不弹窗不报错不留字。
//
// 唯一允许出现的文字：相机打不开时的一行提示（点屏幕重试），以及上面那一行结果。
// 复用 core/qrScan 的统一扫码能力（BarcodeDetector 快路径 + 内置 jsQR 兜底），不自己写 getUserMedia。
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useQrScanner } from '../core/qrScan'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'
import { looksLikeGroupInviteCode, parseGroupInviteCode } from '../core/group'
import jsQR from '../core/vendor/jsQR.esm.js'

const router = useRouter()
const store = useAppStore()
const { t } = useI18n()

/** scan=正常取景；ok=好友请求已发出；fail=码像名片但验签不过 */
type Phase = 'scan' | 'ok' | 'fail'

const phase = ref<Phase>('scan')
const videoEl = ref<HTMLVideoElement | null>(null)
/** 一次只处理一个码：正在发请求/正在跳转时忽略后续解码结果 */
const busy = ref(false)
/** 防止相机重启叠加（qrScan 在回调前会自己 stop，继续扫必须重新 start） */
let restarting = false
/** 上一次因验签失败被拒的码：同一个坏码一直举在镜头前时只提示一次，别反复闪 */
let lastFailText = ''
let hold: ReturnType<typeof setTimeout> | null = null
/** 相册识码：选图后本地解码，不依赖相机；失败只提示，不跳转。 */
const albumInput = ref<HTMLInputElement | null>(null)
const albumBusy = ref(false)
const albumTip = ref('')
let albumTipTimer: ReturnType<typeof setTimeout> | null = null

const { state, start, stop } = useQrScanner({ video: videoEl, onCode })

/** 相机不可用（被拒 / 无 API / 打开失败）：这是本屏唯一允许出现提示文字的情况 */
const camError = computed(
  () => state.value === 'denied' || state.value === 'unsupported' || state.value === 'failed'
)
/** 只有真在扫的时候才画扫描线，别在相机没开时假装在扫 */
const lineVisible = computed(
  () => phase.value === 'scan' && !albumBusy.value && (state.value === 'starting' || state.value === 'scanning')
)

function clearHold() {
  if (hold) { clearTimeout(hold); hold = null }
}

/**
 * 记一笔「已发出的申请」：FriendProfileView 靠 `nochat-sent-requests` 显示「等待对方验证」，
 * 扫码加好友和输入NC号加好友必须写同一本账，否则同一个人两种入口看到的状态不一样。
 * 存不下不影响主流程。
 */
const SENT_KEY = 'nochat-sent-requests'
function rememberSent(pubkey: string, name: string) {
  try {
    const raw = localStorage.getItem(SENT_KEY)
    const map = raw ? JSON.parse(raw) as Record<string, unknown> : {}
    map[pubkey] = { ts: Date.now(), name }
    localStorage.setItem(SENT_KEY, JSON.stringify(map))
  } catch { /* 存不下不影响加好友 */ }
}

/** 退出：优先回上一页；直接深链进来没有上一页时落到消息页，别把用户卡在全屏相机里 */
function leave() {
  const back = (window.history.state as { back?: string } | null)?.back
  if (back) router.back()
  else void router.replace('/messages')
}

/**
 * 从扫到的文本里取出 s / x（与 AddDeviceView.parseClaim 同一口径）：
 * 兼容 `https://…/#/add-device?s=..&x=..`、`#/add-device?s=..&x=..`、裸 `?s=..&x=..`。
 * s = 32 位 hex（sessionId），x = base64url 无填充公钥（≥20 字符）。
 */
function parseClaim(raw: string): { s: string; x: string } | null {
  const text = String(raw || '').trim()
  if (!text) return null
  const qs = text.includes('?') ? text.slice(text.indexOf('?') + 1).split('#')[0] : text
  let params: URLSearchParams
  try { params = new URLSearchParams(qs) } catch { return null }
  const s = (params.get('s') || '').trim()
  const x = (params.get('x') || '').trim()
  if (!/^[0-9a-f]{32}$/i.test(s) || !/^[A-Za-z0-9_-]{20,}$/.test(x)) return null
  return { s, x }
}

/** 好友名片码：`?c=<encodeURIComponent(名片JSON)>` 链接，或直接是裸 JSON 文本 */
function extractCard(raw: string): string {
  const text = String(raw || '').trim()
  if (!text) return ''
  const looksLikeLink = /^https?:\/\//i.test(text) || text.startsWith('#') || text.includes('?c=')
  if (looksLikeLink && text.includes('?')) {
    const qs = text.slice(text.indexOf('?') + 1).split('#')[0]
    try {
      const c = new URLSearchParams(qs).get('c') || ''
      if (c) return c
    } catch { /* 不是标准 query，往下按裸 JSON 再试一次 */ }
  }
  if (text.startsWith('{')) return text
  return ''
}

/**
 * 只做形状判断：名片必须是 { p: { pubkey, xpub, … } }。
 * 形状不对 = 别人家的码 / 网址 / 文本 → 静默继续扫（老板要求：其他什么都没有）。
 * 形状对但签名验不过 → 交给 store 抛错，那一层才提示「不是有效的NC二维码」。
 */
function isCardShape(json: string): boolean {
  try {
    const obj = JSON.parse(json) as { p?: { pubkey?: unknown; xpub?: unknown } }
    const p = obj?.p
    return typeof p?.pubkey === 'string' && p.pubkey.length > 0
      && typeof p?.xpub === 'string' && p.xpub.length > 0
  } catch { return false }
}

/**
 * 继续取景。qrScan 在把码交给 onCode 之前会自己 stop()（省电 + 防重复解码），
 * 所以「没结果」之后必须重新 start() 才继续扫；这里加锁，避免相机被并发重启。
 */
async function resume() {
  if (restarting) return
  restarting = true
  try { await start() } finally { restarting = false }
}

/** 相机打不开时点屏幕重试（成功扫到码时不做任何事） */
function retry() {
  if (!camError.value) return
  void resume()
}

function clearAlbumTip() {
  if (albumTipTimer) { clearTimeout(albumTipTimer); albumTipTimer = null }
  albumTip.value = ''
}

function flashAlbumTip(msg: string) {
  clearAlbumTip()
  albumTip.value = msg
  albumTipTimer = setTimeout(() => { albumTip.value = ''; albumTipTimer = null }, 2400)
}

function pickAlbum() {
  if (albumBusy.value) return
  albumInput.value?.click()
}

async function loadAlbumImage(file: File): Promise<{
  source: CanvasImageSource
  width: number
  height: number
  release: () => void
}> {
  const create = (globalThis as { createImageBitmap?: (blob: Blob) => Promise<ImageBitmap> }).createImageBitmap
  if (typeof create === 'function') {
    try {
      const bitmap = await create(file)
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => { try { bitmap.close() } catch { /* 已释放 */ } }
      }
    } catch { /* 老浏览器 / 格式不支持，走 Image 兜底 */ }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('image decode failed'))
      img.src = url
    })
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      release: () => URL.revokeObjectURL(url)
    }
  } catch (err) {
    URL.revokeObjectURL(url)
    throw err
  }
}

/** 大图先缩到长边 1280，再取像素交给本地 jsQR，避免手机内存峰值。 */
async function decodeQrFromImage(file: File): Promise<string> {
  const image = await loadAlbumImage(file)
  try {
    if (!image.width || !image.height) return ''
    const scale = Math.min(1, 1280 / Math.max(image.width, image.height))
    const w = Math.max(1, Math.round(image.width * scale))
    const h = Math.max(1, Math.round(image.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return ''
    ctx.drawImage(image.source, 0, 0, w, h)
    const frame = ctx.getImageData(0, 0, w, h)
    return String(jsQR(frame.data, w, h, { inversionAttempts: 'attemptBoth' })?.data || '')
  } finally {
    image.release()
  }
}

async function onAlbumFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0] || null
  input.value = ''
  if (!file || albumBusy.value) return
  albumBusy.value = true
  clearAlbumTip()
  // 先停相机，避免相册解码和相机抽帧同时抢 CPU / 同时交码。
  stop()
  try {
    const text = await decodeQrFromImage(file)
    if (!text) {
      flashAlbumTip('这张图里没有二维码')
      void resume()
      return
    }
    await onCode(text)
  } catch {
    flashAlbumTip('这张图里没有二维码')
    void resume()
  } finally {
    albumBusy.value = false
  }
}

async function onCode(raw: string) {
  if (busy.value || phase.value !== 'scan') return
  const text = String(raw || '').trim()
  if (!text) return

  // ① 设备登录码（PC / 平板出的码）：让那一端登录
  const claim = parseClaim(text)
  if (claim) {
    busy.value = true
    stop()
    try {
      await router.replace({ path: '/add-device', query: { s: claim.s, x: claim.x } })
    } catch {
      busy.value = false
      void resume()
    }
    return
  }

  // ② 群二维码：解析群 id / 邀请 token / 有效期 / 审批人，进入入群申请。
  //    码里不要部署域名；有效期由 GroupView 的 requestGroupJoin 再做一次服务端侧校验。
  if (looksLikeGroupInviteCode(text)) {
    const invite = parseGroupInviteCode(text)
    if (invite) {
      busy.value = true
      stop()
      try {
        const query: Record<string, string> = {
          join: '1', t: invite.token, x: String(invite.expiresAtSec), o: invite.owner
        }
        if (invite.ownerXpub) query.ox = invite.ownerXpub
        await router.replace({ path: `/group/${invite.gid}`, query })
      } catch {
        busy.value = false
        void resume()
      }
      return
    }
    // 群码格式对但过期/损坏：提示一次，不静默当普通文本
    clearHold()
    phase.value = 'fail'
    hold = setTimeout(() => { phase.value = 'scan'; busy.value = false; void resume() }, 1600)
    return
  }

  // ③ 好友名片码：加好友（store 内部会 parseCard 验签，本屏不重复实现验签）
  const card = extractCard(text)
  if (card && isCardShape(card)) {
    busy.value = true
    stop()
    try {
      const peer = await store.sendFriendRequest(card, '')
      rememberSent(peer.pubkey, peer.displayName || '')
      phase.value = 'ok'
      clearHold()
      hold = setTimeout(leave, 1200)
    } catch {
      // 码长得像名片但签名对不上：说一句，然后继续扫（不退出、不弹窗）。
      // 同一个坏码一直举在镜头前时只提示第一次，之后直接接着扫，别每 1.6s 闪一遍。
      clearHold()
      if (text === lastFailText) {
        busy.value = false
        void resume()
        return
      }
      lastFailText = text
      phase.value = 'fail'
      hold = setTimeout(() => {
        phase.value = 'scan'
        busy.value = false
        void resume()
      }, 1600)
    }
    return
  }

  // ④ 其他任何码：静默继续（不提示、不弹窗、不留字），重新开相机接着扫
  lastFailText = ''
  void resume()
}

onMounted(() => { void resume() })
onUnmounted(() => {
  clearHold()
  clearAlbumTip()
  stop()
})
</script>

<template>
  <!-- 全屏相机：fixed inset:0 盖住整个视口（含底部 tabbar），z-index 高于现有最高层 80 -->
  <div class="nc-scan" @click="retry">
    <video ref="videoEl" class="nc-scan__video" playsinline muted></video>
    <!-- 从相册选择：不依赖相机，本地解码；按钮区域高度 >= 40px，无阴影/渐变 -->
    <div v-if="phase === 'scan'" class="nc-scan__album" @click.stop>
      <input ref="albumInput" class="nc-scan__file" type="file" accept="image/*" @change="onAlbumFile" />
      <p v-if="albumTip" class="nc-scan__album-tip" role="status">{{ albumTip }}</p>
      <button type="button" class="nc-scan__album-btn" :disabled="albumBusy" @click.stop="pickAlbum">
        {{ albumBusy ? '识别中…' : '从相册选择' }}
      </button>
    </div>

    <!-- 取景框：只有四角 + 一条扫描线，一个字都没有 -->
    <div v-if="phase === 'scan'" class="nc-scan__frame" aria-hidden="true">
      <span class="nc-scan__corner nc-scan__corner--tl"></span>
      <span class="nc-scan__corner nc-scan__corner--tr"></span>
      <span class="nc-scan__corner nc-scan__corner--bl"></span>
      <span class="nc-scan__corner nc-scan__corner--br"></span>
      <div v-if="lineVisible" class="nc-scan__line"></div>
    </div>

    <!-- 相机不可用：唯一允许的一行提示，点屏幕重试 -->
    <p v-if="state === 'denied'" class="nc-scan__err">{{ t('friend.scan.noCamera') }}</p>
    <p v-else-if="state === 'unsupported'" class="nc-scan__err">{{ t('friend.scan.unsupported') }}</p>
    <p v-else-if="state === 'failed'" class="nc-scan__err">{{ t('friend.scan.camFailed') }}</p>

    <!-- 好友请求已发出：对勾 + 一行字，1.2s 后自动返回 -->
    <div v-if="phase === 'ok'" class="nc-scan__done">
      <NcIcon name="check" :size="2" class="nc-scan__ico nc-scan__ico--ok" />
      <p class="nc-scan__tip">{{ t('friend.scan.sent') }}</p>
    </div>

    <!-- 码像名片但验签不过：一行字，1.6s 后自动回到取景继续扫 -->
    <div v-else-if="phase === 'fail'" class="nc-scan__done">
      <NcIcon name="x" :size="2" class="nc-scan__ico nc-scan__ico--err" />
      <p class="nc-scan__tip">{{ t('friend.scan.invalid') }}</p>
    </div>
  </div>
</template>

<style scoped>
/* 全屏铺满：脱离 .nc-shell__detail 的文档流，盖住 tabbar / 顶部栏。
   相机底色永远是黑的，与主题无关，所以这一层的文字统一用白色（不跟 --text 走）。 */
.nc-scan {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: #000;
  -webkit-tap-highlight-color: transparent;
}

.nc-scan__video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  background: #000;
}

/* 取景框：居中正方形，四角白色 3px 描边，无边框无底色 */
.nc-scan__frame {
  --scan-size: min(64vmin, 300px);
  position: relative;
  width: var(--scan-size);
  height: var(--scan-size);
}

.nc-scan__corner {
  position: absolute;
  width: 30px;
  height: 30px;
  border: 3px solid #fff;
  border-radius: 8px;
  opacity: .92;
}
.nc-scan__corner--tl { top: 0; left: 0; border-right: 0; border-bottom: 0; border-radius: 8px 0 0 0; }
.nc-scan__corner--tr { top: 0; right: 0; border-left: 0; border-bottom: 0; border-radius: 0 8px 0 0; }
.nc-scan__corner--bl { bottom: 0; left: 0; border-right: 0; border-top: 0; border-radius: 0 0 0 8px; }
.nc-scan__corner--br { bottom: 0; right: 0; border-left: 0; border-top: 0; border-radius: 0 0 8px 0; }

/* 扫描线：品牌色 + 微光，上下扫 */
.nc-scan__line {
  position: absolute;
  left: 8%;
  right: 8%;
  top: 8%;
  height: 2px;
  background: var(--primary);
  animation: nc-scan-sweep 2.2s ease-in-out infinite;
}
@keyframes nc-scan-sweep {
  0%, 100% { top: 8%; }
  50% { top: 90%; }
}
@media (prefers-reduced-motion: reduce) {
  .nc-scan__line { animation: none; top: 50%; }
}

/* 相机不可用：底部一行，白字 + 半透明压暗底，保证任何画面上都读得清 */
.nc-scan__err {
  position: absolute;
  left: 50%;
  bottom: calc(96px + var(--safe-bottom));
  transform: translateX(-50%);
  max-width: min(84vw, 420px);
  margin: 0;
  padding: 10px 16px;
  border-radius: 999px;
  background: rgba(0, 0, 0, .58);
  color: #fff;
  font-size: var(--font-sm);
  line-height: 1.4;
  text-align: center;
}

/* 结果层：压暗整屏，居中图标 + 一行字 */
.nc-scan__done {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  background: rgba(0, 0, 0, .66);
  animation: nc-scan-fade .16s ease-out;
}
@keyframes nc-scan-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
.nc-scan__ico { width: 72px; height: 72px; }
.nc-scan__ico--ok { color: var(--success); }
.nc-scan__ico--err { color: var(--danger); }

.nc-scan__tip {
  margin: 0;
  padding: 0 24px;
  color: #fff;
  font-size: var(--font-md);
  font-weight: 600;
  text-align: center;
}

/* 相册识码入口：底部居中药丸按钮，纯色半透明底 + 描边，不加阴影/渐变 */
.nc-scan__file { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.nc-scan__album {
  position: absolute;
  left: 50%;
  bottom: calc(30px + var(--safe-bottom));
  z-index: 3;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.nc-scan__album-btn {
  min-width: 132px;
  height: 44px;
  padding: 0 20px;
  border: 1px solid rgba(255, 255, 255, .62);
  border-radius: 999px;
  background: rgba(0, 0, 0, .46);
  color: #fff;
  font-size: var(--font-sm);
  font-weight: 500;
  line-height: 1;
  -webkit-tap-highlight-color: transparent;
}
.nc-scan__album-btn:disabled { opacity: .6; }
.nc-scan__album-tip {
  margin: 0;
  padding: 8px 14px;
  border-radius: 999px;
  background: rgba(0, 0, 0, .62);
  color: #fff;
  font-size: var(--font-sm);
  line-height: 1.4;
  white-space: nowrap;
}

.nc-scan-view { background: #000; color: #fff; }

/* 批次2视觉接线 */</style>
