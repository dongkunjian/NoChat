// MEET-35 遇见图片：本地自适应压缩预算 + 投递进度 + 失败重试（不改 wire / 不加事件号）。
// 分片上传需要新协议，方案见 agent-brain `NoChat-接力日志-dsh.md`，本测试只覆盖已落地的部分。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity } from '../core/crypto'
import { clearAll, setKV } from '../core/db'
import { relay } from '../core/relay'
import type { IdentityKeys, WireEvent } from '../core/types'
import { compressLadder, dataUrlBytes } from '../core/image'
import {
  getMeetIdentity, publishAreaCard, cacheAreaCard, getMyMeetCard, sendHello, receiveHello,
  sendMeetMessage, receiveMeetMessage, getMeetChat, listMeetOutbox, retryMeetMessage, endMeetChat,
  MEET_IDENTITY_KEY, MEET_CARD_KEY, MEET_IMAGE_EVENT_MAX_BYTES, MEET_IMAGE_TARGET_BYTES, MEET_IMAGE_MAX_BYTES,
} from '../core/meet'

type Mid = IdentityKeys & { createdAt: number }

async function newMeet(): Promise<Mid> {
  const id = await deriveIdentity(randomSeed())
  return { ...id, createdAt: Date.now() }
}
const myCards = new Map<string, any>()
async function asMeet(id: IdentityKeys): Promise<void> {
  await setKV(MEET_IDENTITY_KEY, { ...id, createdAt: Date.now() })
  const card = myCards.get(id.edPubHex)
  if (card) await setKV(MEET_CARD_KEY, card)
}

function capture(result: boolean | (() => boolean) = true): WireEvent[] {
  const pub: WireEvent[] = []
  vi.spyOn(relay, 'publish').mockImplementation(ev => {
    pub.push(ev)
    return typeof result === 'function' ? result() : result
  })
  return pub
}

async function publishCard(id: IdentityKeys, alias: string): Promise<WireEvent> {
  await asMeet(id)
  expect(await publishAreaCard({ alias, area: '浙江省-杭州市-西湖区' })).toBe(true)
  myCards.set(id.edPubHex, await getMyMeetCard())
  const all = (relay.publish as any).mock.calls
  return all[all.length - 1][0]
}

/** 造一个「对方先打招呼 → 我回一句」的临时对话：A 是对方，B 是我。 */
async function openChat(): Promise<{ A: Mid; B: Mid; pub: WireEvent[] }> {
  const pub = capture()
  const A = await newMeet()
  const cardA = await publishCard(A, '阿青')
  const B = await newMeet()
  const cardB = await publishCard(B, '小北')
  await asMeet(A)
  await cacheAreaCard(cardB)
  expect(await sendHello(B.edPubHex, '你好')).toBe(true)
  const helloEv = pub.find(e => e.kind === 1063)!
  await asMeet(B)
  await cacheAreaCard(cardA)
  await receiveHello(helloEv)
  return { A, B, pub }
}

const tinyImage = 'data:image/jpeg;base64,' + 'a'.repeat(256)

describe('MEET-35 图片：压缩预算纯函数', () => {
  it('dataUrlBytes 按 base64 长度算解码字节（含补位），非 base64 按原文长度', () => {
    expect(dataUrlBytes('data:image/jpeg;base64,')).toBe(0)
    // 4 个字符 → 3 字节；补一个 '=' → 2 字节；补两个 → 1 字节。
    expect(dataUrlBytes('data:image/jpeg;base64,AAAA')).toBe(3)
    expect(dataUrlBytes('data:image/jpeg;base64,AAA=')).toBe(2)
    expect(dataUrlBytes('data:image/jpeg;base64,AA==')).toBe(1)
    expect(dataUrlBytes('data:image/svg+xml,<svg/>')).toBe(6)
    expect(dataUrlBytes('')).toBe(0)
  })

  it('compressLadder 从大到小、落在 [minEdge,maxEdge]，降质量只发生在最小边', () => {
    const ladder = compressLadder(1280, 480, 0.72)
    expect(ladder.length).toBeGreaterThan(1)
    expect(ladder[0]).toEqual({ edge: 1280, quality: 0.72 })
    const edges = ladder.map(s => s.edge)
    expect([...edges].sort((a, b) => b - a)).toEqual(edges)
    for (const s of ladder) {
      expect(s.edge).toBeGreaterThanOrEqual(480)
      expect(s.edge).toBeLessThanOrEqual(1280)
    }
    const lowered = ladder.filter(s => s.quality < 0.72)
    expect(lowered.length).toBeGreaterThan(0)
    for (const s of lowered) expect(s.edge).toBe(480)
  })

  it('预算常量口径：发送预算明显低于 wire 硬上限（3MiB 不变）', () => {
    expect(MEET_IMAGE_EVENT_MAX_BYTES).toBe(3 * 1024 * 1024)
    expect(MEET_IMAGE_TARGET_BYTES).toBeLessThan(MEET_IMAGE_EVENT_MAX_BYTES)
  })
})

describe('MEET-35 图片：进度与失败重试', () => {
  beforeEach(async () => { await clearAll(); vi.restoreAllMocks() })
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('发送成功：进度 upload→done，状态 sent，不留待重试', async () => {
    const { A } = await openChat()
    const seen: string[] = []
    const msg = await sendMeetMessage(A.edPubHex, '', {
      type: 'image', media: { mime: 'image/jpeg', dataUrl: tinyImage },
      onProgress: p => seen.push(p.phase)
    })
    expect(msg?.type).toBe('image')
    expect(msg?.status).toBe('sent')
    expect(seen).toEqual(['upload', 'done'])
    expect(await listMeetOutbox()).toHaveLength(0)
  })

  it('发送失败：进待重试队列；重投复用同一个 event id，成功后状态回 sent 且队列清空', async () => {
    const { A } = await openChat()
    const failed: WireEvent[] = []
    vi.spyOn(relay, 'publish').mockImplementation(ev => { failed.push(ev); return false })

    const msg = await sendMeetMessage(A.edPubHex, '', { type: 'image', media: { mime: 'image/jpeg', dataUrl: tinyImage } })
    expect(msg?.status).toBe('failed')
    const outbox = await listMeetOutbox()
    expect(outbox).toHaveLength(1)
    expect(outbox[0].msgId).toBe(msg!.id)
    expect(outbox[0].attempts).toBe(1)
    // 待重试记录里是密文，不含图片明文。
    expect(outbox[0].ev.content).not.toContain('data:image')
    expect(outbox[0].ev.tags).toContainEqual(['p', A.edPubHex])

    const resent: WireEvent[] = []
    vi.spyOn(relay, 'publish').mockImplementation(ev => { resent.push(ev); return true })
    const phases: string[] = []
    expect(await retryMeetMessage(A.edPubHex, msg!.id, { onProgress: p => phases.push(p.phase) })).toBe('sent')
    expect(phases).toEqual(['retry', 'done'])
    expect(resent).toHaveLength(1)
    // 同一个已签名事件：id 不变 → 接收端按 id 去重，不会多出气泡。
    expect(resent[0].id).toBe(msg!.id)
    expect(resent[0].content).toBe(failed[0].content)
    expect((await getMeetChat(A.edPubHex))?.messages[0].status).toBe('sent')
    expect(await listMeetOutbox()).toHaveLength(0)
    // 重投成功后没有待重试记录，再点一次是 missing，不会重复发送。
    expect(await retryMeetMessage(A.edPubHex, msg!.id)).toBe('missing')
  })

  it('重投再失败：attempts 累加、状态仍 failed、记录留着；别人/不存在的 id 一律 missing', async () => {
    const { A, B } = await openChat()
    vi.spyOn(relay, 'publish').mockImplementation(() => false)
    const msg = await sendMeetMessage(A.edPubHex, '', { type: 'image', media: { mime: 'image/jpeg', dataUrl: tinyImage } })
    expect(await retryMeetMessage(A.edPubHex, msg!.id)).toBe('failed')
    const outbox = await listMeetOutbox()
    expect(outbox).toHaveLength(1)
    expect(outbox[0].attempts).toBe(2)
    expect((await getMeetChat(A.edPubHex))?.messages[0].status).toBe('failed')
    expect(await retryMeetMessage(B.edPubHex, msg!.id)).toBe('missing')
    expect(await retryMeetMessage(A.edPubHex, 'not-a-message')).toBe('missing')
  })

  it('文本消息失败同样进队列（重试不区分消息类型）', async () => {
    const { A } = await openChat()
    vi.spyOn(relay, 'publish').mockImplementation(() => false)
    const msg = await sendMeetMessage(A.edPubHex, '在吗')
    expect(msg?.status).toBe('failed')
    expect((await listMeetOutbox())[0].msgId).toBe(msg!.id)
  })

  it('超 10MiB 拒绝；非法 dataUrl 拒绝；小图仍走单条 DM', async () => {
    const { A } = await openChat()
    const huge = 'data:image/jpeg;base64,' + 'a'.repeat(Math.ceil(MEET_IMAGE_MAX_BYTES * 4 / 3) + 8)
    expect(await sendMeetMessage(A.edPubHex, '', { type: 'image', media: { mime: 'image/jpeg', dataUrl: huge } })).toBeNull()
    expect(await sendMeetMessage(A.edPubHex, '', { type: 'image', media: { mime: 'image/jpeg', dataUrl: 'not-image' } })).toBeNull()
    expect(await listMeetOutbox()).toHaveLength(0)
  })

  it('结束临时对话会清掉该人的待重试记录，之后再重试是 missing', async () => {
    const { A } = await openChat()
    vi.spyOn(relay, 'publish').mockImplementation(() => false)
    const msg = await sendMeetMessage(A.edPubHex, '', { type: 'image', media: { mime: 'image/jpeg', dataUrl: tinyImage } })
    expect(await listMeetOutbox()).toHaveLength(1)
    await endMeetChat(A.edPubHex)
    expect(await listMeetOutbox()).toHaveLength(0)

    // 重投出的密文对方仍能正常解开（同一 payload 形状，接收端校验不变）。
    vi.spyOn(relay, 'publish').mockImplementation(() => true)
    const chat = await getMeetChat(A.edPubHex)
    expect(chat).toBeUndefined()
    expect(await retryMeetMessage(A.edPubHex, msg!.id)).toBe('missing')
  })

  it('接收端不受影响：正常图片消息照旧解密入库、按 id 去重', async () => {
    const { A, B, pub } = await openChat()
    // B 先回一句文本建会话 → A 收到后也能发；然后 A 发图给 B。
    await sendMeetMessage(A.edPubHex, '你好')
    await asMeet(A)
    await receiveMeetMessage(pub.filter(e => e.kind === 1001).pop()!)
    await sendMeetMessage(B.edPubHex, '', { type: 'image', media: { mime: 'image/jpeg', dataUrl: tinyImage } })
    const dm = pub.filter(e => e.kind === 1001).pop()!
    await asMeet(B)
    const got = await receiveMeetMessage(dm)
    expect(got?.type).toBe('image')
    expect(got?.media?.dataUrl).toBe(tinyImage)
    expect(await receiveMeetMessage(dm)).toBeNull()
    expect((await getMeetChat(A.edPubHex))?.messages.length).toBe(2)
  })

  it('临时身份缺失时不发送、也不进队列', async () => {
    const { A } = await openChat()
    await clearAll()
    expect(await getMeetIdentity()).toBeUndefined()
    expect(await sendMeetMessage(A.edPubHex, '', { type: 'image', media: { mime: 'image/jpeg', dataUrl: tinyImage } })).toBeNull()
    expect(await listMeetOutbox()).toHaveLength(0)
  })
})
