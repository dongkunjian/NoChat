// 低版本 iOS 兼容回归（2026-12-12）：
//  1) handoff 的 X25519 双实现（原生 WebCrypto 优先 / @noble 纯 JS 回退）必须字节级一致 ——
//     否则"老设备(iOS17+) ↔ 新设备(老iOS 只有 noble)"的交接会解不开密文；
//  2) SAS 的 HKDF 改 noble 后必须与 WebCrypto HKDF 逐字节一致；
//  3) 强制 noble（模拟 iOS 15.7 无 WebCrypto X25519）全流程照常跑通；
//  4) randomUuid / entriesToRecord 回退与原生输出同构。
// 本测试跑在 node（vitest environment=node），setup.ts 已注入 webcrypto。
import { describe, it, expect, vi, afterEach } from 'vitest'
import { x25519 as nx25519 } from '@noble/curves/ed25519.js'
import { hkdf as nobleHkdf } from '@noble/hashes/hkdf.js'
import { sha256 as nobleSha256 } from '@noble/hashes/sha2.js'
import { resetCapsForTest, setCapsForTest, caps, randomUuid, entriesToRecord } from '../core/capabilities'
import { createClaim, prepareHandoff, waitForHandoffOffer, deriveHandoffSas } from '../core/handoff'
import { relay } from '../core/relay'
import { randomSeed, bytesToPhrase } from '../core/mnemonic'
import { deriveIdentity, toHex } from '../core/crypto'
import type { WireEvent } from '../core/types'
import type { HandoffOffer } from '../core/handoff'

/** 32B 种子 → X25519 pkcs8（与 handoff.ts 内部实现同构，独立复刻用于对照） */
function pkcs8Wrap(seed: Uint8Array): Uint8Array {
  return new Uint8Array([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20, ...seed])
}

/** 原生 WebCrypto 生成密钥对：导出 raw 公钥 + pkcs8 末 32B 种子 */
async function nativeKeypair(): Promise<{ seed: Uint8Array; pub: Uint8Array; priv: CryptoKey }> {
  const kp = await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']) as CryptoKeyPair
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey))
  return { seed: pkcs8.slice(pkcs8.length - 32), pub, priv: kp.privateKey }
}

/** 原生 WebCrypto ECDH：私钥 CryptoKey × 对方 raw 公钥 → shared */
async function nativeSharedWith(priv: CryptoKey, peerPub: Uint8Array): Promise<Uint8Array> {
  const pub = await crypto.subtle.importKey('raw', peerPub.slice().buffer as BufferSource, { name: 'X25519' }, false, [])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'X25519', public: pub }, priv, 256))
}

/** 原生 WebCrypto HKDF（SAS 同参）——对照 noble 版 deriveHandoffSas */
async function nativeSas(shared: ArrayBuffer, approverPubHex: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode(''), info: enc.encode(`nochat-handoff-sas|${approverPubHex.toLowerCase()}`) },
    key, 32)
  const u = new Uint8Array(bits)
  return String((((u[0] << 24) | (u[1] << 16) | (u[2] << 8) | u[3]) >>> 0) % 1000000).padStart(6, '0')
}

function relayHarness() {
  const handlers = new Set<(ev: WireEvent) => void>()
  const published: WireEvent[] = []
  vi.spyOn(relay, 'hasConnection').mockReturnValue(true)
  vi.spyOn(relay, 'publish').mockImplementation((ev: WireEvent) => { published.push(ev); return true })
  vi.spyOn(relay, 'onEvent').mockImplementation((h: any) => { handlers.add(h); return () => handlers.delete(h) })
  vi.spyOn(relay, 'openTaggedSubscription').mockImplementation(() => {})
  vi.spyOn(relay, 'closeSubscription').mockImplementation(() => {})
  return { deliver(ev: WireEvent) { handlers.forEach(h => h(ev)) }, published }
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

afterEach(() => { vi.restoreAllMocks(); resetCapsForTest() })

describe('X25519 双实现对照：原生 WebCrypto 与 @noble 必须逐字节一致', () => {
  it('公钥：原生 generateKey 的 pkcs8 种子，noble 重算公钥与原生 raw 公钥一致（多轮）', async () => {
    for (let i = 0; i < 8; i++) {
      const { seed, pub } = await nativeKeypair()
      expect(seed.length).toBe(32)
      expect(toHex(nx25519.getPublicKey(seed))).toBe(toHex(pub))
    }
  })

  it('ECDH：native × noble / noble × native / 全 noble / 全 native 四路一致', async () => {
    const A = await nativeKeypair()               // 原生 A：种子 + CryptoKey
    const B = await nativeKeypair()               // 原生 B：同一密钥对，noble 用其种子重算
    const pubB = nx25519.getPublicKey(B.seed)     // noble 重算 B 公钥（= B.pub，另有断言）
    const s1 = await nativeSharedWith(A.priv, pubB)          // 原生私钥 A × noble 公 B
    const s2 = nx25519.getSharedSecret(B.seed, A.pub)        // noble 私 B × 原生公 A
    const s3 = nx25519.getSharedSecret(A.seed, pubB)         // noble 私 A(同种子) × noble 公 B
    const s4 = await nativeSharedWith(B.priv, A.pub)         // 原生私钥 B × 原生公 A
    expect(toHex(s1)).toBe(toHex(s2))
    expect(toHex(s2)).toBe(toHex(s3))
    expect(toHex(s3)).toBe(toHex(s4))
  })

  it('pkcs8 私钥种子导入（deriveBits）与原生原生 ECDH 一致 —— handoff.ts x25519Shared 的路径', async () => {
    const A = await nativeKeypair()
    const seedB = crypto.getRandomValues(new Uint8Array(32))
    const pubB = nx25519.getPublicKey(seedB)
    // 用 handoff.ts 同款手法：种子 → pkcs8 → importKey(['deriveBits'])
    const priv = await crypto.subtle.importKey('pkcs8', pkcs8Wrap(A.seed).buffer as BufferSource, { name: 'X25519' }, false, ['deriveBits'])
    const s1 = await nativeSharedWith(priv, pubB)
    expect(toHex(s1)).toBe(toHex(nx25519.getSharedSecret(A.seed, pubB)))
  })

  it('SAS：noble HKDF 与原生 WebCrypto HKDF 同参同输出（绑定批准者）', async () => {
    const shared = crypto.getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer
    const id = await deriveIdentity(randomSeed())
    const sasNoble = await deriveHandoffSas(shared, id.edPubHex)
    const sasNative = await nativeSas(shared, id.edPubHex)
    expect(sasNoble).toMatch(/^\d{6}$/)
    expect(sasNoble).toBe(sasNative)
  })
})

describe('caps 特性检测总入口', () => {
  it('node 测试环境下 subtle 可用且探测通过', () => {
    expect(caps().subtle).toBe(true)
    expect(caps().subtleX25519).toBe(true)
    expect(caps().subtleHkdf).toBe(true)
  })
  it('setCapsForTest 可强制关掉原生 X25519（模拟 iOS 15.7）', () => {
    setCapsForTest({ subtleX25519: false })
    expect(caps().subtleX25519).toBe(false)
    resetCapsForTest()
    expect(caps().subtleX25519).toBe(true)
  })
})

describe('randomUuid / entriesToRecord 回退与原生同构', () => {
  it('randomUuid：默认路径输出合法 v4', () => {
    const u = randomUuid()
    expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })
  it('randomUuid：强制无 randomUUID 的老 iOS 路径仍输出合法 v4，且两次调用不同', () => {
    setCapsForTest({ randomUUID: false })
    const a = randomUuid()
    const b = randomUuid()
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(b).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(a).not.toBe(b)
    expect(a.length).toBe(36)
  })
  it('entriesToRecord：fromEntries 可用/不可用两条路径输出一致', () => {
    const entries: [string, number][] = [['a', 1], ['b', 2]]
    setCapsForTest({ fromEntries: true })
    const withNative = entriesToRecord(entries)
    setCapsForTest({ fromEntries: false })
    const withFallback = entriesToRecord(entries)
    expect(withNative).toEqual(withFallback)
    expect(withFallback.b).toBe(2)
  })
})

describe('交接全流程：老 iOS（只有 noble）与新设备互通', () => {
  it('强制 noble 全流程：createClaim → prepareHandoff → approve → waitForHandoffOffer 收到 verified 载荷', async () => {
    setCapsForTest({ subtleX25519: false })   // 两端都当 iOS 15.7
    const net = relayHarness()
    const oldSeed = randomSeed()
    const oldId = await deriveIdentity(oldSeed)
    const claim = await createClaim()
    const prep = await prepareHandoff(claim.sessionId, claim.url.split('&x=')[1], {
      edSeedHex: oldId.edSeedHex, edPubHex: oldId.edPubHex
    })
    expect(prep).not.toBeNull()
    const offers: HandoffOffer[] = []
    const cancel = waitForHandoffOffer(
      claim.sessionId, claim.xSeedHex,
      o => { offers.push(o); return true },
      () => {}, 3000)
    await sleep(60)
    await prep!.approve(bytesToPhrase(oldSeed))
    net.deliver(net.published.at(-1)!)
    await sleep(200)
    cancel()
    expect(offers.length).toBe(1)
    expect(offers[0].verified).toBe(true)
    expect(offers[0].sas).toBe(prep!.sas)
    const restored = await deriveIdentity((await import('../core/mnemonic')).phraseToBytes(offers[0].phrase))
    expect(restored.edPubHex).toBe(oldId.edPubHex)
  })

  it('跨实现互通：老设备用原生 X25519 批准 → 新设备 noble 回退也能解开', async () => {
    // 老设备端保持原生（iOS 17+）
    const net = relayHarness()
    const oldSeed = randomSeed()
    const oldId = await deriveIdentity(oldSeed)
    const claim = await createClaim()
    const prep = await prepareHandoff(claim.sessionId, claim.url.split('&x=')[1], {
      edSeedHex: oldId.edSeedHex, edPubHex: oldId.edPubHex
    })
    // 新设备端切成老 iOS（无 WebCrypto X25519，只有 noble）
    setCapsForTest({ subtleX25519: false })
    const offers: HandoffOffer[] = []
    const cancel = waitForHandoffOffer(
      claim.sessionId, claim.xSeedHex,
      o => { offers.push(o); return true },
      () => {}, 3000)
    await sleep(60)
    await prep!.approve(bytesToPhrase(oldSeed))
    net.deliver(net.published.at(-1)!)
    await sleep(200)
    cancel()
    expect(offers.length).toBe(1)
    expect(offers[0].verified).toBe(true)
    expect(offers[0].phrase).toBe(bytesToPhrase(oldSeed))
  })
})
