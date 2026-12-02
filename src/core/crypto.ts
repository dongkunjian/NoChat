// WebCrypto 密码学封装。
// 身份种子(12B) --HKDF--> edSeed(32B) + xSeed(32B)
//   Ed25519: 签名 + 身份 ID（edPub）
//   X25519 : 密钥协商（xPub 随签名资料发布）
// 消息加密：临时 X25519 + 接收方长期 xPub --> AES-GCM（前向保密）
// 私钥/种子只在本模块与 IndexedDB 流转，绝不出设备。

const enc = new TextEncoder()
const dec = new TextDecoder()

export function toHex(buf: ArrayBuffer | Uint8Array): string {
  return Array.from(new Uint8Array(buf instanceof Uint8Array ? buf : buf)).map(b => b.toString(16).padStart(2, '0')).join('')
}
export function fromHex(hex: string): Uint8Array {
  const m = hex.match(/.{2}/g) || []
  return new Uint8Array(m.map(h => parseInt(h, 16)))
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

// PKCS#8 v1 私钥 DER 包装：OID X25519=2b656e, Ed25519=2b6570
function pkcs8(seed32: Uint8Array, oid: number[]): ArrayBuffer {
  const prefix = [0x30,0x2e,0x02,0x01,0x00,0x30,0x05,0x06,0x03, ...oid, 0x04,0x22,0x04,0x20]
  return new Uint8Array([...prefix, ...seed32]).buffer
}

async function hkdf(seed: Uint8Array, info: string, len = 256): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', seed as BufferSource, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('nochat-identity-v1'), info: enc.encode(info) },
    key, len)
  return new Uint8Array(bits)
}

export type { IdentityKeys } from './types'
import type { IdentityKeys } from './types'

export async function deriveIdentity(seed: Uint8Array): Promise<IdentityKeys> {
  if (seed.length !== 12) throw new Error('seed must be 12 bytes')
  const edSeed = await hkdf(seed, 'ed25519', 256)
  const xSeed = await hkdf(seed, 'x25519', 256)
  const edPriv = await crypto.subtle.importKey('pkcs8', pkcs8(edSeed, [0x2b,0x65,0x70]), { name: 'Ed25519' }, true, ['sign'])
  const xPriv = await crypto.subtle.importKey('pkcs8', pkcs8(xSeed, [0x2b,0x65,0x6e]), { name: 'X25519' }, true, ['deriveBits'])
  const edJwk = await crypto.subtle.exportKey('jwk', edPriv)
  // pkcs8 导入的私钥无法直接 export raw 公钥；从私钥 JWK 的 x 重建公钥再导出 raw
  const xJwk = await crypto.subtle.exportKey('jwk', xPriv)
  const xPub = await crypto.subtle.importKey('jwk', { kty: 'OKP', crv: 'X25519', x: xJwk.x!, ext: true } as JsonWebKey, { name: 'X25519' }, true, [])
  const xPubBytes = await crypto.subtle.exportKey('raw', xPub)
  return {
    seedHex: toHex(seed),
    edSeedHex: toHex(edSeed),
    xSeedHex: toHex(xSeed),
    edPubHex: b64urlToHex(edJwk.x!),
    xPubHex: toHex(xPubBytes)
  }
}

// 从任意 32B Ed25519 私钥种子导出公钥（设备控制权这类独立密钥用）。
export async function pubFromEdSeed(edSeedHex: string): Promise<string> {
  const priv = await crypto.subtle.importKey('pkcs8', pkcs8(fromHex(edSeedHex), [0x2b,0x65,0x70]), { name: 'Ed25519' }, true, ['sign'])
  const jwk = await crypto.subtle.exportKey('jwk', priv)
  return b64urlToHex(jwk.x!)
}

export async function sign(edSeedHex: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey('pkcs8', pkcs8(fromHex(edSeedHex), [0x2b,0x65,0x70]), { name: 'Ed25519' }, false, ['sign'])
  return toHex(await crypto.subtle.sign('Ed25519', key, enc.encode(data)))
}

function b64urlToHex(b64url: string): string {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/')
  return toHex(fromB64(b64))
}
function b64urlFromHex(hex: string): string {
  return toB64(fromHex(hex)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function verify(edPubHex: string, sigHex: string, data: string): Promise<boolean> {
  const jwk: JsonWebKey = { kty: 'OKP', crv: 'Ed25519', x: b64urlFromHex(edPubHex), key_ops: ['verify'], ext: true }
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'Ed25519' }, false, ['verify'])
  return crypto.subtle.verify('Ed25519', key, fromHex(sigHex) as BufferSource, enc.encode(data))
}

async function myXPriv(xSeedHex: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('pkcs8', pkcs8(fromHex(xSeedHex), [0x2b,0x65,0x6e]), { name: 'X25519' }, false, ['deriveBits'])
}

// content = b64(临时xPub) : b64(iv) : b64(cipher)
export async function encryptFor(peerXPubHex: string, plaintext: string): Promise<string> {
  const eph = await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']) as CryptoKeyPair
  const ephPubRaw = await crypto.subtle.exportKey('raw', eph.publicKey)
  const peer = await crypto.subtle.importKey('raw', fromHex(peerXPubHex) as BufferSource, { name: 'X25519' }, false, [])
  const shared = await crypto.subtle.deriveBits({ name: 'X25519', public: peer }, eph.privateKey, 256)
  const key = await crypto.subtle.importKey('raw', shared, { name: 'AES-GCM' }, false, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plaintext))
  return `${toB64(ephPubRaw)}:${toB64(iv)}:${toB64(cipher)}`
}

export async function decryptFrom(xSeedHex: string, content: string): Promise<string> {
  const [ephB64, ivB64, cipherB64] = content.split(':')
  if (!ephB64 || !ivB64 || !cipherB64) throw new Error('bad ciphertext envelope')
  const eph = await crypto.subtle.importKey('raw', fromB64(ephB64) as BufferSource, { name: 'X25519' }, false, [])
  const shared = await crypto.subtle.deriveBits({ name: 'X25519', public: eph }, await myXPriv(xSeedHex), 256)
  const key = await crypto.subtle.importKey('raw', shared, { name: 'AES-GCM' }, false, ['decrypt'])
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
