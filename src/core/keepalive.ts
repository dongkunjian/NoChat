// 处处保活（05 规格 §3.2）：KEEPALIVE=1033，前台 5 分钟 / 后台 30 分钟。
// 心跳只携带"我持有什么"的加盐 bloom 摘要，不泄露内容；给自己加密，中继只见密文。
//
// 删除铁律：本模块不删除任何数据；心跳只发布事件，halt 只停定时器。
import { getIdentity, listContacts, listGroups, listMessages, listRelays } from './db'
import { encryptFor, sha256Hex, fromB64 } from './crypto'
import { buildSignedEvent } from './events'
import type { WireEvent } from './types'
import {
  DIST_EVENT_KIND, KEEPALIVE_FOREGROUND_MS, KEEPALIVE_BACKGROUND_MS,
  KEEPALIVE_EVENT_MAX_BYTES, tag
} from './distributed-constants'
export { KEEPALIVE_EVENT_MAX_BYTES }
import { relay } from './relay'

type Timer = ReturnType<typeof setTimeout>
let timer: Timer | null = null
let running = false
let background = false

/** 256 位 bloom：对 contentHash 做 HMAC-SHA256(salt, hash) 后置位；salt 每次随机，不可跨事件关联。 */
export interface HaveDigest {
  count: number
  bloom: string   // base64url(32B)
  salt: string    // base64url(8B)
}

function toB64url(u: Uint8Array): string {
  return btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function fromB64url(s: string): Uint8Array {
  return fromB64(s.replace(/-/g, '+').replace(/_/g, '/'))
}

export async function buildHaveDigest(contentHashes: string[], salt = crypto.getRandomValues(new Uint8Array(8))): Promise<HaveDigest> {
  const bits = new Uint8Array(32)
  const key = await crypto.subtle.importKey('raw', salt.slice().buffer as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  for (const h of contentHashes) {
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(h)))
    for (const byte of sig.slice(0, 4)) bits[byte >>> 3] |= 1 << (byte & 7)
  }
  return { count: contentHashes.length, bloom: toB64url(bits), salt: toB64url(salt) }
}

/** 构造一条 KEEPALIVE 事件（不发送，供单测断言尺寸/标签）。 */
export async function buildKeepaliveEvent(
  id: { edSeedHex: string; edPubHex: string; xPubHex: string },
  device: string, uptimeSec: number, have: HaveDigest
): Promise<WireEvent> {
  const content = await encryptFor(id.xPubHex, JSON.stringify({
    v: 1, device, uptimeSec, have
  }))
  return buildSignedEvent(id.edSeedHex, id.edPubHex, DIST_EVENT_KIND.KEEPALIVE,
    [['o', id.edPubHex], ['v', '1'], ['n', toB64url(crypto.getRandomValues(new Uint8Array(16)))],
     ['t', String(Math.floor(Date.now() / 1000))], ['r', 'relay']], content)
}

async function localContentHashes(): Promise<string[]> {
  const out: string[] = []
  for (const c of await listContacts()) out.push(c.pubkey)
  for (const g of await listGroups()) out.push(g.id)
  for (const a of await listRelays()) out.push(a.url)
  return out
}

async function tick(): Promise<void> {
  const id = await getIdentity()
  if (!id || !relay.hasConnection()) return
  const device = await (await import('./sync')).myDeviceId()
  const have = await buildHaveDigest(await localContentHashes())
  const ev = await buildKeepaliveEvent(id, device, Math.floor(performance.now() / 1000), have)
  if (new TextEncoder().encode(JSON.stringify(ev)).byteLength > KEEPALIVE_EVENT_MAX_BYTES) return
  relay.publish(ev)
}

/** 启动心跳：前台 5 min / 后台 30 min；页面隐藏/锁屏时切后台频率（不删除任何数据）。 */
export function startKeepalive(opts: { background?: boolean; sendImmediately?: boolean } = {}): void {
  stopKeepalive()
  running = true
  background = opts.background ?? (typeof document !== 'undefined' && document.hidden)
  const period = background ? KEEPALIVE_BACKGROUND_MS : KEEPALIVE_FOREGROUND_MS
  if (opts.sendImmediately) void tick()
  timer = setInterval(() => { void tick() }, period)
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility)
  }
}

function onVisibility(): void {
  if (!running) return
  const nowBackground = document.hidden
  if (nowBackground === background) return
  background = nowBackground
  if (timer) clearInterval(timer)
  timer = setInterval(() => { void tick() }, background ? KEEPALIVE_BACKGROUND_MS : KEEPALIVE_FOREGROUND_MS)
  void tick() // 网络/前后台切换立即补发一次
}

/** 停止心跳（只停定时器，不清数据）。 */
export function stopKeepalive(): void {
  running = false
  if (timer) { clearInterval(timer); timer = null }
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
}

/** §3.3 可找回度 R = 1 - Π(1-p_i)，只做如实告知，不产生任何承诺。 */
export async function keepaliveScore(): Promise<{ r: number; level: 'high' | 'mid' | 'low' | 'unknown'; detail: Record<string, number> }> {
  const relays = await listRelays()
  const id = await getIdentity()
  const onlineRelays = relays.filter(r => r.enabled).length
  const detail: Record<string, number> = {
    p_author: id ? 1 : 0,
    p_self_device: 0.90,
    p_guardian: 0,
    p_relay: onlineRelays > 0 ? 0.40 : 0.05,
    p_cache: 0
  }
  const r = 1 - Object.values(detail).reduce((acc, p) => acc * (1 - p), 1)
  const level = !id || onlineRelays === 0 ? 'unknown' : r >= 0.9 ? 'high' : r >= 0.5 ? 'mid' : 'low'
  return { r, level, detail }
}

/** 解析心跳里的 bloom（给恢复时挑"最可能持有我数据"的节点用）。 */
export function bloomHit(have: HaveDigest, contentHash: string, digest = buildHaveDigest): Promise<boolean> {
  const saltBytes = fromB64url(have.salt)
  return digest([contentHash], new Uint8Array(saltBytes.buffer.slice(saltBytes.byteOffset, saltBytes.byteOffset + saltBytes.byteLength) as ArrayBuffer))
    .then(d => d.bloom === have.bloom)
}

/** 事件是否为本模块心跳（供 app.ts 分发用）。 */
export function isKeepalive(ev: WireEvent): boolean {
  return ev.kind === DIST_EVENT_KIND.KEEPALIVE && tag(ev.tags, 'v') === '1'
}
