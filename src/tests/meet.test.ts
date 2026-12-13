import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity } from '../core/crypto'
import { clearAll, getKV, setKV } from '../core/db'
import { listRequests } from '../core/db'
import { listMessages } from '../core/chat'
import { relay } from '../core/relay'
import type { IdentityKeys, WireEvent } from '../core/types'
import {
  getMeetIdentity, getMeetArea, publishAreaCard, revokeAreaCard,
  cacheAreaCard, removeAreaCard, listAreaCards, getMeetProfile, getMyMeetCard, getMeetStatus,
  sendHello, receiveHello, sendMeetMessage, receiveMeetMessage, receiveHelloReply,
  listNewHellos, listMeetChats, getMeetChat, markHellosSeen, markChatSeen,
  getMeetBadge, pruneExpired, muteMeetPerson, isMeetMuted,
  sendMeetFriendRequest,
  MEET_IDENTITY_KEY, MEET_CARDS_KEY, MEET_CHATS_PREFIX, MEET_CARD_KEY, MEET_HELLOS_KEY,
  MEET_CHAT_TTL,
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

function capture(): WireEvent[] {
  const pub: WireEvent[] = []
  vi.spyOn(relay, 'publish').mockImplementation(ev => { pub.push(ev); return true })
  return pub
}
async function publish(id: IdentityKeys, alias: string, tags: string[] = ['爬山', '咖啡']): Promise<WireEvent> {
  await asMeet(id)
  expect(await publishAreaCard({ alias, area: '浙江省-杭州市-西湖区', bio: '周末爬山', tags })).toBe(true)
  myCards.set(id.edPubHex, await getMyMeetCard())
  const all = (relay.publish as any).mock.calls
  return all[all.length - 1][0]
}

describe('阶段3 遇见核心（v1.1）', () => {
  beforeEach(async () => { await clearAll(); vi.restoreAllMocks() })
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('区域手选、不调用 geolocation；名片事件不含真实身份/精确坐标', async () => {
    const getPosition = vi.fn()
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: getPosition } })
    const real = await deriveIdentity(randomSeed())
    await setKV('identity', { ...real, recoveryConfirmed: true, createdAt: Date.now() })
    const pub = capture()
    const A = await newMeet()
    const ev = await publish(A, '阿青')
    expect(getPosition).not.toHaveBeenCalled()
    expect(await getMeetArea()).toBe('浙江省-杭州市-西湖区')
    const wire = JSON.stringify(ev)
    expect(ev.kind).toBe(1061)
    expect(ev.tags).toContainEqual(['a', '浙江省-杭州市-西湖区'])
    expect(wire).not.toContain(real.edPubHex)
    expect(wire).not.toContain(real.xPubHex)
    expect(wire).not.toContain('30.2')
    expect(wire).not.toContain('120.1')
    expect(pub.length).toBeGreaterThan(0)
  })

  it('名片 24h 到期后广场移除；已有对话仍可收发，7 天无消息才清', async () => {
    const pub = capture()
    const A = await newMeet()
    const cardA = await publish(A, '阿青')
    const B = await newMeet()
    const cardB = await publish(B, '小北')

    await asMeet(A)
    await cacheAreaCard(cardB)
    expect(await listAreaCards('浙江省-杭州市-西湖区')).toHaveLength(1)
    expect(await sendHello(B.edPubHex, '你好')).toBe(true)
    const helloEv = pub.find(e => e.kind === 1063)!

    await asMeet(B)
    await cacheAreaCard(cardA)
    await receiveHello(helloEv)
    expect(await listNewHellos()).toHaveLength(1)
    const m1 = await sendMeetMessage(A.edPubHex, '你好呀')
    expect(m1).toBeTruthy()
    const dmEv = pub.find(e => e.kind === 1001)!

    await asMeet(A)
    await receiveMeetMessage(dmEv)
    expect((await getMeetChat(B.edPubHex))?.messages.length).toBe(1)
    expect(await sendMeetMessage(B.edPubHex, '还能继续')).toBeTruthy()

    // 对方名片过期：广场移除，但已有对话继续。
    const cards = (await getKV<Record<string, any>>(MEET_CARDS_KEY)) || {}
    cards[B.edPubHex] = { ...cards[B.edPubHex], expiresAt: Date.now() - 1000 }
    await setKV(MEET_CARDS_KEY, cards)
    expect(await listAreaCards('浙江省-杭州市-西湖区')).toHaveLength(0)
    expect(await sendMeetMessage(B.edPubHex, '过期也能聊')).toBeTruthy()

    // 7 天无消息 → 清理会话。
    const chat = (await getMeetChat(B.edPubHex))!
    await setKV(`${MEET_CHATS_PREFIX}${B.edPubHex}`, { ...chat, lastTs: Date.now() - MEET_CHAT_TTL - 1000 })
    const pruned = await pruneExpired()
    expect(pruned.chats).toBeGreaterThanOrEqual(1)
    expect(await getMeetChat(B.edPubHex)).toBeUndefined()
  })

  it('临时身份：有未处理招呼或进行中对话时保留；都没有且名片失效才清', async () => {
    const pub = capture()
    const A = await newMeet()
    await publish(A, '阿青')
    const B = await newMeet()
    const cardB = await publish(B, '小北')
    await asMeet(A)
    const my = (await getMyMeetCard())!
    await setKV(MEET_CARD_KEY, { ...my, expiresAt: Date.now() - 1000 })
    await setKV(MEET_HELLOS_KEY, [{
      id: 'h1', fromPub: cardB.pub, alias: '小北', avatar: '', text: '你好',
      area: '浙江省-杭州市-西湖区', ts: Date.now(), read: false, handled: false
    }])
    let pruned = await pruneExpired()
    expect(pruned.identityCleared).toBe(false)
    expect(await getMeetIdentity()).toBeTruthy()

    await setKV(MEET_HELLOS_KEY, [])
    pruned = await pruneExpired()
    expect(pruned.identityCleared).toBe(true)
    expect(await getMeetIdentity()).toBeUndefined()
    expect((await getMeetStatus()).status).toBe('expired')
    expect(pub.length).toBeGreaterThan(0)
  })

  it('未同意不能直接发消息；重复打招呼只发一次', async () => {
    const pub = capture()
    const A = await newMeet()
    await publish(A, '阿青')
    const B = await newMeet()
    const cardB = await publish(B, '小北')
    await asMeet(A)
    await cacheAreaCard(cardB)
    expect(await sendMeetMessage(B.edPubHex, '偷偷发')).toBeNull()
    expect(await sendHello(B.edPubHex, '你好')).toBe(true)
    expect(await sendHello(B.edPubHex, '再打一次')).toBe(false)
    expect(pub.filter(e => e.kind === 1063)).toHaveLength(1)
  })

  it('招呼只进 kv 收件箱，不进消息表；未读角标进入即清', async () => {
    const pub = capture()
    const A = await newMeet()
    const cardA = await publish(A, '阿青')
    const B = await newMeet()
    const cardB = await publish(B, '小北')
    await asMeet(A)
    await cacheAreaCard(cardB)
    expect(await sendHello(B.edPubHex, '你好')).toBe(true)
    const helloEv = pub.find(e => e.kind === 1063)!

    await asMeet(B)
    await cacheAreaCard(cardA)
    expect(await receiveHello(helloEv)).toBeTruthy()
    expect(await listNewHellos()).toHaveLength(1)
    expect((await getMeetBadge()).hellos).toBe(1)
    expect(await listMessages(A.edPubHex)).toHaveLength(0)
    await markHellosSeen()
    expect((await getMeetBadge()).hellos).toBe(0)
  })

  it('临时对话未读按会话清；对话消息不进普通消息表', async () => {
    const pub = capture()
    const A = await newMeet()
    const cardA = await publish(A, '阿青')
    const B = await newMeet()
    const cardB = await publish(B, '小北')
    await asMeet(A)
    await cacheAreaCard(cardB)
    await sendHello(B.edPubHex, '你好')
    const helloEv = pub.find(e => e.kind === 1063)!
    await asMeet(B)
    await cacheAreaCard(cardA)
    await receiveHello(helloEv)
    await sendMeetMessage(A.edPubHex, '你好呀')
    const dmEv = pub.find(e => e.kind === 1001)!

    await asMeet(A)
    await receiveMeetMessage(dmEv)
    expect((await getMeetBadge()).chats).toBe(1)
    await markChatSeen(B.edPubHex)
    expect((await getMeetBadge()).chats).toBe(0)
    expect(await listMessages(B.edPubHex)).toHaveLength(0)
  })

  it('名片详情只读缓存，字段白名单不含 NC/通讯录/共同好友/在线状态/精确坐标', async () => {
    const pub = capture()
    const A = await newMeet()
    const cardA = await publish(A, '阿青')
    const B = await newMeet()
    await asMeet(B)
    await cacheAreaCard(cardA)
    const profile = await getMeetProfile(A.edPubHex)
    expect(profile).toBeTruthy()
    const keys = Object.keys(profile!)
    const allowed = ['v', 'tempPub', 'xpub', 'alias', 'avatar', 'bio', 'tags', 'area', 'ts', 'expiresAt', 'sig', 'revoked', 'cachedAt', 'expired']
    for (const k of keys) expect(allowed).toContain(k)
    const text = JSON.stringify(profile)
    expect(text).toContain('阿青')
    expect(text).toContain('浙江省-杭州市-西湖区')
    expect(text).not.toContain('共同好友')
    expect(text).not.toContain('在线状态')
    expect(text).not.toContain('30.2')
    expect(pub.length).toBeGreaterThan(0)
  })

  it('下架/静音：广场移除，但已有对话继续；忽略后不再看到名片', async () => {
    const pub = capture()
    const A = await newMeet()
    const cardA = await publish(A, '阿青')
    const B = await newMeet()
    await asMeet(B)
    await cacheAreaCard(cardA)
    expect(await listAreaCards('浙江省-杭州市-西湖区')).toHaveLength(1)

    await asMeet(A)
    expect(await revokeAreaCard()).toBe(true)
    const revokeEv = pub.find(e => e.kind === 1062)!
    await asMeet(B)
    await removeAreaCard(revokeEv)
    expect(await listAreaCards('浙江省-杭州市-西湖区')).toHaveLength(0)
    expect((await getMeetProfile(A.edPubHex))?.revoked).toBe(true)

    await muteMeetPerson(A.edPubHex)
    expect(await isMeetMuted(A.edPubHex)).toBe(true)
    expect(await getMeetProfile(A.edPubHex)).toBeUndefined()
  })

  it('临时对话支持表情和图片：端到端加密、隔离消息表、非法图片拒绝', async () => {
    const pub = capture()
    const A = await newMeet()
    const cardA = await publish(A, '阿青')
    const B = await newMeet()
    const cardB = await publish(B, '小北')

    await asMeet(A)
    await cacheAreaCard(cardB)
    expect(await sendHello(B.edPubHex, '你好')).toBe(true)
    const helloEv = pub.find(e => e.kind === 1063)!

    await asMeet(B)
    await cacheAreaCard(cardA)
    await receiveHello(helloEv)
    const emoji = await sendMeetMessage(A.edPubHex, '🎉', { type: 'emoji' })
    expect(emoji?.type).toBe('emoji')
    expect(emoji?.text).toBe('🎉')

    const tinyImage = 'data:image/jpeg;base64,' + 'a'.repeat(128)
    const image = await sendMeetMessage(A.edPubHex, '', { type: 'image', media: { mime: 'image/jpeg', dataUrl: tinyImage } })
    expect(image?.type).toBe('image')
    expect(image?.media?.dataUrl).toBe(tinyImage)
    expect(await sendMeetMessage(A.edPubHex, '', { type: 'image', media: { mime: 'image/jpeg', dataUrl: 'not-image' } })).toBeNull()

    const dmEvents = pub.filter(e => e.kind === 1001)
    expect(dmEvents.length).toBeGreaterThanOrEqual(2)
    // wire 上只有密文：图片 dataUrl / 表情明文都不直接出现。
    for (const ev of dmEvents) {
      expect(ev.content).not.toContain('🎉')
      expect(ev.content).not.toContain('data:image/jpeg')
    }

    await asMeet(A)
    const gotEmoji = await receiveMeetMessage(dmEvents[dmEvents.length - 2])
    const gotImage = await receiveMeetMessage(dmEvents[dmEvents.length - 1])
    expect(gotEmoji?.type).toBe('emoji')
    expect(gotEmoji?.text).toBe('🎉')
    expect(gotImage?.type).toBe('image')
    expect(gotImage?.media?.dataUrl).toBe(tinyImage)
    expect(await listMessages(B.edPubHex)).toHaveLength(0)
  })

  it('加好友经临时通道交换真实签名名片，进入新的朋友收件箱', async () => {
    const pub = capture()
    const A = await newMeet()
    const cardA = await publish(A, '阿青')
    const B = await newMeet()
    const realB = await deriveIdentity(randomSeed())
    await asMeet(B)
    await cacheAreaCard(cardA)
    // B 的真实身份用于加好友时交换名片
    await setKV('identity', { ...realB, recoveryConfirmed: true, createdAt: Date.now() })
    expect(await sendMeetFriendRequest(A.edPubHex, '想加你')).toBe(true)
    const friendEv = pub.find(e => e.kind === 1064)!
    await asMeet(A)
    const res = await receiveHelloReply(friendEv)
    expect(res?.kind).toBe('friend')
    expect((await listRequests()).some(r => r.pub === realB.edPubHex)).toBe(true)
  })
})
