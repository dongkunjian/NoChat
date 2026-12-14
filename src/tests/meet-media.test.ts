// MEET-35 真分片：1065 加密清单 + 1066 加密分片；32KiB/片，单图上限 10MiB。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity } from '../core/crypto'
import { clearAll, getKV, listKVEntries, setKV, delKV } from '../core/db'
import { relay } from '../core/relay'
import type { IdentityKeys, WireEvent } from '../core/types'
import { EVENT_KIND } from '../core/types'
import {
  getMeetIdentity, publishAreaCard, cacheAreaCard, getMyMeetCard, sendHello, receiveHello,
  sendMeetMessage, receiveMeetMessage, receiveMeetMediaManifest, receiveMeetMediaChunk,
  getMeetChat, listMeetOutbox, retryMeetMessage, endMeetChat, pruneExpired,
  MEET_IDENTITY_KEY, MEET_CARD_KEY, MEET_MEDIA_PREFIX, MEET_IMAGE_TARGET_BYTES,
  MEET_IMAGE_CHUNK_BYTES, MEET_MEDIA_TTL,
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
  vi.spyOn(relay, 'publish').mockImplementation(ev => { pub.push(ev); return typeof result === 'function' ? result() : result })
  return pub
}
async function publishCard(id: IdentityKeys, alias: string): Promise<WireEvent> {
  await asMeet(id)
  expect(await publishAreaCard({ alias, area: '浙江省-杭州市-西湖区' })).toBe(true)
  myCards.set(id.edPubHex, await getMyMeetCard())
  const all = (relay.publish as any).mock.calls
  return all[all.length - 1][0]
}
async function openChat(): Promise<{ sender: Mid; recipient: Mid; pub: WireEvent[] }> {
  const pub = capture()
  const sender = await newMeet()
  const recipient = await newMeet()
  // recipient 先发招呼，sender 回一句建立临时对话。
  const cardR = await publishCard(recipient, '小北')
  const cardS = await publishCard(sender, '阿青')
  await asMeet(recipient)
  await cacheAreaCard(cardS)
  expect(await sendHello(sender.edPubHex, '你好')).toBe(true)
  const helloEv = pub.find(e => e.kind === 1063)!
  await asMeet(sender)
  await cacheAreaCard(cardR)
  await receiveHello(helloEv)
  return { sender, recipient, pub }
}
/** 700KiB 明文，强制走分片（>512KiB 单条阈值）。 */
const bigBytes = 700 * 1024
const bigBody = 'A'.repeat(Math.ceil(bigBytes / 3) * 4)
const bigImage = 'data:image/jpeg;base64,' + bigBody

function mediaEvents(pub: WireEvent[]) {
  return pub.filter(e => e.kind === EVENT_KIND.MEET_MEDIA_MANIFEST || e.kind === EVENT_KIND.MEET_MEDIA_CHUNK)
}

describe('MEET-35 真分片：发送', () => {
  beforeEach(async () => { await clearAll(); vi.restoreAllMocks() })
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('大图自动走 1065+1066，32KiB/片，进度到 100，状态 sent', async () => {
    const { sender, recipient } = await openChat()
    const seen: number[] = []
    const msg = await sendMeetMessage(recipient.edPubHex, '', {
      type: 'image', media: { mime: 'image/jpeg', dataUrl: bigImage },
      onProgress: p => { if (p.phase === 'upload') seen.push(p.percent) },
    })
    expect(msg?.status).toBe('sent')
    const evs = mediaEvents((relay.publish as any).mock.calls.map((c: any[]) => c[0]))
    const manifest = evs.filter(e => e.kind === EVENT_KIND.MEET_MEDIA_MANIFEST)
    const chunks = evs.filter(e => e.kind === EVENT_KIND.MEET_MEDIA_CHUNK)
    expect(manifest).toHaveLength(1)
    expect(chunks.length).toBe(Math.ceil(bigBytes / MEET_IMAGE_CHUNK_BYTES))
    expect(chunks.length).toBeGreaterThan(1)
    expect(seen[seen.length - 1]).toBe(100)
    // 中继只看到密文，不含 data:image 明文。
    expect(manifest[0].content).not.toContain('data:image')
    expect(chunks[0].content).not.toContain('data:image')
    expect(await listMeetOutbox()).toHaveLength(0)
    expect((await getMeetChat(recipient.edPubHex))?.messages[0].id).toBe(msg!.id)
  })

  it('分片发送失败：整批进 outbox；重投整批后接收端可组装', async () => {
    const { sender, recipient } = await openChat()
    vi.spyOn(relay, 'publish').mockImplementation(() => false)
    const msg = await sendMeetMessage(recipient.edPubHex, '', { type: 'image', media: { mime: 'image/jpeg', dataUrl: bigImage } })
    expect(msg?.status).toBe('failed')
    const outbox = await listMeetOutbox()
    expect(outbox).toHaveLength(1)
    expect(outbox[0].msgId).toBe(msg!.id)
    expect(outbox[0].evs!.length).toBeGreaterThan(2)

    const resent: WireEvent[] = []
    vi.spyOn(relay, 'publish').mockImplementation(ev => { resent.push(ev); return true })
    expect(await retryMeetMessage(recipient.edPubHex, msg!.id)).toBe('sent')
    expect(resent).toHaveLength(outbox[0].evs!.length)
    expect(await listMeetOutbox()).toHaveLength(0)

    // 接收端按清单 event id 产出一条图片消息。
    await asMeet(recipient)
    const manifestEv = resent.find(e => e.kind === EVENT_KIND.MEET_MEDIA_MANIFEST)!
    expect(await receiveMeetMediaManifest(manifestEv)).toBe(true)
    let got = null
    for (const ev of resent.filter(e => e.kind === EVENT_KIND.MEET_MEDIA_CHUNK)) got = await receiveMeetMediaChunk(ev)
    expect(got?.type).toBe('image')
    expect(got?.id).toBe(msg!.id)
    expect(got?.media?.dataUrl.startsWith('data:image/jpeg;base64,')).toBe(true)
  })
})

describe('MEET-35 真分片：接收', () => {
  beforeEach(async () => { await clearAll(); vi.restoreAllMocks() })
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('收齐后组装并入库；重复片/重复清单不多出气泡', async () => {
    const { recipient } = await openChat()
    await sendMeetMessage(recipient.edPubHex, '', { type: 'image', media: { mime: 'image/jpeg', dataUrl: bigImage } })
    const evs = mediaEvents((relay.publish as any).mock.calls.map((c: any[]) => c[0]))
    const manifest = evs.find(e => e.kind === EVENT_KIND.MEET_MEDIA_MANIFEST)!
    const chunks = evs.filter(e => e.kind === EVENT_KIND.MEET_MEDIA_CHUNK)

    await asMeet(recipient)
    expect(await receiveMeetMediaManifest(manifest)).toBe(true)
    // 重复清单保留已收片（先收 2 片再重复清单）。
    await receiveMeetMediaChunk(chunks[0])
    await receiveMeetMediaChunk(chunks[1])
    expect(await receiveMeetMediaManifest(manifest)).toBe(true)
    let got = null
    for (let i = 2; i < chunks.length; i++) got = await receiveMeetMediaChunk(chunks[i])
    expect(got?.type).toBe('image')
    expect(got?.media?.mime).toBe('image/jpeg')
    expect(got?.media?.dataUrl.length).toBeGreaterThan(MEET_IMAGE_TARGET_BYTES)
    expect(await receiveMeetMediaChunk(chunks[chunks.length - 1])).toBeNull()
    const chat = await getMeetChat(evs.find(e => e.kind === EVENT_KIND.MEET_MEDIA_MANIFEST)!.pub)
    expect(chat?.messages.filter(m => m.type === 'image')).toHaveLength(1)
  })

  it('缺片不收；10 分钟过期清缓冲；结束会话清缓冲', async () => {
    const { recipient } = await openChat()
    await sendMeetMessage(recipient.edPubHex, '', { type: 'image', media: { mime: 'image/jpeg', dataUrl: bigImage } })
    const evs = mediaEvents((relay.publish as any).mock.calls.map((c: any[]) => c[0]))
    const manifest = evs.find(e => e.kind === EVENT_KIND.MEET_MEDIA_MANIFEST)!
    await asMeet(recipient)
    await receiveMeetMediaManifest(manifest)
    const bufKey = (await listKVEntries(MEET_MEDIA_PREFIX))[0].key
    // 只收一半：不产生消息。
    const chunks = evs.filter(e => e.kind === EVENT_KIND.MEET_MEDIA_CHUNK)
    for (const ev of chunks.slice(0, Math.max(1, chunks.length - 1))) {
      expect(await receiveMeetMediaChunk(ev)).toBeNull()
    }
    expect((await getMeetChat(evs[0].pub))?.messages || []).toHaveLength(0)

    // 手动把 createdAt 拨老 → prune 清掉。
    const buf = await getKV<any>(bufKey)
    await setKV(bufKey, { ...buf, createdAt: Date.now() - MEET_MEDIA_TTL - 1000 })
    await pruneExpired()
    expect(await getKV(bufKey)).toBeUndefined()

    // 再收一份，结束会话直接清。
    await receiveMeetMediaManifest(manifest)
    expect(await listKVEntries(MEET_MEDIA_PREFIX)).toHaveLength(1)
    await endMeetChat(evs[0].pub)
    expect(await listKVEntries(MEET_MEDIA_PREFIX)).toHaveLength(0)
  })
})
