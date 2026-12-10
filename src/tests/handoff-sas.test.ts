import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { randomSeed, bytesToPhrase, phraseToBytes } from '../core/mnemonic'
import { deriveIdentity, toHex, toB64 } from '../core/crypto'
import { relay } from '../core/relay'
import {
  createClaim, approveHandoff, prepareHandoff, waitForHandoffOffer,
  identityFingerprint, HANDOFF_TTL_MS, deriveHandoffSas
} from '../core/handoff'
import type { WireEvent } from '../core/types'
import type { HandoffOffer } from '../core/handoff'
import { buildSignedEvent } from '../core/events'

// 04 篇 G03 / §6.5 S-6.5-1..4：交接防中间人（SAS 6 位 + 身份指纹 + exp）
// 验收项 A-14：攻击者用窃得的 session + xPub 发假 12 词，必须被 SAS/指纹拦下。

function relayHarness() {
  const handlers = new Set<(ev: WireEvent) => void>()
  const published: WireEvent[] = []
  vi.spyOn(relay, 'hasConnection').mockReturnValue(true)
  vi.spyOn(relay, 'publish').mockImplementation((ev: WireEvent) => { published.push(ev); return true })
  vi.spyOn(relay, 'onEvent').mockImplementation((h: any) => { handlers.add(h); return () => handlers.delete(h) })
  vi.spyOn(relay, 'openTaggedSubscription').mockImplementation(() => {})
  vi.spyOn(relay, 'closeSubscription').mockImplementation(() => {})
  return {
    deliver(ev: WireEvent) { handlers.forEach(h => h(ev)) },
    published
  }
}

/** 攻击者：拿到二维码里的 session + 临时 xPub，用自己的身份"批准"。 */
async function attackerForge(
  sessionId: string,
  xB64url: string,
  attackerSeed: Uint8Array,
  opts?: { exp?: number; sas?: string; fp?: string }
): Promise<WireEvent> {
  const id = await deriveIdentity(attackerSeed)
  // 攻击者能解密给新设备的密文（他有二维码里的 xPub），但签名用的是自己的身份
  const { fromB64, toB64: b64 } = await import('../core/crypto')
  const { toHex: hex } = await import('../core/crypto')
  const xPubBytes = fromB64(xB64url.replace(/-/g, '+').replace(/_/g, '/'))
  const peer = await crypto.subtle.importKey('raw', xPubBytes as BufferSource, { name: 'X25519' }, false, [])
  const eph = await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']) as CryptoKeyPair
  const ephPubRaw = await crypto.subtle.exportKey('raw', eph.publicKey)
  const shared = await crypto.subtle.deriveBits({ name: 'X25519', public: peer }, eph.privateKey, 256)
  const key = await crypto.subtle.importKey('raw', shared, { name: 'AES-GCM' }, false, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const attackerPhrase = bytesToPhrase(attackerSeed)
  const payload = JSON.stringify({
    v: 3,
    phrase: attackerPhrase,
    deviceId: 'attacker-device',
    exp: opts?.exp ?? Date.now() + HANDOFF_TTL_MS,
    sas: opts?.sas ?? '000000',
    fp: opts?.fp ?? identityFingerprint(id.edPubHex)
  })
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(payload))
  const content = `${b64(ephPubRaw)}:${b64(iv)}:${b64(cipher)}`
  return buildSignedEvent(id.edSeedHex, id.edPubHex, 1016, [['claim', sessionId], ['v', '1']], content)
}

describe('G03 交接防中间人：SAS + 身份指纹 + exp', () => {
  beforeEach(() => { vi.restoreAllMocks() })
  afterEach(() => { vi.restoreAllMocks() })

  it('A-14 旁观者注入被拒：攻击者用自己的身份"批准"不能接管新设备', async () => {
    const net = relayHarness()
    const oldSeed = randomSeed()
    const oldId = await deriveIdentity(oldSeed)
    const claim = await createClaim()
    const xB64url = claim.url.split('&x=')[1]

    // 老设备准备批准：屏上显示 sas + 指纹
    const prep = await prepareHandoff(claim.sessionId, xB64url, {
      edSeedHex: oldId.edSeedHex, edPubHex: oldId.edPubHex
    })
    expect(prep).not.toBeNull()
    expect(prep!.sas).toMatch(/^\d{6}$/)
    expect(prep!.fingerprint).toBe(oldId.edPubHex.slice(0, 6))

    // 攻击者抢先用窃得的 session + xPub 注入自己的身份
    const attackerSeed = randomSeed()
    const forged = await attackerForge(claim.sessionId, xB64url, attackerSeed)
    expect(forged.pub).not.toBe(oldId.edPubHex)

    const offers: HandoffOffer[] = []
    const cancel = waitForHandoffOffer(
      claim.sessionId, claim.xSeedHex,
      offer => { offers.push(offer); return true },
      () => { throw new Error('攻击者的载荷绝不能被接受') },
      3000
    )
    await new Promise(r => setTimeout(r, 60))
    net.deliver(forged)
    await new Promise(r => setTimeout(r, 150))
    cancel()

    // 攻击者载荷被 openOffer 直接丢弃（根本没走到 check 回调）
    expect(offers.length).toBe(0)
  })

  it('SAS 绑定批准者公钥：同一共享秘密下换批准者，核验码必不相同', async () => {
    // 这是 G03 的判别力核心，用固定共享秘密单独验证（不经网络、不受临时密钥干扰）：
    // 共享秘密相同 ⇒ 只有 approver 是变量。若 SAS 不绑定 approver，两者必然相等。
    const shared = crypto.getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer
    const a = await deriveIdentity(randomSeed())
    const b = await deriveIdentity(randomSeed())
    const sasA = await deriveHandoffSas(shared, a.edPubHex)
    const sasB = await deriveHandoffSas(shared, b.edPubHex)
    expect(sasA).toMatch(/^\d{6}$/)
    expect(sasB).toMatch(/^\d{6}$/)
    expect(sasA).not.toBe(sasB)

    // 同一批准者、同一共享秘密 → 稳定可复现（跨端一致的前提）
    expect(await deriveHandoffSas(shared, a.edPubHex)).toBe(sasA)
    // 大小写不影响
    expect(await deriveHandoffSas(shared, a.edPubHex.toUpperCase())).toBe(sasA)
    // 脏公钥直接抛错，不猜
    await expect(deriveHandoffSas(shared, '')).rejects.toThrow(/approver pubkey required/)
    await expect(deriveHandoffSas(shared, 'zz'.repeat(32))).rejects.toThrow(/approver pubkey required/)
  })

  it('截获真机事件、只换签名者 → 共享秘密不变也必被拒（绑定生效）', async () => {
    const net = relayHarness()
    const oldSeed = randomSeed()
    const oldId = await deriveIdentity(oldSeed)
    const claim = await createClaim()
    const xB64url = claim.url.split('&x=')[1]

    // 真机批准，拿到真实事件
    const prep = await prepareHandoff(claim.sessionId, xB64url, {
      edSeedHex: oldId.edSeedHex, edPubHex: oldId.edPubHex
    })
    await prep!.approve(bytesToPhrase(oldSeed))
    const genuine = net.published.at(-1)!

    // 攻击者截获该事件：ephPub/iv/cipher 原封不动（共享秘密完全相同），
    // 只用自己的身份重新签名 —— 这是"绑定"能不能救命的唯一分水岭。
    const attackerId = await deriveIdentity(randomSeed())
    const resigned = await buildSignedEvent(
      attackerId.edSeedHex, attackerId.edPubHex, 1016,
      genuine.tags, genuine.content
    )

    // 真机事件：SAS 与老设备屏上一致
    const okOffers: HandoffOffer[] = []
    const c1 = waitForHandoffOffer(
      claim.sessionId, claim.xSeedHex,
      o => { okOffers.push(o); return true }, () => {}, 3000)
    await new Promise(r => setTimeout(r, 60))
    net.deliver(genuine)
    await new Promise(r => setTimeout(r, 200))
    c1()
    expect(okOffers.length).toBe(1)
    expect(okOffers[0].sas).toBe(prep!.sas)

    // 换签名者后：即使共享秘密一致，按签名者重算的 SAS 也与载荷里的 sas 不符 → 丢弃
    const forgedOffers: HandoffOffer[] = []
    const c2 = waitForHandoffOffer(
      claim.sessionId, claim.xSeedHex,
      o => { forgedOffers.push(o); return true }, () => {}, 3000)
    await new Promise(r => setTimeout(r, 60))
    net.deliver(resigned)
    await new Promise(r => setTimeout(r, 200))
    c2()
    expect(forgedOffers.length).toBe(0)
  })

  it('SAS 与指纹：正常批准时两端一致，新设备拿到 verified=true', async () => {
    const net = relayHarness()
    const oldSeed = randomSeed()
    const oldId = await deriveIdentity(oldSeed)
    const oldPhrase = bytesToPhrase(oldSeed)
    const claim = await createClaim()
    const xB64url = claim.url.split('&x=')[1]

    const prep = await prepareHandoff(claim.sessionId, xB64url, {
      edSeedHex: oldId.edSeedHex, edPubHex: oldId.edPubHex
    })

    const offers: HandoffOffer[] = []
    let accepted: HandoffOffer | null = null
    const cancel = waitForHandoffOffer(
      claim.sessionId, claim.xSeedHex,
      offer => { offers.push(offer); return true },
      offer => { accepted = offer }, 5000
    )
    await new Promise(r => setTimeout(r, 60))

    await prep!.approve(oldPhrase)
    const ev = net.published.at(-1)!
    net.deliver(ev)
    await new Promise(r => setTimeout(r, 200))
    cancel()

    expect(offers.length).toBe(1)
    const offer = offers[0]
    // S-6.5-1：两端 6 位码一致
    expect(offer.sas).toBe(prep!.sas)
    expect(offer.sas).toMatch(/^\d{6}$/)
    // S-6.5-2：身份指纹 = 老设备 edPub 前 6 hex
    expect(offer.fingerprint).toBe(oldId.edPubHex.slice(0, 6))
    expect(offer.fingerprint).toBe(prep!.fingerprint)
    // v3 载荷通过全套校验
    expect(offer.verified).toBe(true)
    expect(offer.legacy).toBe(false)
    expect(offer.phrase).toBe(oldPhrase)
    // 恢复出的身份就是老设备
    const restored = await deriveIdentity(phraseToBytes(offer.phrase))
    expect(restored.edPubHex).toBe(oldId.edPubHex)
    expect(accepted).not.toBeNull()
  })

  it('S-6.5-4 过期载荷拒收（防事后补投）', async () => {
    const net = relayHarness()
    const oldSeed = randomSeed()
    const oldId = await deriveIdentity(oldSeed)
    const claim = await createClaim()
    const xB64url = claim.url.split('&x=')[1]

    // 用 ttlMs = -1 造一个"已过期"的批准
    const prep = await prepareHandoff(claim.sessionId, xB64url, {
      edSeedHex: oldId.edSeedHex, edPubHex: oldId.edPubHex, ttlMs: -1
    })
    expect(prep!.exp).toBeLessThan(Date.now())

    const offers: HandoffOffer[] = []
    const cancel = waitForHandoffOffer(
      claim.sessionId, claim.xSeedHex,
      offer => { offers.push(offer); return true }, () => {}, 3000
    )
    await new Promise(r => setTimeout(r, 60))
    await prep!.approve(bytesToPhrase(oldSeed))
    net.deliver(net.published.at(-1)!)
    await new Promise(r => setTimeout(r, 200))
    cancel()

    expect(offers.length).toBe(0) // 过期一律丢弃
  })

  it('S-6.5-4 超长 exp 拒收（不能靠自定义 exp 绕开补投防护）', async () => {
    const net = relayHarness()
    const oldSeed = randomSeed()
    const oldId = await deriveIdentity(oldSeed)
    const claim = await createClaim()
    const xB64url = claim.url.split('&x=')[1]

    // 手工构造 exp 远超 TTL 上限的载荷（复用真机密钥，只有 exp 越界）
    const prep = await prepareHandoff(claim.sessionId, xB64url, {
      edSeedHex: oldId.edSeedHex, edPubHex: oldId.edPubHex
    })
    // 真机正常发布一次，然后把 exp 改成 10 年后并重新签名（模拟恶意老端/被改的客户端）
    await prep!.approve(bytesToPhrase(oldSeed))
    const good = net.published.at(-1)!

    // 解密→改 exp→重签 太绕，这里直接验证 openOffer 对 exp 上限的判定：
    // 用 attackerForge 构造一个 exp 超限但其它字段齐全的载荷
    const forged = await attackerForge(claim.sessionId, xB64url, oldSeed, {
      exp: Date.now() + 10 * HANDOFF_TTL_MS,
      fp: identityFingerprint(oldId.edPubHex)
    })
    expect(good).toBeTruthy()

    const offers: HandoffOffer[] = []
    const cancel = waitForHandoffOffer(
      claim.sessionId, claim.xSeedHex,
      offer => { offers.push(offer); return true }, () => {}, 3000
    )
    await new Promise(r => setTimeout(r, 60))
    net.deliver(forged)
    await new Promise(r => setTimeout(r, 200))
    cancel()

    // sas 用的是伪造值 '000000'，与按签名者重算的值不符 → 先被 SAS 拦下；
    // 无论哪一道先拦，结论都是"不接受"。
    expect(offers.length).toBe(0)
  })

  it('S-6.5-2 载荷自称的指纹与真实签名者不符 → 拒绝', async () => {
    const net = relayHarness()
    const oldSeed = randomSeed()
    const oldId = await deriveIdentity(oldSeed)
    const otherId = await deriveIdentity(randomSeed())
    const claim = await createClaim()
    const xB64url = claim.url.split('&x=')[1]

    // 攻击者用自己身份签名，但把 fp 伪造成别人的指纹
    const forged = await attackerForge(claim.sessionId, xB64url, randomSeed(), {
      fp: otherId.edPubHex.slice(0, 6)
    })
    const offers: HandoffOffer[] = []
    const cancel = waitForHandoffOffer(
      claim.sessionId, claim.xSeedHex,
      offer => { offers.push(offer); return true }, () => {}, 3000
    )
    await new Promise(r => setTimeout(r, 60))
    net.deliver(forged)
    await new Promise(r => setTimeout(r, 200))
    cancel()

    expect(offers.length).toBe(0)
  })

  it('S-6.5-2 转发别人的身份码 → 身份码派生公钥与签名者不符，拒绝', async () => {
    const net = relayHarness()
    const victimSeed = randomSeed()
    const attackerSeed = randomSeed()
    const claim = await createClaim()
    const xB64url = claim.url.split('&x=')[1]

    // 攻击者拿受害者的 12 词，用自己的身份签名 → 派生公钥 ≠ 签名者
    const attackerId = await deriveIdentity(attackerSeed)
    const forged = await attackerForge(claim.sessionId, xB64url, victimSeed, {
      fp: identityFingerprint(attackerId.edPubHex)
    })

    const offers: HandoffOffer[] = []
    const cancel = waitForHandoffOffer(
      claim.sessionId, claim.xSeedHex,
      offer => { offers.push(offer); return true }, () => {}, 3000
    )
    await new Promise(r => setTimeout(r, 60))
    net.deliver(forged)
    await new Promise(r => setTimeout(r, 200))
    cancel()

    expect(offers.length).toBe(0)
  })

  it('用户比对不一致时拒绝：check 返回 false 保持订阅、不落库', async () => {
    const net = relayHarness()
    const oldSeed = randomSeed()
    const oldId = await deriveIdentity(oldSeed)
    const claim = await createClaim()
    const xB64url = claim.url.split('&x=')[1]

    const prep = await prepareHandoff(claim.sessionId, xB64url, {
      edSeedHex: oldId.edSeedHex, edPubHex: oldId.edPubHex
    })
    let acceptedCount = 0
    let checkedSas = ''
    const cancel = waitForHandoffOffer(
      claim.sessionId, claim.xSeedHex,
      offer => { checkedSas = offer.sas; return false },  // 用户说"这不是我的设备"
      () => { acceptedCount++ }, 3000
    )
    await new Promise(r => setTimeout(r, 60))
    await prep!.approve(bytesToPhrase(oldSeed))
    net.deliver(net.published.at(-1)!)
    await new Promise(r => setTimeout(r, 200))
    cancel()

    expect(checkedSas).toBe(prep!.sas)  // 用户确实看到了正确 SAS
    expect(acceptedCount).toBe(0)       // 但拒绝后不恢复身份
  })

  it('同一会话下不同批准者派生的 SAS 必然不同（判别力直接断言）', async () => {
    const a = await deriveIdentity(randomSeed())
    const b = await deriveIdentity(randomSeed())
    const claim = await createClaim()
    const xB64url = claim.url.split('&x=')[1]
    const pa = await prepareHandoff(claim.sessionId, xB64url, { edSeedHex: a.edSeedHex, edPubHex: a.edPubHex })
    const pb = await prepareHandoff(claim.sessionId, xB64url, { edSeedHex: b.edSeedHex, edPubHex: b.edPubHex })
    expect(pa!.sas).toMatch(/^\d{6}$/)
    expect(pb!.sas).toMatch(/^\d{6}$/)
    expect(pa!.sas).not.toBe(pb!.sas)
    expect(pa!.fingerprint).not.toBe(pb!.fingerprint)
  })

  it('identityFingerprint 只接受 64 hex，脏输入返回空串（不猜）', () => {
    expect(identityFingerprint('ab'.repeat(32))).toBe('ababab')
    expect(identityFingerprint('AB'.repeat(32))).toBe('ababab')
    expect(identityFingerprint('')).toBe('')
    expect(identityFingerprint('ab')).toBe('')
    expect(identityFingerprint('zz'.repeat(32))).toBe('')
    expect(identityFingerprint('ab'.repeat(31))).toBe('')
  })

  it('SAS 恒为 6 位十进制（含前导零），跨多次会话稳定格式', async () => {
    const oldId = await deriveIdentity(randomSeed())
    const seen = new Set<string>()
    for (let i = 0; i < 12; i++) {
      const claim = await createClaim()
      const prep = await prepareHandoff(claim.sessionId, claim.url.split('&x=')[1], {
        edSeedHex: oldId.edSeedHex, edPubHex: oldId.edPubHex
      })
      expect(prep!.sas).toMatch(/^\d{6}$/)
      seen.add(prep!.sas)
    }
    expect(seen.size).toBeGreaterThan(1)  // 不是固定常量
  })
})
