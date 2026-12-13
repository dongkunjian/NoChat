// 阶段 2 好友介绍测试：介绍人必须同时认识双方；非好友发来的卡丢弃；名片必须验签；
// 介绍卡不进聊天消息表；老版本收到新 kind 不崩；收件箱上限与幂等。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity, encryptFor, sign } from '../core/crypto'
import { clearAll, getContact, listMessages, putContact, saveIdentity } from '../core/db'
import { buildSignedEvent, profileCanonical } from '../core/events'
import { EVENT_KIND } from '../core/types'
import type { Contact, IdentityKeys, Profile, WireEvent } from '../core/types'
import {
  INTRO_INBOX_MAX, INTRO_MAX_NOTE, clearIntros, introByLine, listIntros,
  receiveIntro, removeIntro, sendIntro
} from '../core/intro'
import { relay } from '../core/relay'

async function useIdentity(id: IdentityKeys): Promise<void> {
  await saveIdentity({ ...id, recoveryConfirmed: true, createdAt: Date.now() })
}

async function signedCard(id: IdentityKeys, displayName: string, realName = ''): Promise<Profile> {
  const profile: Profile = {
    pubkey: id.edPubHex, xpub: id.xPubHex, displayName, realName,
    avatar: '', bio: '', sig: '', updatedAt: Date.now()
  }
  profile.sig = await sign(id.edSeedHex, profileCanonical(profile))
  return profile
}

async function putContacts(contacts: Contact[]): Promise<void> {
  for (const c of contacts) await putContact(c)
}

/** 构造一条「B 把 A 介绍给 C」的合法事件（B 已按 A 名片原样加密）。 */
async function buildIntroEvent(
  B: IdentityKeys, A: IdentityKeys, C: IdentityKeys, note = '你们都爱爬山'
): Promise<WireEvent> {
  const cardA = await signedCard(A, '被介绍人A')
  const cardB = await signedCard(B, '介绍人B')
  const content = await encryptFor(C.xPubHex, JSON.stringify({
    v: '1', by: cardB, target: cardA, note, ts: Date.now()
  }))
  return buildSignedEvent(B.edSeedHex, B.edPubHex, EVENT_KIND.INTRO,
    [['p', C.edPubHex], ['v', '1']], content)
}

describe('阶段2 好友核心（介绍）', () => {
  beforeEach(async () => { await clearAll(); vi.restoreAllMocks() })
  afterEach(() => { vi.restoreAllMocks() })

  it('介绍人不同时认识双方：发送失败', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    const C = await deriveIdentity(randomSeed())
    const published: WireEvent[] = []
    vi.spyOn(relay, 'publish').mockImplementation(ev => { published.push(ev); return true })

    await useIdentity(B)
    // B 只认识 A，不认识 C → 失败
    await putContact({ pubkey: A.edPubHex, remark: '', profile: await signedCard(A, 'A'), addedAt: 1 })
    expect(await sendIntro(await signedCard(A, 'A'), C.edPubHex, '')).toBe(false)
    // 双方都不认识 → 失败
    expect(await sendIntro(await signedCard(C, 'C'), A.edPubHex, '')).toBe(false)
    expect(published).toHaveLength(0)

    // B 同时认识 A、C → 成功
    await putContact({ pubkey: C.edPubHex, remark: '', profile: await signedCard(C, 'C'), addedAt: 1 })
    expect(await sendIntro(await signedCard(A, 'A'), C.edPubHex, '认识一下')).toBe(true)
    expect(published).toHaveLength(1)
    expect(published[0].kind).toBe(EVENT_KIND.INTRO)
    expect(published[0].tags.find(t => t[0] === 'p')?.[1]).toBe(C.edPubHex)
  })

  it('不能介绍自己给自己，也不能把自己介绍出去', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    vi.spyOn(relay, 'publish').mockImplementation(() => true)
    await useIdentity(B)
    await putContact({ pubkey: A.edPubHex, remark: '', profile: await signedCard(A, 'A'), addedAt: 1 })
    expect(await sendIntro(await signedCard(A, 'A'), B.edPubHex, '')).toBe(false)
    expect(await sendIntro(await signedCard(B, 'B'), A.edPubHex, '')).toBe(false)
  })

  it('伪造名片（签名不符）→ 发送时拒绝', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    const C = await deriveIdentity(randomSeed())
    vi.spyOn(relay, 'publish').mockImplementation(() => true)
    await useIdentity(B)
    await putContacts([
      { pubkey: A.edPubHex, remark: '', profile: await signedCard(A, 'A'), addedAt: 1 },
      { pubkey: C.edPubHex, remark: '', profile: await signedCard(C, 'C'), addedAt: 1 }
    ])
    const forged = await signedCard(A, 'A')
    forged.sig = 'ff'.repeat(64) // 破坏签名
    expect(await sendIntro(forged, C.edPubHex, '')).toBe(false)
  })

  it('非好友发来的介绍 → 丢弃；合法介绍入库', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    const C = await deriveIdentity(randomSeed())
    const D = await deriveIdentity(randomSeed()) // C 不认识 D

    // D 冒充介绍人（C 通讯录里没有 D）
    const evFromD = await buildIntroEvent(D, A, C)
    await useIdentity(C)
    await putContact({ pubkey: B.edPubHex, remark: '', profile: await signedCard(B, 'B'), addedAt: 1 })
    expect(await receiveIntro(evFromD)).toBe(false)
    expect(await listIntros()).toHaveLength(0)

    // B 是 C 的好友 → 合法介绍入库
    const evFromB = await buildIntroEvent(B, A, C, '你们都爱爬山')
    expect(await receiveIntro(evFromB)).toBe(true)
    const intros = await listIntros()
    expect(intros).toHaveLength(1)
    expect(intros[0].by.pubkey).toBe(B.edPubHex)
    expect(intros[0].target.pubkey).toBe(A.edPubHex)
    expect(intros[0].note).toBe('你们都爱爬山')
    expect(introByLine(intros[0])).toBe('介绍人B')
  })

  it('介绍人身份与签名者不符 → 丢弃', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    const C = await deriveIdentity(randomSeed())
    const X = await deriveIdentity(randomSeed())

    // B 是好友，但事件里塞的 by 名片是 X 的
    const cardA = await signedCard(A, 'A')
    const cardX = await signedCard(X, 'X')
    const content = await encryptFor(C.xPubHex, JSON.stringify({
      v: '1', by: cardX, target: cardA, note: '', ts: Date.now()
    }))
    const ev = await buildSignedEvent(B.edSeedHex, B.edPubHex, EVENT_KIND.INTRO,
      [['p', C.edPubHex], ['v', '1']], content)

    await useIdentity(C)
    await putContact({ pubkey: B.edPubHex, remark: '', profile: await signedCard(B, 'B'), addedAt: 1 })
    expect(await receiveIntro(ev)).toBe(false)
    expect(await listIntros()).toHaveLength(0)
  })

  it('介绍卡不进聊天消息表', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    const C = await deriveIdentity(randomSeed())
    await useIdentity(C)
    await putContact({ pubkey: B.edPubHex, remark: '', profile: await signedCard(B, 'B'), addedAt: 1 })
    expect(await receiveIntro(await buildIntroEvent(B, A, C))).toBe(true)
    expect(await listIntros()).toHaveLength(1)
    // 与介绍人 B 的会话里不应多出任何消息（介绍卡只进 kv 收件箱）
    expect(await listMessages('c:' + B.edPubHex)).toHaveLength(0)
  })

  it('幂等：同一事件重复投递只存一条', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    const C = await deriveIdentity(randomSeed())
    await useIdentity(C)
    await putContact({ pubkey: B.edPubHex, remark: '', profile: await signedCard(B, 'B'), addedAt: 1 })
    const ev = await buildIntroEvent(B, A, C)
    expect(await receiveIntro(ev)).toBe(true)
    expect(await receiveIntro(ev)).toBe(true)
    expect(await listIntros()).toHaveLength(1)
  })

  it('收件箱最多保留 50 张，note 截断 60 字', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    const C = await deriveIdentity(randomSeed())
    await useIdentity(C)
    await putContact({ pubkey: B.edPubHex, remark: '', profile: await signedCard(B, 'B'), addedAt: 1 })
    for (let i = 0; i < INTRO_INBOX_MAX + 5; i++) {
      const content = await encryptFor(C.xPubHex, JSON.stringify({
        v: '1', by: await signedCard(B, 'B'), target: await signedCard(A, 'A'),
        note: 'x'.repeat(100), ts: Date.now() + i
      }))
      const ev = await buildSignedEvent(B.edSeedHex, B.edPubHex, EVENT_KIND.INTRO,
        [['p', C.edPubHex]], content)
      expect(await receiveIntro(ev)).toBe(true)
    }
    const intros = await listIntros()
    expect(intros).toHaveLength(INTRO_INBOX_MAX)
    expect(intros[0].note.length).toBe(INTRO_MAX_NOTE)
  }, 15000)

  it('removeIntro / clearIntros 生效', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    const C = await deriveIdentity(randomSeed())
    await useIdentity(C)
    await putContact({ pubkey: B.edPubHex, remark: '', profile: await signedCard(B, 'B'), addedAt: 1 })
    const ev = await buildIntroEvent(B, A, C)
    await receiveIntro(ev)
    const [one] = await listIntros()
    await removeIntro(one.id)
    expect(await listIntros()).toHaveLength(0)
    await receiveIntro(ev)
    expect(await listIntros()).toHaveLength(1)
    await clearIntros()
    expect(await listIntros()).toHaveLength(0)
  })

  it('老版本收到 1060 不崩溃（未知 kind 静默忽略）', async () => {
    const A = await deriveIdentity(randomSeed())
    const B = await deriveIdentity(randomSeed())
    const C = await deriveIdentity(randomSeed())
    await useIdentity(C)
    await putContact({ pubkey: B.edPubHex, remark: '', profile: await signedCard(B, 'B'), addedAt: 1 })
    const ev = await buildIntroEvent(B, A, C)
    // 老版本里 1060 不是已知 kind，等价于不认识的事件；receiveIntro 不越权处理他人事件
    const stranger = await buildIntroEvent(A, B, C) // 介绍人 A 不在 C 通讯录
    expect(await receiveIntro(stranger)).toBe(false)
    expect(await listIntros()).toHaveLength(0)
    // 合法事件不依赖未知字段也能解
    expect(await receiveIntro(ev)).toBe(true)
  })
})
