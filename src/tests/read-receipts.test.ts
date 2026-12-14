// MSG-25 已读回执：单聊/群聊、乱序幂等、伪造与不存在 upTo、旧客户端忽略。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity, encryptFor, makeGroupKey } from '../core/crypto'
import { clearAll, listMessages, putContact, putGroup, putMessage, saveIdentity } from '../core/db'
import { buildSignedEvent } from '../core/events'
import { EVENT_KIND, type Group, type IdentityKeys, type Message, type Profile, type WireEvent } from '../core/types'
import { relay } from '../core/relay'
import { receiveEvent, sendReadReceipt, sendDM } from '../core/chat'
import { loadReadTable, countReadersAt } from '../core/read-receipts'

async function useIdentity(id: IdentityKeys): Promise<void> {
  await saveIdentity({ ...id, recoveryConfirmed: true, createdAt: Date.now() })
}
function card(id: IdentityKeys, name: string): Profile {
  return { pubkey: id.edPubHex, xpub: id.xPubHex, displayName: name, realName: '', avatar: '', bio: '', sig: '', updatedAt: 1 }
}
function msg(overrides: Partial<Message>): Message {
  return {
    id: 'm1', convId: 'peer', kind: 'dm', from: 'peer', to: 'me', type: 'text',
    plaintext: 'hi', ciphertext: 'c', ts: Date.now(), status: 'sent', ...overrides,
  }
}

describe('MSG-25 已读回执', () => {
  let A: IdentityKeys
  let B: IdentityKeys
  let C: IdentityKeys
  let published: WireEvent[]

  beforeEach(async () => {
    await clearAll()
    vi.restoreAllMocks()
    A = await deriveIdentity(randomSeed())
    B = await deriveIdentity(randomSeed())
    C = await deriveIdentity(randomSeed())
    await useIdentity(A)
    published = []
    vi.spyOn(relay, 'publish').mockImplementation(ev => { published.push(ev); return true })
  })
  afterEach(() => vi.restoreAllMocks())

  it('单聊：B 回执 → A 的本机已读表记录 B 读到 m1', async () => {
    await putContact({ pubkey: B.edPubHex, remark: '', profile: card(B, '乙'), addedAt: 1 })
    await putMessage(msg({ id: 'm1', convId: B.edPubHex, from: A.edPubHex, to: B.edPubHex }))

    await useIdentity(B)
    await putContact({ pubkey: A.edPubHex, remark: '', profile: card(A, '甲'), addedAt: 1 })
    // B 本地也要有这条收到的消息
    const m1ts = Date.now() - 1000
    await putMessage(msg({ id: 'm1', convId: A.edPubHex, from: A.edPubHex, to: B.edPubHex, ts: m1ts }))
    expect(await sendReadReceipt(A.edPubHex, 'm1')).toBe(true)
    const ev = published.find(e => e.kind === EVENT_KIND.MSG_READ)!
    expect(ev.tags).toContainEqual(['p', A.edPubHex])
    expect(ev.content).not.toContain(A.edPubHex) // 加密后看不到明文 convId

    await useIdentity(A)
    await putContact({ pubkey: B.edPubHex, remark: '', profile: card(B, '乙'), addedAt: 1 })
    await putMessage(msg({ id: 'm1', convId: B.edPubHex, from: A.edPubHex, to: B.edPubHex, ts: m1ts }))
    expect(await receiveEvent(ev)).toBeNull()
    expect(await listMessages(B.edPubHex)).toHaveLength(1) // 回执不产生消息
    const table = await loadReadTable(B.edPubHex)
    expect(table[B.edPubHex].upTo).toBe('m1')
    expect(table[B.edPubHex].msgTs).toBe(m1ts)
    expect(countReadersAt(table, A.edPubHex, m1ts)).toBe(1)
  })

  it('乱序/重复：m2 已读后 m1 回执不倒退', async () => {
    const t0 = Date.now()
    await putMessage(msg({ id: 'm1', convId: B.edPubHex, from: A.edPubHex, to: B.edPubHex, ts: t0 }))
    await putMessage(msg({ id: 'm2', convId: B.edPubHex, from: A.edPubHex, to: B.edPubHex, ts: t0 + 1000 }))
    await putContact({ pubkey: B.edPubHex, remark: '', profile: card(B, '乙'), addedAt: 1 })

    await useIdentity(B)
    await putContact({ pubkey: A.edPubHex, remark: '', profile: card(A, '甲'), addedAt: 1 })
    await putMessage(msg({ id: 'm1', convId: A.edPubHex, from: A.edPubHex, to: B.edPubHex, ts: t0 }))
    await putMessage(msg({ id: 'm2', convId: A.edPubHex, from: A.edPubHex, to: B.edPubHex, ts: t0 + 1000 }))
    await sendReadReceipt(A.edPubHex, 'm2')
    await sendReadReceipt(A.edPubHex, 'm1')
    const evs = published.filter(e => e.kind === EVENT_KIND.MSG_READ)

    await useIdentity(A)
    await putContact({ pubkey: B.edPubHex, remark: '', profile: card(B, '乙'), addedAt: 1 })
    await putMessage(msg({ id: 'm1', convId: B.edPubHex, from: A.edPubHex, to: B.edPubHex, ts: t0 }))
    await putMessage(msg({ id: 'm2', convId: B.edPubHex, from: A.edPubHex, to: B.edPubHex, ts: t0 + 1000 }))
    for (const ev of evs.reverse()) await receiveEvent(ev)
    const table = await loadReadTable(B.edPubHex)
    expect(table[B.edPubHex].upTo).toBe('m2')
  })

  it('伪造/不存在 upTo：非联系人回执丢弃，目标消息不存在丢弃', async () => {
    await putMessage(msg({ id: 'm1', convId: B.edPubHex, from: A.edPubHex, to: B.edPubHex }))
    // C 不是 A 的联系人，但伪造一条 p=A 的回执
    const forged = await buildSignedEvent(C.edSeedHex, C.edPubHex, EVENT_KIND.MSG_READ,
      [['p', A.edPubHex], ['v', '1']], await encryptFor(A.xPubHex, JSON.stringify({ v: '1', convId: C.edPubHex, upTo: 'm1', ts: Date.now() })))
    expect(await receiveEvent(forged)).toBeNull()
    expect(Object.keys(await loadReadTable(C.edPubHex))).toHaveLength(0)

    // 合法发送者，但 upTo 不存在
    await putContact({ pubkey: B.edPubHex, remark: '', profile: card(B, '乙'), addedAt: 1 })
    const bogus = await buildSignedEvent(B.edSeedHex, B.edPubHex, EVENT_KIND.MSG_READ,
      [['p', A.edPubHex], ['v', '1']], await encryptFor(A.xPubHex, JSON.stringify({ v: '1', convId: B.edPubHex, upTo: 'nope', ts: Date.now() })))
    expect(await receiveEvent(bogus)).toBeNull()
    expect(Object.keys(await loadReadTable(B.edPubHex))).toHaveLength(0)
  })

  it('群聊：2 人回执 → N 人已读；重复不累加', async () => {
    const gid = 'g1'
    const key = makeGroupKey()
    const g: Group = { id: gid, key, keyVersion: 1, createdAt: 1,
      members: [{ pubkey: A.edPubHex, invitedBy: A.edPubHex }, { pubkey: B.edPubHex, invitedBy: A.edPubHex }, { pubkey: C.edPubHex, invitedBy: A.edPubHex }] }
    await putGroup(g)
    const ts = Date.now()
    await putMessage(msg({ id: 'gm1', convId: gid, kind: 'group', groupId: gid, from: B.edPubHex, to: undefined, ts }))

    await useIdentity(B)
    await putGroup({ ...g, key })
    await putMessage(msg({ id: 'gm1', convId: gid, kind: 'group', groupId: gid, from: B.edPubHex, to: undefined, ts }))
    expect(await sendReadReceipt(gid, 'gm1')).toBe(true)
    const evB = published.find(e => e.kind === EVENT_KIND.MSG_READ)!

    await useIdentity(C)
    await putGroup({ ...g, key })
    await putMessage(msg({ id: 'gm1', convId: gid, kind: 'group', groupId: gid, from: B.edPubHex, to: undefined, ts }))
    expect(await sendReadReceipt(gid, 'gm1')).toBe(true)
    const evC = published.filter(e => e.kind === EVENT_KIND.MSG_READ).pop()!

    await useIdentity(A)
    await putGroup({ ...g, key })
    await putMessage(msg({ id: 'gm1', convId: gid, kind: 'group', groupId: gid, from: B.edPubHex, to: undefined, ts }))
    await receiveEvent(evB)
    await receiveEvent(evC)
    await receiveEvent(evB) // 重复
    const table = await loadReadTable(gid)
    expect(Object.keys(table).sort()).toEqual([B.edPubHex, C.edPubHex].sort())
    expect(countReadersAt(table, A.edPubHex, ts)).toBe(2)
  })

  it('不回执自己的消息；旧客户端收到 1038 只忽略，不落消息', async () => {
    await putMessage(msg({ id: 'mine', convId: B.edPubHex, from: A.edPubHex, to: B.edPubHex }))
    expect(await sendReadReceipt(B.edPubHex, 'mine')).toBe(false)

    // 旧客户端（没有 1038 分支）等价于 receiveEvent 返回 null 且消息表不变
    await putContact({ pubkey: B.edPubHex, remark: '', profile: card(B, '乙'), addedAt: 1 })
    const ev = await buildSignedEvent(B.edSeedHex, B.edPubHex, EVENT_KIND.MSG_READ,
      [['p', A.edPubHex], ['v', '1']], await encryptFor(A.xPubHex, JSON.stringify({ v: '1', convId: B.edPubHex, upTo: 'mine', ts: Date.now() })))
    expect(await receiveEvent(ev)).toBeNull()
    expect(await listMessages(B.edPubHex)).toHaveLength(1)
  })
})
