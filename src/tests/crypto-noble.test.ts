// 2026-12-15 架构修复（P0）：签名曲线从 Ed25519 换成 secp256k1（BIP340, x-only 公钥），
// 否则公网 Nostr 中继一律 OK false 拒收（见 f-nochat/outputs/P0-传输层不兼容-取证与整改方案-20261215.md）。
//
// 这里钉死三件事，防止以后再被"顺手改回去"：
//  1) 12 词 → 32B 私钥种子（info='ed25519'，字节不变）→ 身份公钥 = 该标量的 x-only secp256k1 公钥；
//  2) 签名/验签与 @noble/curves 的 BIP340 实现逐字节一致（公网中继就是用这套验的）；
//  3) 事件 id（64 位 hex）按 32B 原样签 —— NIP-01 要求签 id 本身，不是签字符串。
import { describe, it, expect } from 'vitest'
import { schnorr } from '@noble/curves/secp256k1.js'
import {
  deriveIdentity, sign, verify, pubFromEdSeed, fromHex,
  encryptFor, decryptFrom, encryptSym, decryptSym, sha256Hex, makeGroupKey
} from '../core/crypto'

const SEED = new Uint8Array(12).fill(7) // 0707...07
// 身份种子沿用历史派生（info='ed25519'），所以 ED_SEED / X_SEED 与换曲线前逐字节相同。
const ED_SEED = 'a2255a5b8e6eea030d45306ba2b5edd0bda1f87160ea5ed991c09b254e130e8e'
const X_SEED = '6252f2aab746c81dadb8bb09fe3f498c2a8bbe4a1519d7d74f1e467b53309ff3'
// 2026-12-15 换曲线后的新基线（= schnorr.getPublicKey(ED_SEED)）
const ED_PUB = '6745d6530a63ce3c37d5ce7d29693817308be913028f82681fd149b50a5f3827'
const X_PUB = '9f8b7b4fafe924d3013acf4472fcbde003dd8474d4561bb2cb606947773fc56d'

describe('crypto 派生与签名（secp256k1 / BIP340，NIP-01 对齐）', () => {
  it('deriveIdentity：种子不变，公钥是 x-only secp256k1', async () => {
    const k = await deriveIdentity(SEED)
    expect(k.seedHex).toBe('07'.repeat(12))
    expect(k.edSeedHex).toBe(ED_SEED)
    expect(k.xSeedHex).toBe(X_SEED)
    expect(k.edPubHex).toBe(ED_PUB)
    expect(k.xPubHex).toBe(X_PUB)
    // 身份公钥必须与 noble 的 x-only 公钥逐字节一致（中继就是拿它验签的）
    expect(k.edPubHex).toBe(Buffer.from(schnorr.getPublicKey(fromHex(ED_SEED))).toString('hex'))
  })

  it('签名可被 @noble/curves 的 BIP340 验签（中继同款算法）；篡改即失败', async () => {
    const sig = await sign(ED_SEED, 'hello nochat')
    expect(sig).toMatch(/^[0-9a-f]{128}$/)
    // BIP340 签名带随机 aux，不能钉死字节；钉的是「noble 验得过 + 我们自己也验得过 + 篡改就失败」
    expect(await verify(ED_PUB, sig, 'hello nochat')).toBe(true)
    expect(await verify(ED_PUB, sig, 'hello nochat!')).toBe(false)
    const msg = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('hello nochat'))
    expect(schnorr.verify(fromHex(sig), new Uint8Array(msg), fromHex(ED_PUB))).toBe(true)
    // 非 64 位 hex 的载荷走 sha256 再签：noble 用同一份摘要也验得过
    expect((await sign(ED_SEED, 'hello nochat')).length).toBe(128)
  })

  it('事件 id（64 位 hex）按 32B 原样签，符合 NIP-01', async () => {
    const id = await sha256Hex('[0,"pub","created_at",1016,[],"content"]')
    const sig = await sign(ED_SEED, id)
    // 中继验签方式：对 id 的 32 字节做 BIP340 校验
    expect(schnorr.verify(fromHex(sig), fromHex(id), fromHex(ED_PUB))).toBe(true)
    expect(await verify(ED_PUB, sig, id)).toBe(true)
    // 同样内容但如果签的是字符串而不是 id 字节，中继会验不过
    const msg = new TextEncoder().encode(id)
    const sha = new Uint8Array(await crypto.subtle.digest('SHA-256', msg))
    expect(schnorr.verify(fromHex(sig), sha, fromHex(ED_PUB))).toBe(false)
  })

  it('pubFromEdSeed 与 deriveIdentity 的 edPub 一致', async () => {
    expect(await pubFromEdSeed(ED_SEED)).toBe(ED_PUB)
  })

  it('X25519 ECDH 加密往返：encryptFor -> decryptFrom', async () => {
    const msg = '端到端加密测试 🔐'
    const env = await encryptFor(X_PUB, msg)
    expect(env.split(':')).toHaveLength(3)
    expect(await decryptFrom(X_SEED, env)).toBe(msg)
  })

  it('群聊对称密钥往返', async () => {
    const key = makeGroupKey()
    const env = await encryptSym(key, '群消息')
    expect(await decryptSym(key, env)).toBe('群消息')
  })

  it('sha256Hex 与已知摘要一致', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })

  it('fromHex 十六进制解析正确', () => {
    expect(Array.from(fromHex('0707'))).toEqual([7, 7])
  })
})
