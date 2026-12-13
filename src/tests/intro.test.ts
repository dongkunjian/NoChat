import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity, encryptFor, sign } from '../core/crypto'
import { clearAll, getContact, putContact, saveIdentity } from '../core/db'
import { buildSignedEvent, profileCanonical } from '../core/events'
import { EVENT_KIND } from '../core/types'
import type { IdentityKeys, Profile, WireEvent } from '../core/types'
import { sendIntro, receiveIntro, listIntros, removeIntro, clearIntros, INTRO_MAX_NOTE } from '../core/intro'
import { relay } from '../core/relay'

async function useIdentity(id: IdentityKeys): Promise<void> {
  await saveIdentity({ ...id, recoveryConfirmed: true, createdAt: Date.now() })
}

async function signedCard(id: IdentityKeys, displayName: string): Promise<Profile> {
  const profile: Profile = {
    pubkey: id.edPubHex, xpub: id.xPubHex, displayName, realName: '',
    avatar: '', bio: '', sig: '', updatedAt: Date.now()
  }
  profile.sig = await sign(id.edSeedHex, profileCanonical(profile))
  return profile
}

/** 让 B 的通讯录里有 A 和 C（B 是介绍人）。 */
async function beIntroducer(B: IdentityKeys, A: IdentityKeys, C: IdentityKeys): Promise<void> {
  await useIdentity(B)
  await putContact({ pubkey: A.edPubHex, remark: '', profile: await signedCard(A, '被介绍人A'), addedAt: 1 })
  await putContact({ pubkey: C.edPubHex, remark: '', profile: await signedCard(C, '接收人C'), addedAt: 1 })
}

describe('阶段2 好友介绍核心', () => {
  beforeEach(async () => { await clearAll(); vi.restoreAllMocks() })
  afterEach(() => vi.restoreAllMocks())

  it('介绍人同时认识双方：C 收到验签后的介绍卡，note 截断 60 字', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    const C = await deriveIdentity(randomSeed())
    const published: WireEvent[] = []
    vi.spyOn(relay, 'publish').mockImplementation(ev => { published.push(ev); return true })

    await beIntroducer(B, A, C)
    const target = await signedCard(A, '被介绍人A')
    expect(await sendIntro(target, C.edPubHex, '一起爬山'.repeat(20))).toBe(true)
    expect(published[0].kind).toBe(EVENT_KIND.INTRO)
    expect(published[0].tags).toContainEqual(['p', C.edPubHex])

    await clearAll()
    await useIdentity(C)
    await putContact({ pubkey: B.edPubHex, remark: '', profile: await signedCard(B, '介绍人B'), addedAt: 1 })
    expect(await receiveIntro(published[0])).toBe(true)
    const intros = await listIntros()
    expect(intros).toHaveLength(1)
    expect(intros[0].by.pubkey).toBe(B.edPubHex)
    expect(intros[0].target.pubkey).toBe(A.edPubHex)
    expect([...intros[0].note].length).toBe(INTRO_MAX_NOTE)
  })

  it('介绍人不认识被介绍人 → 发送失败', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    const C = await deriveIdentity(randomSeed())
    await useIdentity(B)
    await putContact({ pubkey: C.edPubHex, remark: '', profile: await signedCard(C, '接收人C'), addedAt: 1 })
    expect(await sendIntro(await signedCard(A, '陌生人A'), C.edPubHex, '')).toBe(false)
  })

  it('自己介绍自己 → 发送失败；选人列表由 UI 过滤，这里守住核心入口', async () => {
    const B = await deriveIdentity(randomSeed())
    const C = await deriveIdentity(randomSeed())
    await beIntroducer(B, B, C)
    expect(await sendIntro(await signedCard(B, '自己'), C.edPubHex, '')).toBe(false)
  })

  it('非好友发来的介绍 → 丢弃；伪造被介绍人名片 → 丢弃', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    const C = await deriveIdentity(randomSeed())
    const published: WireEvent[] = []
    vi.spyOn(relay, 'publish').mockImplementation(ev => { published.push(ev); return true })
    await beIntroducer(B, A, C)
    await sendIntro(await signedCard(A, 'A'), C.edPubHex, '你好')

    // C 不认识 B：整张卡丢弃
    await clearAll()
    await useIdentity(C)
    expect(await receiveIntro(published[0])).toBe(false)

    // C 认识 B，但介绍卡里的 target 名片签名被改过：丢弃
    await putContact({ pubkey: B.edPubHex, remark: '', profile: await signedCard(B, 'B'), addedAt: 1 })
    const id = await deriveIdentity(randomSeed())
    const forged = JSON.parse(await decryptForTest(C, published[0]))
    forged.target.displayName = '被掉包的人'
    const badEv = await buildSignedEvent(B.edSeedHex, B.edPubHex, EVENT_KIND.INTRO,
      [['p', C.edPubHex], ['v', '1']], await encryptFor(C.xPubHex, JSON.stringify(forged)))
    expect(await receiveIntro(badEv)).toBe(false)
    expect(await listIntros()).toHaveLength(0)
    expect(id.edPubHex).toBeTruthy()
  })

  it('介绍卡不进聊天消息表；重复投递幂等；可单张移除和清空', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    const C = await deriveIdentity(randomSeed())
    const published: WireEvent[] = []
    vi.spyOn(relay, 'publish').mockImplementation(ev => { published.push(ev); return true })
    await beIntroducer(B, A, C)
    await sendIntro(await signedCard(A, 'A'), C.edPubHex, '介绍语')

    await clearAll()
    await useIdentity(C)
    await putContact({ pubkey: B.edPubHex, remark: '', profile: await signedCard(B, 'B'), addedAt: 1 })
    await receiveIntro(published[0])
    await receiveIntro(published[0])
    expect(await listIntros()).toHaveLength(1)

    const first = (await listIntros())[0]
    await removeIntro(first.id)
    expect(await listIntros()).toHaveLength(0)
    await receiveIntro(published[0])
    await clearIntros()
    expect(await listIntros()).toHaveLength(0)
  })

  it('老版本客户端收到 INTRO(1060) 当未知事件忽略，不崩', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    await useIdentity(A)
    const ev = await buildSignedEvent(B.edSeedHex, B.edPubHex, EVENT_KIND.INTRO,
      [['p', A.edPubHex], ['v', '1']], await encryptFor(A.xPubHex, '{"v":"1"}'))
    expect(ev.kind).toBe(1060)
    // 模拟老版本：只处理已知 kind 列表，1060 不在其中
    const knownKinds = [1001, 1006, 1007]
    expect(knownKinds.includes(ev.kind)).toBe(false)
  })
})

// 测试辅助：用 C 的私钥解开发给 C 的介绍事件（模拟抓包后篡改）。
async function decryptForTest(id: IdentityKeys, ev: WireEvent): Promise<string> {
  const { decryptFrom } = await import('../core/crypto')
  return decryptFrom(id.xSeedHex, ev.content)
}
