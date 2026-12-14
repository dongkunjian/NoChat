import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { randomSeed, bytesToPhrase, phraseToBytes } from '../core/mnemonic'
import { deriveIdentity, fromHex, toB64, toHex } from '../core/crypto'
import { relay } from '../core/relay'
import { createClaim, approveHandoff, waitForHandoff } from '../core/handoff'
import type { WireEvent } from '../core/types'
import { verifyEvent } from '../core/events'

// 多设备身份交接的全链路测试。
// 角色：新设备（无身份，发起二维码）、老设备（有身份，扫码批准）、中继（只见密文）。
function relayHarness() {
  let handlers: Set<(ev: WireEvent) => void> = new Set()
  let published: WireEvent[] = []
  // 订阅口径也记下来：主网中继只索引 NIP-01 的 p，不索引自定义 claim 标签（2026-12-15 线上实证）
  const subs: { tag: string; value: string; subId: string }[] = []
  vi.spyOn(relay, 'hasConnection').mockReturnValue(true)
  vi.spyOn(relay, 'publish').mockImplementation((ev: WireEvent) => { published.push(ev); return true })
  vi.spyOn(relay, 'onEvent').mockImplementation((h: any) => { handlers.add(h); return () => handlers.delete(h) })
  vi.spyOn(relay, 'openTaggedSubscription').mockImplementation(((tag: string, value: string, subId: string) => { subs.push({ tag, value, subId }) }) as any)
  vi.spyOn(relay, 'closeSubscription').mockImplementation(() => {})
  return {
    deliver(ev: WireEvent) { handlers.forEach(h => h(ev)) },
    get published() { return published },
    get subs() { return subs }
  }
}

// 等待交接回调拿到结果（慢盘上 50ms 固定等待不够，事件会先于监听就绪丢失）
async function waitUntil(fn: () => boolean, timeoutMs = 5000): Promise<boolean> {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    if (fn()) return true
    await new Promise(r => setTimeout(r, 10))
  }
  return false
}
describe('新设备发起 + 老设备批准 的身份交接协议', () => {
  beforeEach(() => { vi.restoreAllMocks() })
  afterEach(() => { vi.restoreAllMocks() })

  it('完整闭环：二维码不含身份 → 老设备加密批准 → 新设备解密还原同一身份', async () => {
    const net = relayHarness()
    // 老设备身份
    const oldSeed = randomSeed()
    const oldPhrase = bytesToPhrase(oldSeed)
    const oldId = await deriveIdentity(oldSeed)

    // 1) 新设备生成二维码（无身份）
    const claim = await createClaim('https://fork.example.github.io/NoChat')
    expect(claim.url).toContain('/#/add-device?s=')
    expect(claim.url).toContain('fork.example.github.io')
    // 关键安全：二维码里绝不能出现 12 词、身份公钥、私钥
    expect(claim.url).not.toContain(oldPhrase.split(' ')[0])
    expect(claim.url).not.toContain(oldId.edPubHex)
    expect(claim.url).not.toContain('p=') // 不是老的 /pair?p= 明文身份码链接

    // 2) 新设备开始等待（注册监听）
    let gotPhrase = ''
    let gotPub = ''
    const cancel = waitForHandoff(claim.sessionId, claim.xSeedHex, (phrase, fromPub) => {
      gotPhrase = phrase; gotPub = fromPub
    }, 5000)
    await new Promise(r => setTimeout(r, 50)) // 等 importKey 完成
    // 订阅必须走中继真正索引的 #p（发给新设备临时公钥），不能只靠自定义 claim 标签
    expect(net.subs.some(x => x.tag === 'p' && x.value === claim.xPubHex)).toBe(true)
    expect(net.subs.some(x => x.tag === 'claim')).toBe(false)

    // 3) 老设备批准（用老身份签名）
    const xB64url = claim.url.split('&x=')[1]
    const ok = await approveHandoff(claim.sessionId, xB64url, oldPhrase, oldId.edSeedHex, oldId.edPubHex)
    expect(ok).toBe(true)

    // 4) 中继上只有一条交接事件
    expect(net.published.length).toBe(1)
    const ev = net.published[0]
    expect(ev.kind).toBe(1016)
    expect(ev.tags.some(t => t[0] === 'claim' && t[1] === claim.sessionId)).toBe(true)
    // 载荷必须带标准 p 标签，否则新设备按 #p 订阅收不到（主网中继不索引 claim）
    expect(ev.tags.some(t => t[0] === 'p' && t[1] === claim.xPubHex)).toBe(true)
    // 中继看不到明文身份码
    expect(ev.content).not.toContain(oldPhrase.split(' ')[0])
    // 事件签名有效
    expect(await verifyEvent(ev)).toBe(true)

    // 5) 送达新设备 → 解密还原
    net.deliver(ev)
    await waitUntil(() => gotPhrase !== '')
    cancel()

    expect(gotPhrase).toBe(oldPhrase)
    expect(gotPub).toBe(oldId.edPubHex)
    // 新设备凭身份码还原出完全相同的身份
    const newId = await deriveIdentity(phraseToBytes(gotPhrase))
    expect(newId.edPubHex).toBe(oldId.edPubHex)
    expect(newId.xSeedHex).toBe(oldId.xSeedHex)
  })

  it('session 不匹配：别的设备的交接事件必须被忽略', async () => {
    const net = relayHarness()
    const oldSeed = randomSeed()
    const oldPhrase = bytesToPhrase(oldSeed)
    const oldId = await deriveIdentity(oldSeed)
    const claim = await createClaim()

    let gotPhrase = ''
    const cancel = waitForHandoff(claim.sessionId, claim.xSeedHex, p => { gotPhrase = p }, 3000)
    await new Promise(r => setTimeout(r, 50))

    // 老设备发给「另一个 session」的事件
    const xB64url = claim.url.split('&x=')[1]
    await approveHandoff('another-session-id', xB64url, oldPhrase, oldId.edSeedHex, oldId.edPubHex)
    net.deliver(net.published[0])
    await new Promise(r => setTimeout(r, 300))
    cancel()
    expect(gotPhrase).toBe('')
  })

  it('用错误的临时私钥解不开（密文 confidentiality）', async () => {
    const net = relayHarness()
    const oldSeed = randomSeed()
    const oldPhrase = bytesToPhrase(oldSeed)
    const oldId = await deriveIdentity(oldSeed)
    const claim = await createClaim()
    const xB64url = claim.url.split('&x=')[1]
    await approveHandoff(claim.sessionId, xB64url, oldPhrase, oldId.edSeedHex, oldId.edPubHex)

    // 用另一台新设备的私钥去解 → 解不开
    const other = await createClaim()
    let gotPhrase = ''
    const cancel = waitForHandoff(claim.sessionId, other.xSeedHex, p => { gotPhrase = p }, 2000)
    await new Promise(r => setTimeout(r, 50))
    net.deliver(net.published[0])
    await new Promise(r => setTimeout(r, 300))
    cancel()
    expect(gotPhrase).toBe('')
  })

  it('二维码里临时 xPub 每次都不同（一次性密钥）', async () => {
    const a = await createClaim()
    const b = await createClaim()
    expect(a.sessionId).not.toBe(b.sessionId)
    expect(a.xPubHex).not.toBe(b.xPubHex)
  })
})
