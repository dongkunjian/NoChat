import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { decryptFrom, deriveIdentity } from '../core/crypto'
import {
  clearAll, getMessage, listMessages, putContact, putMessage, saveIdentity
} from '../core/db'
import { buildSignedEvent, jsonToBody, recallTags } from '../core/events'
import { EVENT_KIND } from '../core/types'
import type { IdentityKeys, Message, WireEvent } from '../core/types'
import { relay } from '../core/relay'
import { deleteMessageLocal, recallMessage, receiveEvent, sendDM } from '../core/chat'

async function useIdentity(id: IdentityKeys): Promise<void> {
  await saveIdentity({ ...id, recoveryConfirmed: true, createdAt: Date.now() })
}

function msg(overrides: Partial<Message>): Message {
  return {
    id: 'msg-1',
    convId: 'peer',
    kind: 'dm',
    from: 'me',
    to: 'peer',
    type: 'text',
    plaintext: '原文',
    ciphertext: 'cipher',
    ts: Date.now(),
    status: 'sent',
    ...overrides,
  }
}

describe('消息能力包（批次 1）', () => {
  let A: IdentityKeys
  let B: IdentityKeys
  let published: WireEvent[]

  beforeEach(async () => {
    await clearAll()
    vi.restoreAllMocks()
    A = await deriveIdentity(randomSeed())
    B = await deriveIdentity(randomSeed())
    await useIdentity(A)
    published = []
    vi.spyOn(relay, 'publish').mockImplementation(ev => { published.push(ev); return true })
    vi.spyOn(relay, 'hasConnection').mockReturnValue(false)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('撤回 2 分钟边界：<=120s 成功，>120s 拒绝', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const now = new Date('2026-12-14T10:00:00Z').getTime()
    vi.setSystemTime(now)

    const ok = msg({ id: 'recall-ok', from: A.edPubHex, to: B.edPubHex, convId: B.edPubHex, ts: now - 120_000 })
    await putMessage(ok)
    expect(await recallMessage(ok)).toBe(true)
    expect(ok.recalled).toBe(true)
    expect(ok.plaintext).toBe('')
    expect(published).toHaveLength(1)
    expect(published[0].kind).toBe(EVENT_KIND.MSG_RECALL)
    expect(published[0].tags.find(t => t[0] === 'e')?.[1]).toBe('recall-ok')

    const late = msg({ id: 'recall-late', from: A.edPubHex, to: B.edPubHex, convId: B.edPubHex, ts: now - 120_001 })
    await putMessage(late)
    expect(await recallMessage(late)).toBe(false)
    expect(late.recalled).toBeUndefined()
    expect(published).toHaveLength(1)
  })

  it('重复撤回幂等：本机不重复发布，接收端重复 1030 不重复处理', async () => {
    const m = msg({ id: 'recall-idem', from: A.edPubHex, to: B.edPubHex, convId: B.edPubHex })
    await putMessage(m)
    expect(await recallMessage(m)).toBe(true)
    expect(await recallMessage(m)).toBe(true)
    expect(published).toHaveLength(1)

    // 接收端：B 发来针对本地消息的撤回，重复投递仍是同一状态
    await putContact({ pubkey: B.edPubHex, remark: '乙', addedAt: 1 })
    const target = msg({ id: 'peer-target', convId: B.edPubHex, from: B.edPubHex, to: A.edPubHex, plaintext: '对方原文' })
    await putMessage(target)
    const ev = await buildSignedEvent(B.edSeedHex, B.edPubHex, EVENT_KIND.MSG_RECALL,
      recallTags(target.id, { toPub: A.edPubHex }), '')
    await receiveEvent(ev)
    await receiveEvent(ev)
    const got = await getMessage(target.id)
    expect(got?.recalled).toBe(true)
    expect(got?.plaintext).toBe('')
  })

  it('接收端 1030：验签通过后标记 recalled，原文与媒体不再可见；伪造签名不生效', async () => {
    await putContact({ pubkey: B.edPubHex, remark: '乙', addedAt: 1 })
    const target = msg({
      id: 'peer-secret', convId: B.edPubHex, from: B.edPubHex, to: A.edPubHex,
      plaintext: '不能给别人看的原文',
      media: { mime: 'image/png', dataUrl: 'data:image/png;base64,AAAA' },
    })
    await putMessage(target)

    const forged = await buildSignedEvent(B.edSeedHex, B.edPubHex, EVENT_KIND.MSG_RECALL,
      recallTags(target.id, { toPub: A.edPubHex }), '')
    forged.sig = '00'
    await receiveEvent(forged)
    expect((await getMessage(target.id))?.recalled).toBeUndefined()

    const ev = await buildSignedEvent(B.edSeedHex, B.edPubHex, EVENT_KIND.MSG_RECALL,
      recallTags(target.id, { toPub: A.edPubHex }), '')
    await receiveEvent(ev)
    const got = await getMessage(target.id)
    expect(got?.recalled).toBe(true)
    expect(got?.plaintext).toBe('')
    expect(got?.media).toBeUndefined()
    // 记录还在，不删除（保留时间与气泡位置）
    expect(got?.ts).toBe(target.ts)
  })

  it('引用/转发元数据随消息往返（replyTo/forwarded/forwardFrom）', async () => {
    // sendDM 走统一出站队列；这里让队列立即投递并捕获 wire 事件。
    vi.spyOn(relay, 'hasConnection').mockReturnValue(true)
    vi.spyOn(relay, 'publishWithAck').mockImplementation(async ev => {
      published.push(ev)
      return { id: ev.id, status: 'delivered' } as any
    })
    await putContact({
      pubkey: B.edPubHex,
      remark: '乙',
      addedAt: 1,
      profile: {
        pubkey: B.edPubHex, xpub: B.xPubHex, displayName: '乙', realName: '', avatar: '', bio: '',
        sig: '', updatedAt: 1,
      },
    })

    const sent = await sendDM(B.edPubHex, {
      type: 'text', text: '转发并引用', replyTo: 'origin-id', forwarded: true, forwardFrom: '甲',
    })
    expect(sent.replyTo).toBe('origin-id')
    expect(sent.forwarded).toBe(true)
    expect(sent.forwardFrom).toBe('甲')

    await new Promise(r => setTimeout(r, 20))
    const ev = published.find(e => e.kind === EVENT_KIND.DM)
    expect(ev).toBeTruthy()
    const body = jsonToBody(await decryptFrom(B.xSeedHex, ev!.content))
    expect(body.replyTo).toBe('origin-id')
    expect(body.forwarded).toBe(true)
    expect(body.forwardFrom).toBe('甲')

    // 换成接收端 B 的身份，走真实接收路径，元数据必须落库
    await clearAll()
    await useIdentity(B)
    await putContact({ pubkey: A.edPubHex, remark: '甲', addedAt: 1 })
    const received = await receiveEvent(ev!)
    expect(received).toBeTruthy()
    expect(received!.replyTo).toBe('origin-id')
    expect(received!.forwarded).toBe(true)
    expect(received!.forwardFrom).toBe('甲')
    expect((await getMessage(received!.id))?.replyTo).toBe('origin-id')
  })

  it('删除单条只删本机记录：刷新后列表不再返回，其他消息保留', async () => {
    const a = msg({ id: 'del-a', convId: 'peer', from: A.edPubHex })
    const b = msg({ id: 'del-b', convId: 'peer', from: A.edPubHex })
    await putMessage(a)
    await putMessage(b)
    expect((await listMessages('peer')).map(m => m.id)).toEqual(['del-a', 'del-b'])

    await deleteMessageLocal(a)
    const left = await listMessages('peer')
    expect(left.map(m => m.id)).toEqual(['del-b'])
    expect(await getMessage('del-a')).toBeUndefined()
  })
})
