// WebCrypto 密码学封装（Ed25519/X25519 走纯 ES5 实现，HKDF 走 WebCrypto HMAC）。
// 身份种子(12B) --HKDF--> edSeed(32B) + xSeed(32B)
//   Ed25519: 签名 + 身份 ID（edPub）
//   X25519 : 密钥协商（xPub 随签名资料发布）
// 消息加密：临时 X25519 + 接收方长期 xPub --> AES-GCM（前向保密）
// 私钥/种子只在本模块与 IndexedDB 流转，绝不出设备。
//
// 2026-12-12 真机修复：iOS 15.7 Safari 的 WebCrypto 不支持 Ed25519/X25519，
// importKey 直接抛 NotSupportedError: The operation is not supported，
// 导致点「打开 NoChat」创建身份失败（老板 iPhone 15.7.3 真机反馈）。
//
// 2026-12-13 iOS 12/13 修复：@noble/curves v2 在模块顶层用 BigInt(...) 初始化常量，
// 老 Safari 一解析就 ReferenceError 白屏。改用两处自带实现：
//   · Ed25519/X25519 → core/curve-es5.ts（tweetnacl，纯 ES5、无 BigInt，字节级一致）
//   · HKDF-SHA256    → core/hkdf.ts（只依赖 WebCrypto HMAC-SHA256，iOS 11+ 可用）
// AES-GCM / SHA-256 仍用 WebCrypto（iOS 12 支持）。
// 与旧 noble 产物逐字节一致：crypto-noble.test.ts / handoff-crypto.test.ts 是硬基线。

import { ed25519PublicKey, ed25519Sign, ed25519Verify, x25519PublicKey, x25519SharedSecret } from './curve-es5'
import { hkdfSha256 } from './hkdf'

const enc = new TextEncoder()
const dec = new TextDecoder()

export function toHex(buf: ArrayBuffer | Uint8Array): string {
  return Array.from(new Uint8Array(buf instanceof Uint8Array ? buf : buf)).map(b => b.toString(16).padStart(2, '0')).join('')
}
export function fromHex(hex: string): Uint8Array {
  const m = hex.match(/.{2}/g) || []
  return new Uint8Array(m.map(h => parseInt(h, 16)))
}
/** X25519 共享密钥：复用纯 ES5 后端，避免重新引入老 iOS 不支持的 WebCrypto X25519。 */
export async function deriveSharedKey(xSeedHex: string, peerXPubHex: string): Promise<Uint8Array> {
  if (!/^[0-9a-fA-F]{64}$/.test(xSeedHex) || !/^[0-9a-fA-F]{64}$/.test(peerXPubHex)) {
    throw new Error('x25519 key must be 32-byte hex')
  }
  const shared = x25519SharedSecret(fromHex(xSeedHex), fromHex(peerXPubHex))
  if (shared.length !== 32 || shared.every(b => b === 0)) throw new Error('invalid x25519 shared secret')
  return shared
}

/** SHA-256 摘要（hex）。用于种子完整性校验，不用于口令派生。 */
export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const buf = typeof data === 'string' ? enc.encode(data) : data as BufferSource
  return toHex(await crypto.subtle.digest('SHA-256', buf))
}
export function toB64(buf: ArrayBuffer | Uint8Array): string {
  let s = ''
  new Uint8Array(buf instanceof Uint8Array ? buf : buf).forEach(b => s += String.fromCharCode(b))
  return btoa(s)
}
export function fromB64(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0))
}

// HKDF-SHA256：与原来 WebCrypto deriveBits(hash:'SHA-256',salt:'nochat-identity-v1')
// 完全等价。len 单位是字节。返回 Promise（WebCrypto HMAC 异步）。
function hkdf(seed: Uint8Array, info: string, len = 32): Promise<Uint8Array> {
  return hkdfSha256(seed, enc.encode('nochat-identity-v1'), enc.encode(info), len)
}

export type { IdentityKeys } from './types'
import type { IdentityKeys } from './types'

export async function deriveIdentity(seed: Uint8Array): Promise<IdentityKeys> {
  if (seed.length !== 12) throw new Error('seed must be 12 bytes')
  const edSeed = await hkdf(seed, 'ed25519', 32)
  const xSeed = await hkdf(seed, 'x25519', 32)
  const edPub = ed25519PublicKey(edSeed)
  const xPub = x25519PublicKey(xSeed)
  return {
    seedHex: toHex(seed),
    edSeedHex: toHex(edSeed),
    xSeedHex: toHex(xSeed),
    edPubHex: toHex(edPub),
    xPubHex: toHex(xPub)
  }
}

// 从任意 32B Ed25519 私钥种子导出公钥（设备控制权这类独立密钥用）。
export async function pubFromEdSeed(edSeedHex: string): Promise<string> {
  return toHex(ed25519PublicKey(fromHex(edSeedHex)))
}

export async function sign(edSeedHex: string, data: string): Promise<string> {
  return toHex(ed25519Sign(enc.encode(data), fromHex(edSeedHex)))
}

function b64urlToHex(b64url: string): string {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/')
  return toHex(fromB64(b64))
}
function b64urlFromHex(hex: string): string {
  return toB64(fromHex(hex)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function verify(edPubHex: string, sigHex: string, data: string): Promise<boolean> {
  try {
    // 与 WebCrypto Ed25519 的严格校验行为一致（拒绝非规范签名 / S+L 变造）。
    return ed25519Verify(fromHex(sigHex), enc.encode(data), fromHex(edPubHex))
  } catch {
    return false
  }
}

// content = b64(临时xPub) : b64(iv) : b64(cipher)
export async function encryptFor(peerXPubHex: string, plaintext: string): Promise<string> {
  const ephPriv = crypto.getRandomValues(new Uint8Array(32))
  const ephPubRaw = x25519PublicKey(ephPriv)
  const shared = x25519SharedSecret(ephPriv, fromHex(peerXPubHex))
  const key = await crypto.subtle.importKey('raw', shared as BufferSource, { name: 'AES-GCM' }, false, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plaintext))
  return `${toB64(ephPubRaw)}:${toB64(iv)}:${toB64(cipher)}`
}

export async function decryptFrom(xSeedHex: string, content: string): Promise<string> {
  const [ephB64, ivB64, cipherB64] = content.split(':')
  if (!ephB64 || !ivB64 || !cipherB64) throw new Error('bad ciphertext envelope')
  const shared = x25519SharedSecret(fromHex(xSeedHex), fromB64(ephB64))
  const key = await crypto.subtle.importKey('raw', shared as BufferSource, { name: 'AES-GCM' }, false, ['decrypt'])
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(ivB64) as BufferSource }, key, fromB64(cipherB64) as BufferSource)
  return dec.decode(plain)
}

// 群聊对称密钥
export function makeGroupKey(): string { return toB64(crypto.getRandomValues(new Uint8Array(32))) }
export async function encryptSym(keyB64: string, plaintext: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', fromB64(keyB64) as BufferSource, { name: 'AES-GCM' }, false, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plaintext))
  return `${toB64(iv)}:${toB64(cipher)}`
}
export async function decryptSym(keyB64: string, content: string): Promise<string> {
  const [ivB64, cipherB64] = content.split(':')
  const key = await crypto.subtle.importKey('raw', fromB64(keyB64) as BufferSource, { name: 'AES-GCM' }, false, ['decrypt'])
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(ivB64) as BufferSource }, key, fromB64(cipherB64) as BufferSource)
  return dec.decode(plain)
}
