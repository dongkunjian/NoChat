import { describe, it, expect } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity, encryptFor, decryptFrom, sign } from '../core/crypto'
import { profileCanonical } from '../core/events'

// 模拟手机号式握手：A 扫码拿到 B 的名片 -> A 把「我的名片+一句话」加密发给 B -> B 解开的确认是 A 本人。
// 不碰网络/IndexedDB，验证握手闭环的密码学与身份绑定。
describe('好友请求握手闭环', () => {
  const mkCard = async (k: any, name: string) => {
    const p: any = {
      pubkey: k.edPubHex, xpub: k.xPubHex, displayName: name,
      realName: '', avatar: '', bio: '', sig: '', updatedAt: Date.now()
    }
    p.sig = await sign(k.edSeedHex, profileCanonical(p))
    return p
  }

  it('请求只被被请求方解开，且名片签名可验、身份与事件签名者绑定', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    const cardA = await mkCard(A, '小王')
    const cardB = await mkCard(B, '老张')

    // A 拨号：把带自己名片的请求加密给 B 的加密公钥
    const payload = { card: cardA, greeting: '我是小王' }
    const cipher = await encryptFor(cardB.xpub, JSON.stringify(payload))

    // 中继只见密文
    expect(cipher).not.toContain('小王')

    // B 解开，验 A 名片签名，确认名片身份 == 事件发布者
    const plain = JSON.parse(await decryptFrom(B.xSeedHex, cipher))
    const { verify } = await import('../core/crypto')
    expect(await verify(plain.card.pubkey, plain.card.sig, profileCanonical(plain.card))).toBe(true)
    expect(plain.card.pubkey).toBe(A.edPubHex) // 身份绑定：名片没被换成别人
    expect(plain.greeting).toBe('我是小王')
  })

  it('无关第三者解不开请求', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    const C = await deriveIdentity(randomSeed())
    const cardB = await mkCard(B, '老张')
    const cipher = await encryptFor(cardB.xpub, 'secret handshake')
    await expect(decryptFrom(C.xSeedHex, cipher)).rejects.toThrow()
    // B 能解
    expect(await decryptFrom(B.xSeedHex, cipher)).toBe('secret handshake')
  })

  it('篡改名片后签名失效（冒充者无法伪造身份）', async () => {
    const A = await deriveIdentity(randomSeed())
    const cardA = await mkCard(A, '小王')
    const { verify } = await import('../core/crypto')
    const fake = { ...cardA, displayName: '冒充者' }
    expect(await verify(fake.pubkey, fake.sig, profileCanonical(fake))).toBe(false)
  })
})
