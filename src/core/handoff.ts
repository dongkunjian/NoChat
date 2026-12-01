// 多设备身份交接（新设备发起 → 老设备扫码批准）。
// 铁律：身份 = 12 词恢复码，绝不明文上网。
//
// 流程：
//  1) 新设备（没有身份）点「从老设备迁移」→ createClaim()：
//     内存里生成一次性 X25519 密钥对（不落盘、不当身份）+ 随机 sessionId。
//     二维码内容 = 当前站点/#/claim?s=<sessionId>&x=<临时xPub>（不含任何身份信息）。
//     同时通过 relay 持续订阅 #claim=<sessionId> 等待批准。
//  2) 老设备（有身份）用浏览器扫码 → 打开 /claim 页 → 用户确认 →
//     approveHandoff()：用新设备临时 xPub 加密 12 词，发 IDENTITY_HANDOFF 事件
//     （标签带 claim=sessionId；content 是密文，中继看不到内容）。
//  3) 新设备收到事件 → 用内存里的临时 xPriv 解密 → restoreFromPhrase → 恢复通讯录。
//
// 安全边界：
//  - 二维码泄露了也只能让对方「请求批准」，拿不到身份；批准权永远在老设备手里。
//  - 中继只见密文与随机 session 标签。
//  - 临时密钥只在当前页面内存，关页即失效；session 一次性（拿到即停止订阅）。
import { toHex, fromHex, toB64, fromB64 } from './crypto'
import { buildSignedEvent } from './events'
import { EVENT_KIND } from './types'
import type { WireEvent } from './types'
import { relay } from './relay'

const enc = new TextEncoder()
const dec = new TextDecoder()

export interface HandoffClaim {
  sessionId: string
  xPubHex: string       // 给老设备加密用的临时公钥
  xSeedHex: string      // 新设备本地解密用的临时私钥种子（只在内存）
  url: string           // 二维码内容
}

function b64urlNoPad(b: ArrayBuffer | Uint8Array): string {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b)
  return toB64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function b64urlToBuf(s: string): ArrayBuffer {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/')
  const u = fromB64(b64)
  return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer
}

function currentBase(): string {
  const href = (typeof window !== 'undefined' && window.location)
    ? window.location.href.split('#')[0].split('?')[0] : 'https://dongkunjian.github.io/NoChat/'
  return href.replace(/\/$/, '')
}

// 新设备：生成一次性密钥对与扫码地址。
export async function createClaim(baseUrl?: string): Promise<HandoffClaim> {
  const kp = await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']) as CryptoKeyPair
  const pubRaw = await crypto.subtle.exportKey('raw', kp.publicKey)
  const privRaw = await crypto.subtle.exportKey('pkcs8', kp.privateKey)
  // pkcs8 X25519 私钥末尾 32 字节就是私钥种子
  const pkcs8 = new Uint8Array(privRaw)
  const xSeedHex = toHex(pkcs8.slice(pkcs8.length - 32))
  const sessionId = toHex(crypto.getRandomValues(new Uint8Array(16)))
  const xPubHex = toHex(pubRaw)
  const base = (baseUrl || currentBase()).replace(/\/$/, '')
  const url = `${base}/#/claim?s=${sessionId}&x=${b64urlNoPad(fromHex(xPubHex))}`
  return { sessionId, xPubHex, xSeedHex, url }
}

// 老设备：用新设备临时公钥加密 12 词恢复码并发布交接事件。
// edSeedHex/edPubHex 是老设备自己的身份，用来给事件签名（证明是签名者发的）。
export async function approveHandoff(
  sessionId: string,
  newXPubB64url: string,
  phrase: string,
  edSeedHex: string,
  edPubHex: string
): Promise<boolean> {
  const xPubHex = toHex(fromB64(newXPubB64url.replace(/-/g, '+').replace(/_/g, '/')))
  const eph = await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']) as CryptoKeyPair
  const ephPubRaw = await crypto.subtle.exportKey('raw', eph.publicKey)
  const peer = await crypto.subtle.importKey('raw', fromHex(xPubHex) as BufferSource, { name: 'X25519' }, false, [])
  const shared = await crypto.subtle.deriveBits({ name: 'X25519', public: peer }, eph.privateKey, 256)
  const key = await crypto.subtle.importKey('raw', shared, { name: 'AES-GCM' }, false, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(phrase.trim()))
  const content = `${toB64(ephPubRaw)}:${toB64(iv)}:${toB64(cipher)}`
  const ev = await buildSignedEvent(edSeedHex, edPubHex, EVENT_KIND.IDENTITY_HANDOFF,
    [['claim', sessionId], ['v', '1']], content)
  // 等中继连上再发，最多 8 秒（国内慢网络给足时间）
  for (let i = 0; i < 40 && !relay.hasConnection(); i++) await new Promise(r => setTimeout(r, 200))
  return relay.publish(ev)
}

// 新设备：订阅等待老设备批准。拿到后用临时私钥解密恢复码，返回明文 12 词。
// 返回 cancel() 供离开页面时停止订阅。
export function waitForHandoff(
  sessionId: string,
  xSeedHex: string,
  onPhrase: (phrase: string, fromPub: string) => void,
  ttlMs = 120000
): () => void {
  let done = false
  const pkcs8 = new Uint8Array([0x30,0x2e,0x02,0x01,0x00,0x30,0x05,0x06,0x03,0x2b,0x65,0x6e,0x04,0x22,0x04,0x20, ...fromHex(xSeedHex)])
  let xPriv: CryptoKey | null = null
  crypto.subtle.importKey('pkcs8', pkcs8.buffer as BufferSource, { name: 'X25519' }, false, ['deriveBits'])
    .then(k => { xPriv = k }).catch(() => {})

  const off = relay.onEvent(async (ev: WireEvent) => {
    if (done || ev.kind !== EVENT_KIND.IDENTITY_HANDOFF) return
    if (!ev.tags.some(t => t[0] === 'claim' && t[1] === sessionId)) return
    if (!xPriv) return
    try {
      const [ephB64, ivB64, cipherB64] = ev.content.split(':')
      if (!ephB64 || !ivB64 || !cipherB64) return
      const eph = await crypto.subtle.importKey('raw', fromB64(ephB64) as BufferSource, { name: 'X25519' }, false, [])
      const shared = await crypto.subtle.deriveBits({ name: 'X25519', public: eph }, xPriv, 256)
      const key = await crypto.subtle.importKey('raw', shared, { name: 'AES-GCM' }, false, ['decrypt'])
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromB64(ivB64) as BufferSource }, key, fromB64(cipherB64) as BufferSource)
      const phrase = dec.decode(plain).trim()
      if (phrase.split(/\s+/).filter(Boolean).length !== 12) return
      done = true
      clearTimeout(timer)
      cancel()
      onPhrase(phrase, ev.pub)
    } catch { /* 不是发给我的密文，忽略 */ }
  })

  // 持续订阅这个 session（relay 的 REQ 用 #claim 标签过滤，减少无关流量）。
  const subId = `nochat-claim-${sessionId.slice(0, 8)}`
  const since = Math.floor(Date.now() / 1000) - 300
  const sendReq = () => relay.openTaggedSubscription('claim', sessionId, subId, since)
  sendReq()
  const reqRetry = setInterval(sendReq, 1500)

  const timer = setTimeout(() => { done = true; cancel() }, ttlMs)
  function cancel() {
    clearInterval(reqRetry)
    clearTimeout(timer)
    off()
    relay.closeSubscription(subId)
  }
  return cancel
}
