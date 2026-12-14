// WebCrypto 密码学封装。
// 身份种子(12B) --HKDF--> edSeed(32B) + xSeed(32B)
//   签名 + 身份 ID（edPub）: secp256k1 Schnorr（BIP340，x-only 32B 公钥）
//   X25519 : 密钥协商（xPub 随签名资料发布），纯 ES5 实现（core/curve-es5.ts）
// 消息加密：临时 X25519 + 接收方长期 xPub --> AES-GCM（前向保密）
// 私钥/种子只在本模块与 IndexedDB 流转，绝不出设备。
//
// 2026-12-15 架构修复（P0）：公网 Nostr 中继只认 NIP-01 —— secp256k1 BIP340 签名 + `pubkey` 字段。
// 我们原来用 Ed25519 签名（字段还叫 pub），线上实证被所有主网中继 OK false 拒收
// （取证：f-nochat/outputs/P0-传输层不兼容-取证与整改方案-20261215.md）。
// 现在签名曲线换成 secp256k1：事件 id 仍 = sha256([0,pubkey,created_at,kind,tags,content])，
// 签名针对这条 32B id（NIP-01 原样），所以公网中继可以验证通过。
// 代价：@noble/curves 需要 BigInt → 运行门槛 iOS 14+ / 现代浏览器；iOS 12/13 由 boot-guard 提示系统过旧（不再白屏）。
// 字段名 edSeedHex/edPubHex 是历史命名（沿用以免牵动 700 个用例与本地数据），实际是 secp256k1 私钥种子/x-only 公钥。
//
// 2026-12-12 真机修复：iOS 15.7 Safari 的 WebCrypto 不支持 Ed25519/X25519，改纯 JS 实现（保留）。
// 2026-12-13 iOS 12/13 修复：@noble/curves v2 在模块顶层用 BigInt(...) 初始化常量 → 当时把 Ed25519/X25519 换
// 成 core/curve-es5.ts（tweetnacl，纯 ES5）。2026-12-15 签名改回 noble 的 secp256k1（需 BigInt），
// X25519/HKDF 仍走 curve-es5 + hkdf.ts，AES-GCM / SHA-256 仍用 WebCrypto。

import { schnorr } from '@noble/curves/secp256k1.js'
import { sha256 as nobleSha256 } from '@noble/hashes/sha2.js'
import { x25519PublicKey, x25519SharedSecret } from './curve-es5'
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

// secp256k1 群阶 n（十六进制，定长 64 位小写）。私钥必须是 [1, n-1] 的标量。
// 定长 hex 的字典序 = 数值序，直接用字符串比较，不引入 BigInt 字面量。
const SECP_N_HEX = 'fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141'
function secpScalar(seedBytes: Uint8Array): Uint8Array {
  const h = toHex(seedBytes)
  // 概率 ~2^-128 落到区间外：退回 sha256(种子 || 0x01) 再取，保证任何 seed 都能建身份
  if (h === '00'.repeat(32) || h >= SECP_N_HEX) return nobleSha256(new Uint8Array([...seedBytes, 1]))
  return seedBytes
}

export async function deriveIdentity(seed: Uint8Array): Promise<IdentityKeys> {
  if (seed.length !== 12) throw new Error('seed must be 12 bytes')
  // info 串沿用 'ed25519'：12 词 → 32B 私钥种子的派生结果与历史版本保持不变（x25519 侧也依赖同一份 seed 派生规则）
  const edSeed = secpScalar(await hkdf(seed, 'ed25519', 32))
  const xSeed = await hkdf(seed, 'x25519', 32)
  const edPub = schnorr.getPublicKey(edSeed)   // x-only 32B，NIP-01 的 pubkey 就是它
  const xPub = x25519PublicKey(xSeed)
  return {
    seedHex: toHex(seed),
    edSeedHex: toHex(edSeed),
    xSeedHex: toHex(xSeed),
    edPubHex: toHex(edPub),
    xPubHex: toHex(xPub)
  }
}

// 从任意 32B 私钥种子导出 x-only 公钥（设备控制权这类独立密钥用）。
export async function pubFromEdSeed(edSeedHex: string): Promise<string> {
  return toHex(schnorr.getPublicKey(secpScalar(fromHex(edSeedHex))))
}

// 签名消息：64 位 hex（= 事件 id，NIP-01 要求签 32B id 本身）按字节签；
// 其余（资料规范串 / 设备控制串等非事件载荷）先 sha256 成 32B 再签。
// 这样公网中继验证事件签名时，算法与 NIP-01 完全一致。
async function sigMsg(data: string): Promise<Uint8Array> {
  if (/^[0-9a-f]{64}$/.test(data)) return fromHex(data)
  return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(data)))
}

export async function sign(edSeedHex: string, data: string): Promise<string> {
  return toHex(schnorr.sign(await sigMsg(data), secpScalar(fromHex(edSeedHex))))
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
    // BIP340 校验（x-only 公钥 + 64B 签名）；非法长度/非规范签名一律 false
    return schnorr.verify(fromHex(sigHex), await sigMsg(data), fromHex(edPubHex))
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
