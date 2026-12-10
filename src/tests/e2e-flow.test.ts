import { describe, it, expect } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity, decryptFrom, verify } from '../core/crypto'
import { profileCanonical, buildSignedEvent, verifyEvent, dmTags, jsonToBody, bodyToJson } from '../core/events'
import { EVENT_KIND } from '../core/types'
import { sign } from '../core/crypto'

// 完整模拟两个陌生人从零建立信任到加密通信的全过程（不经任何中心）
describe('full E2E flow between two strangers', () => {
  it('A and B exchange signed cards and exchange an encrypted message, no server trusted', async () => {
    // 各自本地生成身份
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())

    // 各自签名自己的名片（含身份公钥 + 加密公钥）
    const mkCard = async (k: typeof A, name: string) => {
      const p: any = { pubkey: k.edPubHex, xpub: k.xPubHex, displayName: name, realName: '', avatar: '', bio: '', updatedAt: Date.now() }
      p.sig = await sign(k.edSeedHex, profileCanonical(p))
      return p
    }
    const cardA = await mkCard(A, '甲')
    const cardB = await mkCard(B, '乙')

    // 面对面扫码 / 电话念码交换后，各自验签对方名片
    expect(await verify(cardA.pubkey, cardA.sig, profileCanonical(cardA))).toBe(true)
    expect(await verify(cardB.pubkey, cardB.sig, profileCanonical(cardB))).toBe(true)
    // 冒充者改了名字 -> 验签失败
    const fake = { ...cardB, displayName: '假冒的乙' }
    expect(await verify(fake.pubkey, fake.sig, profileCanonical(fake))).toBe(false)

    // A 用 B 名片里的加密公钥加密一条消息，封装成签名事件
    const body = { v: '1', type: 'text' as const, text: '在吗？这是绝密内容', clientId: 'c1' }
    const { encryptFor } = await import('../core/crypto')
    const cipher = await encryptFor(cardB.xpub, bodyToJson(body as any))
    const ev = await buildSignedEvent(A.edSeedHex, A.edPubHex, EVENT_KIND.DM, dmTags(B.edPubHex), cipher)

    // 中继只看到密文：不含明文，且事件签名可验证（中继无法伪造）
    expect(ev.content).not.toContain('绝密')
    expect(await verifyEvent(ev)).toBe(true)

    // B 收到：验证事件签名 -> 用自己的私钥解密 -> 读明文
    expect(await verifyEvent(ev)).toBe(true)
    const plain = await decryptFrom(B.xSeedHex, ev.content)
    expect(jsonToBody(plain).text).toBe('在吗？这是绝密内容')

    // 第三者 C 即使拿到密文也解不开
    const C = await deriveIdentity(randomSeed())
    await expect(decryptFrom(C.xSeedHex, ev.content)).rejects.toThrow()
  })
})
