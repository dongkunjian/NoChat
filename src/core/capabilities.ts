// 低版本 iOS 兼容 · 特性检测总入口（一次性探测，结果缓存，全端复用）。
//
// 背景（2026-12-12 老板指令：低版本 iOS "不支持" 必须修）：
//  · WebCrypto X25519 / Ed25519 在 iOS Safari 17 才可用（HKDF deriveBits 也有坑）；
//  · crypto.randomUUID() iOS 15.4 才有；
//  · BarcodeDetector iOS Safari 全系没有；
//  · Object.fromEntries iOS 12 没有；可选链 ?. 是 iOS 13.4+。
// 原则：**探测能力，不拒绝启动** —— 缺原生就用纯 JS 回退，界面文案只做个别特性兜底。
//
// 探测一律 try/catch（旧 Safari 上某些 API 是"存在但调用即抛"）。
// 仅在浏览器环境跑一次 DOM/crypto 探测；Node（vitest node 环境）下视 subtle
// 为可用（@noble 回退路径由 handoff 的逐次 try/catch 保证，测试可强制 noble）。

export interface Caps {
  /** crypto.subtle 是否存在（AES-GCM / SHA-256 依赖它） */
  subtle: boolean
  /** WebCrypto 原生 X25519（generateKey+deriveBits）可用；iOS Safari 17+ */
  subtleX25519: boolean
  /** WebCrypto 原生 HKDF deriveBits 可用 */
  subtleHkdf: boolean
  /** BarcodeDetector 存在；iOS 全系没有 → 扫码走 jsQR 回退 */
  barcodeDetector: boolean
  /** getUserMedia 可用（无此 API 相机确实开不了，UI 才给"不支持"文案） */
  getUserMedia: boolean
  /** Notification API 存在 */
  notification: boolean
  /** indexedDB 可用 */
  indexedDB: boolean
  /** crypto.randomUUID 可用；iOS 15.4- 无 → 走 randomUuid() 回退 */
  randomUUID: boolean
  /** Object.fromEntries 可用；iOS 12 无 */
  fromEntries: boolean
  /** 真·浏览器环境（有 window） */
  browser: boolean
}

function detectSubtle(): boolean {
  try { return typeof crypto !== 'undefined' && !!crypto.subtle } catch { return false }
}

/**
 * 探测 WebCrypto 原生算法：只做同步调用探测 —— iOS 15.7 的 generateKey/importKey
 * 会**同步**抛 NotSupportedError（捕到即判不可用）；支持的端返回 Promise（视为可用）。
 * Promise 若真异步失败，由调用方（handoff.ts）逐次 try/catch 兜底，不影响正确性。
 */
function probeAlgo(algo: 'X25519' | 'HKDF'): boolean {
  try {
    if (!detectSubtle()) return false
    const subtle = crypto.subtle
    let p: unknown
    if (algo === 'X25519') {
      p = subtle.generateKey({ name: 'X25519' }, true, ['deriveBits'])
    } else {
      p = subtle.importKey('raw', new Uint8Array(32) as BufferSource, 'HKDF', false, ['deriveBits'])
    }
    // thenable = 支持；顺手挂一个静默 catch，避免极端环境的异步 rejection 变 unhandled
    if (p && typeof (p as { then?: unknown }).then === 'function') {
      void Promise.resolve(p).catch(() => {})
      return true
    }
    return false
  } catch {
    return false
  }
}

function detect(): Caps {
  const browser = typeof window !== 'undefined' && typeof document !== 'undefined'
  let subtle = false
  let subtleX25519 = false
  let subtleHkdf = false
  let randomUUID = false
  if (detectSubtle()) {
    subtle = true
    // Node 的 WebCrypto（vitest 环境）支持 X25519/HKDF：真跑一次最小流程
    subtleX25519 = probeAlgo('X25519')
    subtleHkdf = probeAlgo('HKDF')
  }
  try { randomUUID = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' } catch { randomUUID = false }
  let barcodeDetector = false
  try { barcodeDetector = typeof (globalThis as Record<string, unknown>).BarcodeDetector === 'function' } catch { barcodeDetector = false }
  let getUserMedia = false
  try {
    getUserMedia = !!navigator?.mediaDevices?.getUserMedia
  } catch { getUserMedia = false }
  let notification = false
  try { notification = typeof Notification !== 'undefined' } catch { notification = false }
  let indexedDB = false
  try { indexedDB = typeof indexedDB !== 'undefined' } catch { indexedDB = false }
  let fromEntries = false
  try { fromEntries = typeof Object.fromEntries === 'function' } catch { fromEntries = false }
  return { subtle, subtleX25519, subtleHkdf, barcodeDetector, getUserMedia, notification, indexedDB, randomUUID, fromEntries, browser }
}

// 惰性探测并缓存：模块加载时不碰任何 window/crypto（worker/SSO/测试都安全）。
let cached: Caps | null = null

export function caps(): Caps {
  if (!cached) cached = detect()
  return cached
}

/** 仅供单测：重置缓存（下次 caps() 重新探测）。生产代码不要调用。 */
export function resetCapsForTest(): void {
  cached = null
}

/** 仅供单测：直接注入探测结果（改 handoff 分派路径用）。 */
export function setCapsForTest(patch: Partial<Caps>): void {
  cached = { ...caps(), ...patch }
}

/**
 * 生成 UUID：优先 crypto.randomUUID（iOS 15.4+），否则 RFC4122 v4 兜底。
 * 全端格式一致（36 字符带连字符），可在被测环境逐字节对照。
 */
export function randomUuid(): string {
  try {
    if (caps().randomUUID) return crypto.randomUUID()
  } catch { /* 探测通过但调用失败 → 走兜底 */ }
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40 // version 4
  b[8] = (b[8] & 0x3f) | 0x80 // variant 10
  const h = Array.from(b).map(x => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** 等价 Object.fromEntries（iOS 12 无此 API）。 */
export function entriesToRecord<K extends string | number, V>(entries: ReadonlyArray<readonly [K, V]>): Record<K, V> {
  try {
    if (caps().fromEntries) return Object.fromEntries(entries as any) as Record<K, V>
  } catch { /* 走兜底 */ }
  const out = {} as Record<K, V>
  for (const [k, v] of entries) out[k] = v
  return out
}
