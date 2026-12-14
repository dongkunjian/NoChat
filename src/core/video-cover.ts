// 视频首帧封面：本地截一帧 JPEG 缩略图，供圈子视频卡当 poster。
//
// 约束：
//   · 跨域视频必须带 crossOrigin=anonymous；对方没给 CORS 头时浏览器会拒绝读像素，
//     这里一律返回空串，让卡片继续显示原来的深色块，绝不伪造封面。
//   · 超时、解码失败、canvas 被污染都按失败处理（返回空串，不抛错），不能影响视频播放。
//   · 同一 src 只截一次：内存 Map 挡当前会话的重复请求，KV 挡刷新后的重复截帧。
import { getKV, setKV } from './db'

export interface CaptureVideoCoverOptions {
  /** 整段截帧（加载元数据 + seek + 绘制）的超时，默认 6s。 */
  timeoutMs?: number
}

const DEFAULT_TIMEOUT_MS = 6000
const MAX_WIDTH = 480
const JPEG_QUALITY = 0.7
const CACHE_PREFIX = 'video:covers:'
const MEM_LIMIT = 200

const memCache = new Map<string, string>()
const inFlight = new Map<string, Promise<string>>()

/** 缓存 key：`video:covers:` + src 的 32 位 FNV-1a 哈希（不把长 URL 直接塞进 key）。 */
export function videoCoverCacheKey(src: string): string {
  const text = String(src || '').trim()
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return CACHE_PREFIX + hash.toString(16).padStart(8, '0')
}

function remember(key: string, cover: string) {
  if (!cover) return
  if (memCache.size >= MEM_LIMIT) {
    const first = memCache.keys().next().value
    if (first) memCache.delete(first)
  }
  memCache.set(key, cover)
}

/** 只有稳定的远端地址才写 KV；blob: 刷新后就失效，存了反而会拿到过期封面。 */
function persistable(src: string): boolean {
  return /^https?:\/\//i.test(src)
}

async function readCached(key: string): Promise<string> {
  try {
    const value = await getKV<string>(key)
    return typeof value === 'string' && value.startsWith('data:image/') ? value : ''
  } catch {
    return ''
  }
}

/**
 * 截取视频首帧封面。
 * @returns jpeg dataURL；超时 / 跨域 / CORS / 无视频数据时返回空串，永不抛错。
 */
export async function captureVideoCover(
  src: string,
  opts: CaptureVideoCoverOptions = {}
): Promise<string> {
  const clean = String(src || '').trim()
  if (!clean) return ''

  const key = videoCoverCacheKey(clean)
  const hit = memCache.get(key)
  if (hit) return hit

  const running = inFlight.get(key)
  if (running) return running

  const timeoutMs = Math.max(1, Number(opts.timeoutMs) || DEFAULT_TIMEOUT_MS)
  const task = (async () => {
    const cached = await readCached(key)
    if (cached) {
      remember(key, cached)
      return cached
    }

    const cover = await captureFromVideo(clean, timeoutMs)
    if (cover) {
      remember(key, cover)
      if (persistable(clean)) {
        // 缓存失败不影响返回，更不影响播放。
        void setKV(key, cover).catch(() => { /* 存不下就只留内存 */ })
      }
    }
    return cover
  })().finally(() => { inFlight.delete(key) })

  inFlight.set(key, task)
  return task
}

function captureFromVideo(src: string, timeoutMs: number): Promise<string> {
  return new Promise(resolve => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    let video: HTMLVideoElement | null = null

    const cleanup = () => {
      if (timer) { clearTimeout(timer); timer = null }
      if (!video) return
      try { video.pause() } catch { /* 已卸载 */ }
      try { video.removeAttribute('src') } catch { /* 已卸载 */ }
      try { video.load() } catch { /* 已卸载 */ }
      try { video.remove() } catch { /* 未插入 DOM 或已卸载 */ }
      video = null
    }

    const finish = (cover: string) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(cover)
    }

    try {
      if (typeof document === 'undefined') { resolve(''); return }
      video = document.createElement('video')
      video.muted = true
      video.playsInline = true
      video.preload = 'auto'
      video.crossOrigin = 'anonymous'
      video.setAttribute('playsinline', '')
      video.setAttribute('aria-hidden', 'true')
      video.style.position = 'fixed'
      video.style.left = '-10000px'
      video.style.top = '0'
      video.style.width = '1px'
      video.style.height = '1px'
      video.style.opacity = '0'
      video.style.pointerEvents = 'none'

      const draw = () => {
        if (settled || !video) return
        try {
          const vw = video.videoWidth
          const vh = video.videoHeight
          if (!vw || !vh) { finish(''); return }
          const scale = Math.min(1, MAX_WIDTH / vw)
          const w = Math.max(1, Math.round(vw * scale))
          const h = Math.max(1, Math.round(vh * scale))
          const canvas = document.createElement('canvas')
          canvas.width = w
          canvas.height = h
          const ctx = canvas.getContext('2d')
          if (!ctx) { finish(''); return }
          ctx.drawImage(video, 0, 0, w, h)
          const url = canvas.toDataURL('image/jpeg', JPEG_QUALITY)
          finish(url.startsWith('data:image/jpeg') ? url : '')
        } catch {
          // 跨域污染 canvas / 解码失败：返回空串，卡片保留深色块。
          finish('')
        }
      }

      const onMeta = () => {
        if (!video) return
        try {
          const duration = Number(video.duration)
          // metadata 后 seek 到 0.1s；极短视频退到 0，避免 seek 越界。
          video.currentTime = Number.isFinite(duration) && duration > 0
            ? Math.min(0.1, Math.max(0, duration - 0.01))
            : 0
        } catch {
          draw()
        }
        // 某些浏览器对 currentTime=0 不派发 seeked，留一个短兜底。
        setTimeout(draw, 350)
      }

      video.addEventListener('loadedmetadata', onMeta)
      video.addEventListener('seeked', draw)
      video.addEventListener('error', () => finish(''))

      timer = setTimeout(() => finish(''), timeoutMs)
      video.src = src
      try { video.load() } catch { /* 部分环境不支持手动 load */ }
      if (document.body) document.body.appendChild(video)
    } catch {
      finish('')
    }
  })
}


