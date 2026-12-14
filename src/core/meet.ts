// 遇见·陌生交友（阶段 3 / v1.1）：临时身份、区域名片、打招呼、临时对话。
// 铁律：不读 GPS、不暴露真实 NC 号/通讯录/共同好友/在线状态；全部数据只进 kv，不动 schema。
import { getKV, setKV, delKV, listKVEntries } from './db'
import { deriveIdentity, encryptFor, decryptFrom, sign, verify, sha256Hex, toB64, fromB64, toHex } from './crypto'
import { dataUrlBytes } from './image'
import { buildSignedEvent, verifyEvent, profileCanonical } from './events'
import { parseCard } from './friend'
import { replaceRequest, listRequests } from './db'
import { mySignedCard } from './friend-request'
import { EVENT_KIND, TAGS } from './types'
import type { IdentityKeys, Profile, WireEvent } from './types'
import { relay } from './relay'
import { entriesToRecord } from './capabilities'

export const MEET_IDENTITY_KEY = 'meet-identity'
export const MEET_AREA_KEY = 'meet-area'
export const MEET_CARD_KEY = 'meet-card'
export const MEET_CARDS_KEY = 'meet-cards'
export const MEET_HELLOS_KEY = 'meet-hellos'
export const MEET_CHATS_PREFIX = 'meet-chats:'
export const MEET_SENT_KEY = 'meet-sent'
export const MEET_MUTED_KEY = 'meet-muted'
export const MEET_TIP_PROFILE_KEY = 'meet-tip-profile'
export const MEET_PRIVACY_SEEN_KEY = 'meet-privacy-seen'
export const MEET_CARD_TTL = 24 * 60 * 60 * 1000
export const MEET_CHAT_TTL = 7 * 24 * 60 * 60 * 1000
export const MEET_HELLO_MAX = 50
/**
 * MEET-35：遇见图片仍是「一条 DM 事件塞整张图」，这里 3MiB 是 wire 硬上限，
 * 必须与接收端 receiveMeetMessage 的校验保持同值，改它等于改协议口径——不改。
 */
export const MEET_IMAGE_EVENT_MAX_BYTES = 3 * 1024 * 1024
/** 小图仍走单条 DM；超过这条线改走 1065/1066 分片，老端至少能收小图。 */
export const MEET_IMAGE_TARGET_BYTES = 512 * 1024
/** 分片后的单图硬上限（发送/接收同值）。 */
export const MEET_IMAGE_MAX_BYTES = 10 * 1024 * 1024
/** 每片明文大小：32KiB，base64+加密后仍低于常见中继 64KiB 事件上限。 */
export const MEET_IMAGE_CHUNK_BYTES = 32 * 1024
export const MEET_MEDIA_PREFIX = 'meet-media:'
/** 没收齐的分片缓冲 10 分钟过期，避免 kv 里攒大图。 */
export const MEET_MEDIA_TTL = 10 * 60 * 1000
export const MEET_MEDIA_MAX_CHUNKS = Math.ceil(MEET_IMAGE_MAX_BYTES / MEET_IMAGE_CHUNK_BYTES)
/** 投递失败待重试队列（只存本机 kv，不上行、不进协议）。 */
export const MEET_OUTBOX_KEY = 'meet-outbox'
export const MEET_OUTBOX_MAX = 20

export type HelloState = 'none' | 'sent' | 'replied'
export type MeetStatus = 'never' | 'offline' | 'online' | 'expired' | 'revoked'

export interface MeetIdentity extends IdentityKeys { createdAt: number }

/** 遇见名片：公开字段（化名/头像/一句话/标签/区县）；xpub 只用于加密，不在 UI 展示。 */
export interface MeetCard {
  v: '1'
  tempPub: string
  xpub: string
  alias: string
  avatar: string
  bio: string
  tags: string[]
  area: string
  ts: number
  expiresAt: number
  sig: string
}

/** 我的名片额外带本地状态：下架/关闭交友模式。 */
export interface MyMeetCard extends MeetCard { revoked?: boolean; closed?: boolean }

export interface MeetProfile extends MeetCard {
  revoked?: boolean
  cachedAt?: number
  expired: boolean
}

export interface MeetHello {
  id: string
  fromPub: string
  alias: string
  avatar: string
  text: string
  area: string
  ts: number
  read: boolean
  handled: boolean
  ignored?: boolean
}

export type MeetChatMessageType = 'text' | 'emoji' | 'image'

/** 临时对话媒体：只允许图片（本地压缩后的 dataUrl），不引入文件/语音通道。 */
export interface MeetChatMedia {
  mime: string
  dataUrl: string
}

export interface MeetChatMessage {
  id: string
  from: 'me' | 'them'
  type?: MeetChatMessageType   // 旧数据无 type，一律按 text
  media?: MeetChatMedia
  text: string
  ts: number
  status: 'sending' | 'sent' | 'failed'
}

export interface MeetChat {
  tempPub: string
  alias: string
  avatar: string
  xpub: string
  area: string
  cardExpiresAt: number
  cardRevoked?: boolean
  messages: MeetChatMessage[]
  lastTs: number
  unread: number
}

export interface MeetBadge { hellos: number; chats: number; total: number }

interface HelloPayload { v: '1'; card: MeetCard; text: string; ts: number }
interface HelloReplyPayload {
  v: '1'
  type: 'ack' | 'friend'
  from?: string
  card?: Profile
  greeting?: string
  ts: number
}
interface ChatPayload {
  v: '1'
  from: string
  type?: MeetChatMessageType
  media?: MeetChatMedia
  text: string
  ts: number
}
/** MEET_MEDIA_MANIFEST(1065) 的加密载荷。 */
interface MeetMediaManifestPayload {
  v: '1'
  cid: string
  mime: string
  size: number
  width: number
  height: number
  chunkCount: number
  chunkHashes: string[]
  ts: number
}

/** MEET_MEDIA_CHUNK(1066) 的加密载荷；data 是 32KiB 明文片的 base64。 */
interface MeetMediaChunkPayload {
  v: '1'
  cid: string
  seq: number
  total: number
  data: string
}

/** 本机未收齐的分片缓冲（kv `meet-media:<cid>`）。 */
interface MeetMediaBuffer {
  cid: string
  tempPub: string
  manifestEvId: string
  mime: string
  size: number
  width: number
  height: number
  chunkCount: number
  chunkHashes: string[]
  chunks: Record<number, string>
  received: number
  createdAt: number
  ts: number
}

const enc = new TextEncoder()

function cardCanonical(c: Omit<MeetCard, 'sig'>): string {
  return JSON.stringify([c.v, c.tempPub, c.xpub, c.alias, c.avatar, c.bio, c.tags, c.area, c.ts, c.expiresAt])
}

function isHex64(s: unknown): s is string { return typeof s === 'string' && /^[0-9a-fA-F]{64}$/.test(s) }

function cleanTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return []
  const out: string[] = []
  for (const t of tags) {
    const v = String(t || '').trim().slice(0, 12)
    if (v && !out.includes(v) && out.length < 5) out.push(v)
  }
  return out
}

function areaTag(tags: string[][]): string {
  return tags.find(t => t[0] === TAGS.audience)?.[1] || ''
}

function cleanCard(raw: unknown): MeetCard | null {
  const c = raw as Partial<MeetCard> | null
  if (!c || c.v !== '1' || !isHex64(c.tempPub) || !isHex64(c.xpub)) return null
  if (typeof c.alias !== 'string' || !c.alias.trim()) return null
  if (typeof c.area !== 'string' || !c.area.trim()) return null
  if (typeof c.ts !== 'number' || typeof c.expiresAt !== 'number') return null
  const card: MeetCard = {
    v: '1', tempPub: c.tempPub, xpub: c.xpub,
    alias: c.alias.trim().slice(0, 24), avatar: typeof c.avatar === 'string' ? c.avatar : '',
    bio: typeof c.bio === 'string' ? c.bio.slice(0, 60) : '', tags: cleanTags(c.tags),
    area: String(c.area).slice(0, 60), ts: c.ts, expiresAt: c.expiresAt,
    sig: typeof c.sig === 'string' ? c.sig : ''
  }
  return card
}

async function verifyCard(card: MeetCard): Promise<boolean> {
  if (!card.sig) return false
  return verify(card.tempPub, card.sig, cardCanonical(card))
}

/** 临时身份：随机 12B 种子派生 Ed25519 + X25519；与恢复码/真实身份完全无关。 */
export async function getMeetIdentity(create = false): Promise<MeetIdentity | undefined> {
  const saved = await getKV<MeetIdentity>(MEET_IDENTITY_KEY)
  if (saved?.edPubHex && saved?.xPubHex && saved?.edSeedHex && saved?.xSeedHex) return saved
  if (!create) return undefined
  const id = await deriveIdentity(crypto.getRandomValues(new Uint8Array(12)) as Uint8Array)
  const meet: MeetIdentity = { ...id, createdAt: Date.now() }
  await setKV(MEET_IDENTITY_KEY, meet)
  return meet
}

export async function getMeetArea(): Promise<string> { return (await getKV<string>(MEET_AREA_KEY)) || '' }
export async function setMeetArea(area: string): Promise<void> { await setKV(MEET_AREA_KEY, String(area || '')) }
export async function getMyMeetCard(): Promise<MyMeetCard | undefined> { return await getKV<MyMeetCard>(MEET_CARD_KEY) }

export function myCardActive(card: MyMeetCard | undefined): boolean {
  return !!card && !card.revoked && !card.closed && card.expiresAt > Date.now()
}
export function remainingHours(card: MeetCard | undefined): number {
  if (!card) return 0
  return Math.max(0, Math.ceil((card.expiresAt - Date.now()) / 3600000))
}

/** 上线/更新名片：临时身份签名公开名片，事件带区域标签 a，中继只看到区县。 */
export async function publishAreaCard(input: {
  alias: string; avatar?: string; bio?: string; tags?: string[]; area: string
}): Promise<boolean> {
  const id = await getMeetIdentity(true)
  if (!id) return false
  const area = String(input.area || '').trim()
  const alias = String(input.alias || '').trim().slice(0, 24)
  if (!area || !alias) return false
  const now = Date.now()
  const card: MeetCard = {
    v: '1', tempPub: id.edPubHex, xpub: id.xPubHex,
    alias, avatar: input.avatar || '', bio: String(input.bio || '').slice(0, 60),
    tags: cleanTags(input.tags), area, ts: now, expiresAt: now + MEET_CARD_TTL, sig: ''
  }
  card.sig = await sign(id.edSeedHex, cardCanonical(card))
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.AREA_CARD,
    [[TAGS.audience, area], [TAGS.version, '1']], JSON.stringify(card))
  if (!relay.publish(ev)) return false
  const oldArea = await getMeetArea()
  if (oldArea && oldArea !== area) await setKV(MEET_CARDS_KEY, {})
  await setKV(MEET_AREA_KEY, area)
  await setKV(MEET_CARD_KEY, { ...card } satisfies MyMeetCard)
  return true
}

/** 下架：只从广场移除，不删除正在聊的对话，也不立即清临时身份（有对话时要保留）。 */
export async function revokeAreaCard(): Promise<boolean> {
  const id = await getMeetIdentity()
  const my = await getMyMeetCard()
  if (!id || !my) return false
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.AREA_REVOKE,
    [[TAGS.audience, my.area], [TAGS.version, '1']], JSON.stringify({ v: '1', tempPub: id.edPubHex, ts: Date.now() }))
  if (!relay.publish(ev)) return false
  await setKV(MEET_CARD_KEY, { ...my, revoked: true } satisfies MyMeetCard)
  return true
}

/** 关闭交友模式：名片下架；正在聊的对话按 7 天规则保留。 */
export async function closeMeetMode(): Promise<boolean> {
  const ok = await revokeAreaCard()
  const my = await getMyMeetCard()
  if (my) await setKV(MEET_CARD_KEY, { ...my, closed: true } satisfies MyMeetCard)
  return ok
}

async function syncCardIntoChats(card: MeetCard): Promise<void> {
  const chat = await getMeetChat(card.tempPub)
  if (!chat) return
  await saveChat({ ...chat, alias: card.alias, avatar: card.avatar, area: card.area, cardExpiresAt: card.expiresAt })
}

async function loadCards(): Promise<Record<string, MeetProfile>> {
  return (await getKV<Record<string, MeetProfile>>(MEET_CARDS_KEY)) || {}
}
async function saveCards(cards: Record<string, MeetProfile>): Promise<void> { await setKV(MEET_CARDS_KEY, cards) }

async function cacheCard(card: MeetCard, revoked = false): Promise<void> {
  const cards = await loadCards()
  const old = cards[card.tempPub]
  if (old && old.ts > card.ts && !revoked) return
  cards[card.tempPub] = {
    ...card, revoked: revoked || old?.revoked || false, cachedAt: Date.now(),
    expired: card.expiresAt <= Date.now()
  }
  await saveCards(cards)
}

/** 广场收到公开名片：验签 + 区域标签必须一致；只缓存，不触发通知。 */
export async function cacheAreaCard(ev: WireEvent): Promise<boolean> {
  if (ev.kind !== EVENT_KIND.AREA_CARD) return false
  if (!await verifyEvent(ev)) return false
  try {
    const card = cleanCard(JSON.parse(ev.content))
    if (!card || card.tempPub !== ev.pub) return false
    if (!await verifyCard(card)) return false
    const area = areaTag(ev.tags)
    if (!area || area !== card.area) return false
    if (card.expiresAt <= Date.now()) return false
    const muted = await listMuted()
    if (muted.includes(card.tempPub)) return false
    const me = await getMeetIdentity()
    if (me && card.tempPub === me.edPubHex) return false
    await cacheCard(card)
    await syncCardIntoChats(card)
    return true
  } catch { return false }
}

/** 收到下架广播：只标记缓存下架，正在聊的对话仍可继续。 */
export async function removeAreaCard(ev: WireEvent): Promise<boolean> {
  if (ev.kind !== EVENT_KIND.AREA_REVOKE) return false
  if (!await verifyEvent(ev)) return false
  try {
    const p = JSON.parse(ev.content) as { v?: string; tempPub?: string; ts?: number }
    if (p?.v !== '1' || !isHex64(p.tempPub)) return false
    if (p.tempPub !== ev.pub) return false
    const cards = await loadCards()
    if (cards[p.tempPub]) {
      cards[p.tempPub] = { ...cards[p.tempPub], revoked: true }
      await saveCards(cards)
    }
    const chats = await listMeetChats()
    const chat = chats.find(c => c.tempPub === p.tempPub)
    if (chat) await saveChat({ ...chat, cardRevoked: true })
    return true
  } catch { return false }
}

/** 只读本地缓存；不再发网络请求。过期/下架仍返回，供名片页展示状态。 */
export async function getMeetProfile(tempPub: string): Promise<MeetProfile | undefined> {
  if (!tempPub) return undefined
  if ((await listMuted()).includes(tempPub)) return undefined
  const cards = await loadCards()
  const card = cards[tempPub]
  if (card) {
    if (Date.now() <= card.expiresAt + MEET_CARD_TTL) return { ...card, expired: card.expiresAt <= Date.now() }
    delete cards[tempPub]
    await saveCards(cards)
  }
  // 有进行中对话时，即使名片缓存已被清，也用对话里保存的最小资料兜底。
  const chat = await getMeetChat(tempPub)
  if (!chat) return undefined
  return {
    v: '1', tempPub: chat.tempPub, xpub: chat.xpub, alias: chat.alias, avatar: chat.avatar,
    bio: '', tags: [], area: chat.area, ts: chat.lastTs, expiresAt: chat.cardExpiresAt,
    sig: '', revoked: chat.cardRevoked, cachedAt: Date.now(),
    expired: chat.cardExpiresAt <= Date.now()
  }
}

/** 广场列表：只算未过期、未下架、未静音的名片。 */
export async function listAreaCards(area: string): Promise<MeetProfile[]> {
  const now = Date.now()
  const muted = await listMuted()
  const me = await getMeetIdentity()
  const cards = await loadCards()
  return Object.values(cards)
    .filter(c => c.tempPub !== me?.edPubHex)
    .filter(c => c.area === area && !c.revoked && c.expiresAt > now && !muted.includes(c.tempPub))
    .sort((a, b) => b.ts - a.ts)
}

async function listMuted(): Promise<string[]> {
  const raw = await getKV<unknown>(MEET_MUTED_KEY)
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
}

export async function isMeetMuted(tempPub: string): Promise<boolean> {
  return (await listMuted()).includes(tempPub)
}

/** 不再看到此人：广场/名片/招呼都隐藏；只影响我这边。 */
export async function muteMeetPerson(tempPub: string): Promise<void> {
  if (!tempPub) return
  const muted = await listMuted()
  if (!muted.includes(tempPub)) await setKV(MEET_MUTED_KEY, [...muted, tempPub])
}

async function loadHellos(): Promise<MeetHello[]> {
  const raw = await getKV<unknown>(MEET_HELLOS_KEY)
  return Array.isArray(raw) ? raw.filter((x): x is MeetHello => !!x && typeof x === 'object' && typeof (x as MeetHello).id === 'string') : []
}
async function saveHellos(list: MeetHello[]): Promise<void> {
  const muted = await listMuted()
  const cleaned = list.filter(h => !muted.includes(h.fromPub)).sort((a, b) => b.ts - a.ts)
  const fresh = cleaned.filter(h => !h.handled && !h.ignored).slice(0, MEET_HELLO_MAX)
  const handledRecent = cleaned.filter(h => h.handled && Date.now() - h.ts < MEET_CHAT_TTL).slice(0, MEET_HELLO_MAX)
  await setKV(MEET_HELLOS_KEY, [...fresh, ...handledRecent].sort((a, b) => b.ts - a.ts))
}

export async function listMeetHellos(): Promise<MeetHello[]> {
  const muted = await listMuted()
  return (await loadHellos()).filter(h => !muted.includes(h.fromPub)).sort((a, b) => b.ts - a.ts)
}

export async function listNewHellos(): Promise<MeetHello[]> {
  return (await listMeetHellos()).filter(h => !h.handled && !h.ignored)
}

async function patchHello(id: string, patch: Partial<MeetHello>): Promise<void> {
  const list = await loadHellos()
  const i = list.findIndex(h => h.id === id)
  if (i < 0) return
  list[i] = { ...list[i], ...patch }
  await saveHellos(list)
}

export async function markHelloSeen(id: string): Promise<void> { await patchHello(id, { read: true }) }
export async function markHelloHandled(id: string): Promise<void> { await patchHello(id, { handled: true, read: true }) }
export async function markHellosSeen(): Promise<void> {
  const list = await loadHellos()
  await saveHellos(list.map(h => ({ ...h, read: true })))
}
export async function ignoreHello(id: string): Promise<void> {
  const list = await loadHellos()
  const h = list.find(x => x.id === id)
  if (!h) return
  await muteMeetPerson(h.fromPub)
  await patchHello(id, { ignored: true, handled: true, read: true })
}

/** 打招呼：同一人只发一次；名片过期/下架/静音时拒绝。 */
export async function sendHello(tempPub: string, text: string): Promise<boolean> {
  const id = await getMeetIdentity()
  const my = await getMyMeetCard()
  if (!id || !my || !myCardActive(my)) return false
  if (!tempPub || tempPub === id.edPubHex) return false
  if (await isMeetMuted(tempPub)) return false
  if (await getMeetChat(tempPub)) return false
  const sent = (await getKV<Record<string, number>>(MEET_SENT_KEY)) || {}
  if (sent[tempPub]) return false
  const peer = await getMeetProfile(tempPub)
  if (!peer || peer.expired || peer.revoked) return false

  const payload: HelloPayload = { v: '1', card: my, text: String(text || '').slice(0, 60), ts: Date.now() }
  const content = await encryptFor(peer.xpub, JSON.stringify(payload))
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.HELLO,
    [[TAGS.recipient, tempPub], [TAGS.version, '1']], content)
  if (!relay.publish(ev)) return false
  await setKV(MEET_SENT_KEY, { ...sent, [tempPub]: Date.now() })
  return true
}

export type HelloStateResult = HelloState
/** replied 优先于 sent：有临时对话就是 replied；发过招呼/收到待处理招呼都算 sent。 */
export async function getHelloState(tempPub: string): Promise<HelloStateResult> {
  if (!tempPub) return 'none'
  if (await getMeetChat(tempPub)) return 'replied'
  const sent = (await getKV<Record<string, number>>(MEET_SENT_KEY)) || {}
  if (sent[tempPub]) return 'sent'
  if ((await listNewHellos()).some(h => h.fromPub === tempPub)) return 'sent'
  return 'none'
}

export async function markHelloSent(tempPub: string): Promise<void> {
  if (!tempPub) return
  const sent = (await getKV<Record<string, number>>(MEET_SENT_KEY)) || {}
  if (!sent[tempPub]) await setKV(MEET_SENT_KEY, { ...sent, [tempPub]: Date.now() })
}

/** 收到招呼：解密 -> 验发送者名片 -> 存 kv 收件箱；绝不进聊天消息表。 */
export async function receiveHello(ev: WireEvent): Promise<MeetHello | null> {
  if (ev.kind !== EVENT_KIND.HELLO) return null
  const id = await getMeetIdentity()
  if (!id || ev.pub === id.edPubHex) return null
  if (!ev.tags.some(t => t[0] === TAGS.recipient && t[1] === id.edPubHex)) return null
  if (await isMeetMuted(ev.pub)) return null
  if (!await verifyEvent(ev)) return null
  try {
    const payload: HelloPayload = JSON.parse(await decryptFrom(id.xSeedHex, ev.content))
    if (payload?.v !== '1') return null
    const card = cleanCard(payload.card)
    if (!card || card.tempPub !== ev.pub || !await verifyCard(card)) return null
    await cacheCard(card)
    const list = await loadHellos()
    if (list.some(h => h.id === ev.id)) return null
    const hello: MeetHello = {
      id: ev.id, fromPub: card.tempPub, alias: card.alias, avatar: card.avatar,
      text: String(payload.text || '').slice(0, 60), area: card.area,
      ts: ev.created_at * 1000, read: false, handled: false
    }
    await saveHellos([hello, ...list])
    return hello
  } catch { return null }
}

/** 回一句/首次发消息后：给发送方一个 ACK，并把自己的真实名片（加好友时）送到。 */
async function sendHelloReply(tempPub: string, payload: Omit<HelloReplyPayload, 'v' | 'ts'>): Promise<boolean> {
  const id = await getMeetIdentity()
  if (!id) return false
  const peer = await getMeetProfile(tempPub)
  if (!peer) return false
  const body: HelloReplyPayload = { v: '1', ...payload, ts: Date.now() }
  const content = await encryptFor(peer.xpub, JSON.stringify(body))
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.HELLO_REPLY,
    [[TAGS.recipient, tempPub], [TAGS.version, '1']], content)
  return relay.publish(ev)
}

export type HelloReplyResult =
  | { kind: 'ack'; tempPub: string }
  | { kind: 'friend'; tempPub: string; requestPub: string }
  | null

/** 回应招呼：ack=对方开始聊；friend=对方要加好友并附了真实签名名片。 */
export async function receiveHelloReply(ev: WireEvent): Promise<HelloReplyResult> {
  if (ev.kind !== EVENT_KIND.HELLO_REPLY) return null
  const id = await getMeetIdentity()
  if (!id || ev.pub === id.edPubHex) return null
  if (!ev.tags.some(t => t[0] === TAGS.recipient && t[1] === id.edPubHex)) return null
  if (!await verifyEvent(ev)) return null
  try {
    const payload: HelloReplyPayload = JSON.parse(await decryptFrom(id.xSeedHex, ev.content))
    if (payload?.v !== '1') return null
    if (payload.type === 'friend' && payload.card) {
      const profile = await parseCard(JSON.stringify({ p: payload.card, ts: ev.created_at * 1000 }))
      if (profile.pubkey !== ev.pub) {
        // 允许临时身份转发真实名片：真实名片必须自洽，不要求 pub 等于事件签名者。
        if (!profile.pubkey) return null
      }
      const existing = (await listRequests()).find(r => r.pub === profile.pubkey)
      if (!existing) {
        await replaceRequest({
          pub: profile.pubkey, card: profile,
          greeting: String(payload.greeting || '').slice(0, 60), ts: ev.created_at * 1000
        })
      }
      const hellos = await loadHellos()
      const h = hellos.find(x => x.fromPub === ev.pub)
      if (h) await patchHello(h.id, { handled: true, read: true })
      return { kind: 'friend', tempPub: ev.pub, requestPub: profile.pubkey }
    }
    await markHelloSent(ev.pub)
    return { kind: 'ack', tempPub: ev.pub }
  } catch { return null }
}

/** 加为好友：把真实签名名片经临时通道加密发给对方；对方收下后走普通好友请求流程。 */
export async function sendMeetFriendRequest(tempPub: string, greeting = ''): Promise<boolean> {
  const my = await mySignedCard()
  const ok = await sendHelloReply(tempPub, { type: 'friend', card: my, greeting: greeting.slice(0, 60) })
  if (ok) {
    const hellos = await loadHellos()
    const h = hellos.find(x => x.fromPub === tempPub)
    if (h) await patchHello(h.id, { handled: true, read: true })
  }
  return ok
}

async function chatKey(tempPub: string): Promise<string> { return `${MEET_CHATS_PREFIX}${tempPub}` }

export async function getMeetChat(tempPub: string): Promise<MeetChat | undefined> {
  if (!tempPub) return undefined
  return await getKV<MeetChat>(await chatKey(tempPub)) || undefined
}

async function saveChat(chat: MeetChat): Promise<void> { await setKV(await chatKey(chat.tempPub), chat) }

export async function listMeetChats(): Promise<MeetChat[]> {
  const entries = await listKVEntries<MeetChat>(MEET_CHATS_PREFIX)
  return entries.map(e => e.value)
    .filter(c => c && c.tempPub && Array.isArray(c.messages))
    .sort((a, b) => b.lastTs - a.lastTs)
}

/** 发送进度：压缩由 UI 报（image.ts 的 onProgress），这里只报投递/重试/完成。 */
export type MeetSendPhase = 'compress' | 'upload' | 'retry' | 'done'
export interface MeetSendProgress { phase: MeetSendPhase; percent: number; attempt?: number }
export interface MeetSendOptions {
  type?: MeetChatMessageType
  media?: MeetChatMedia
  onProgress?: (p: MeetSendProgress) => void
}

/** 首次发消息时才建会话：只打开页面不算“正在聊”。 */
export async function sendMeetMessage(
  tempPub: string,
  text = '',
  opts: MeetSendOptions = {}
): Promise<MeetChatMessage | null> {
  const id = await getMeetIdentity()
  if (!id) return null
  const type: MeetChatMessageType = opts.media ? 'image' : (opts.type || 'text')
  const value = type === 'image' ? '' : String(text || '').trim().slice(0, type === 'emoji' ? 16 : 500)
  if ((type !== 'image' && !value) || !tempPub) return null
  if (type === 'image') {
    const media = opts.media
    if (!media || !/^image\//.test(media.mime) || !media.dataUrl.startsWith('data:image/')) return null
    // 小图走单条 DM（老端兼容）；大图走 1065/1066 分片；超过 10MiB 直接拒绝。
    if (dataUrlBytes(media.dataUrl) > MEET_IMAGE_MAX_BYTES) return null
  }
  const profile = await getMeetProfile(tempPub)
  const existing = await getMeetChat(tempPub)
  if (!profile && !existing) return null
  if (!existing) {
    // 未同意不能直接聊：只有对方先发来招呼，我点「回一句」才建立临时对话。
    const incoming = (await listMeetHellos()).some(h => h.fromPub === tempPub && !h.ignored)
    if (!incoming) return null
  }
  if (!existing && profile && (profile.expired || profile.revoked)) return null
  const xpub = existing?.xpub || profile?.xpub || ''
  if (!xpub) return null
  const now = Date.now()
  const chat: MeetChat = existing || {
    tempPub, alias: profile?.alias || '遇见朋友', avatar: profile?.avatar || '',
    xpub, area: profile?.area || '', cardExpiresAt: profile?.expiresAt || 0,
    cardRevoked: profile?.revoked, messages: [], lastTs: now, unread: 0
  }
  // 超过单条阈值：走分片（清单 + 32KiB 片），进度按已发片数报。
  if (type === 'image' && opts.media && dataUrlBytes(opts.media.dataUrl) > MEET_IMAGE_TARGET_BYTES) {
    return sendMeetImageSharded(id, tempPub, xpub, chat, now, opts.media, opts)
  }
  const payload: ChatPayload = {
    v: '1', from: id.edPubHex, type,
    media: type === 'image' ? opts.media : undefined,
    text: value, ts: now
  }
  const content = await encryptFor(xpub, JSON.stringify(payload))
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.DM,
    [[TAGS.recipient, tempPub], [TAGS.version, '1']], content)
  opts.onProgress?.({ phase: 'upload', percent: 10 })
  const sent = relay.publish(ev)
  const msg: MeetChatMessage = {
    id: ev.id, from: 'me', type, media: type === 'image' ? opts.media : undefined,
    text: value, ts: now, status: sent ? 'sent' : 'failed'
  }
  // 失败留一条待重试记录：重投时用同一个已签名事件（id 不变），接收端按 id 去重不会多出气泡。
  if (sent) await dropOutbox(ev.id)
  else await putOutbox({ msgId: ev.id, tempPub, ev, ts: now, attempts: 1 })
  opts.onProgress?.({ phase: 'done', percent: 100, attempt: 1 })
  chat.messages.push(msg)
  chat.lastTs = now
  chat.unread = 0
  await saveChat(chat)
  const hellos = await loadHellos()
  const h = hellos.find(x => x.fromPub === tempPub)
  if (h) await patchHello(h.id, { handled: true, read: true })
  if (chat.messages.filter(m => m.from === 'me').length === 1) {
    await sendHelloReply(tempPub, { type: 'ack', from: id.edPubHex })
  }
  return msg
}


/**
 * MEET-35 真分片（方案 A）：1065 加密清单 + 1066 加密分片。
 * 每片 32KiB 明文；清单与分片都 encryptFor 对方 xpub，中继只能看到 p/q 标签。
 * 任何一片发送失败都把整批放进 outbox；重投整批，接收端按 cid/seq 与清单 event id 去重。
 */
async function sendMeetImageSharded(
  id: IdentityKeys,
  tempPub: string,
  xpub: string,
  chat: MeetChat,
  now: number,
  media: MeetChatMedia,
  opts: MeetSendOptions,
): Promise<MeetChatMessage | null> {
  try {
    const comma = media.dataUrl.indexOf(',')
    if (comma < 0) return null
    const bytes = fromB64(media.dataUrl.slice(comma + 1))
    const cid = toHex(crypto.getRandomValues(new Uint8Array(16)))
    const total = Math.max(1, Math.ceil(bytes.length / MEET_IMAGE_CHUNK_BYTES))
    if (total > MEET_MEDIA_MAX_CHUNKS) return null
    const hashes: string[] = []
    for (let i = 0; i < total; i++) {
      const slice = bytes.subarray(i * MEET_IMAGE_CHUNK_BYTES, Math.min(bytes.length, (i + 1) * MEET_IMAGE_CHUNK_BYTES))
      hashes.push((await sha256Hex(slice)).slice(0, 16))
    }
    const manifest: MeetMediaManifestPayload = {
      v: '1', cid, mime: media.mime, size: bytes.length, width: 0, height: 0,
      chunkCount: total, chunkHashes: hashes, ts: now
    }
    const manifestEv = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.MEET_MEDIA_MANIFEST,
      [[TAGS.recipient, tempPub], [TAGS.query, cid], [TAGS.version, '1']],
      await encryptFor(xpub, JSON.stringify(manifest)))
    const chunkEvents: WireEvent[] = []
    for (let i = 0; i < total; i++) {
      const slice = bytes.subarray(i * MEET_IMAGE_CHUNK_BYTES, Math.min(bytes.length, (i + 1) * MEET_IMAGE_CHUNK_BYTES))
      const payload: MeetMediaChunkPayload = { v: '1', cid, seq: i, total, data: toB64(slice) }
      chunkEvents.push(await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.MEET_MEDIA_CHUNK,
        [[TAGS.recipient, tempPub], [TAGS.query, cid], [TAGS.shard, String(i)]],
        await encryptFor(xpub, JSON.stringify(payload))))
    }
    const evs = [manifestEv, ...chunkEvents]
    let manifestOk = false
    try { manifestOk = relay.publish(manifestEv) } catch { manifestOk = false }
    let chunkOk = 0
    opts.onProgress?.({ phase: 'upload', percent: 5 })
    for (let i = 0; i < chunkEvents.length; i++) {
      let ok = false
      try { ok = relay.publish(chunkEvents[i]) } catch { ok = false }
      if (ok) chunkOk++
      opts.onProgress?.({ phase: 'upload', percent: 5 + Math.round(((i + 1) / chunkEvents.length) * 95) })
    }
    const sent = manifestOk && chunkOk === chunkEvents.length
    const msg: MeetChatMessage = {
      id: manifestEv.id, from: 'me', type: 'image', media, text: '', ts: now,
      status: sent ? 'sent' : 'failed'
    }
    if (sent) await dropOutbox(msg.id)
    else await putOutbox({ msgId: msg.id, tempPub, ev: manifestEv, evs, ts: now, attempts: 1 })
    opts.onProgress?.({ phase: 'done', percent: 100, attempt: 1 })
    chat.messages.push(msg)
    chat.lastTs = now
    chat.unread = 0
    await saveChat(chat)
    const hellos = await loadHellos()
    const h = hellos.find(x => x.fromPub === tempPub)
    if (h) await patchHello(h.id, { handled: true, read: true })
    if (chat.messages.filter(m => m.from === 'me').length === 1) {
      await sendHelloReply(tempPub, { type: 'ack', from: id.edPubHex })
    }
    return msg
  } catch { return null }
}

/** 收到临时对话消息：只认发给临时身份的 p 标签，解密后进 meet-chats，绝不进消息表。 */
export async function receiveMeetMessage(ev: WireEvent): Promise<MeetChatMessage | null> {
  if (ev.kind !== EVENT_KIND.DM) return null
  const id = await getMeetIdentity()
  if (!id || ev.pub === id.edPubHex) return null
  if (!ev.tags.some(t => t[0] === TAGS.recipient && t[1] === id.edPubHex)) return null
  if (await isMeetMuted(ev.pub)) return null
  if (!await verifyEvent(ev)) return null
  try {
    const payload: ChatPayload = JSON.parse(await decryptFrom(id.xSeedHex, ev.content))
    if (payload?.v !== '1' || payload.from !== ev.pub) return null
    const rawType = payload.type
    const type: MeetChatMessageType = rawType === 'emoji' || rawType === 'image' ? rawType : 'text'
    const media = type === 'image' && payload.media
      && /^image\//.test(String(payload.media.mime))
      && String(payload.media.dataUrl || '').startsWith('data:image/')
      && payload.media.dataUrl.length <= MEET_IMAGE_EVENT_MAX_BYTES
      ? { mime: String(payload.media.mime), dataUrl: String(payload.media.dataUrl) }
      : undefined
    if (type === 'image' && !media) return null
    const value = type === 'image' ? '' : String(payload.text || '').slice(0, type === 'emoji' ? 16 : 500)
    if (type !== 'image' && !value) return null
    const profile = await getMeetProfile(ev.pub)
    const existing = await getMeetChat(ev.pub)
    const chat: MeetChat = existing || {
      tempPub: ev.pub, alias: profile?.alias || '遇见朋友', avatar: profile?.avatar || '',
      xpub: profile?.xpub || '', area: profile?.area || '', cardExpiresAt: profile?.expiresAt || 0,
      cardRevoked: profile?.revoked, messages: [], lastTs: 0, unread: 0
    }
    if (chat.messages.some(m => m.id === ev.id)) return null
    const msg: MeetChatMessage = {
      id: ev.id, from: 'them', type, media,
      text: value, ts: ev.created_at * 1000, status: 'sent'
    }
    chat.messages.push(msg)
    chat.lastTs = msg.ts
    chat.unread += 1
    await saveChat(chat)
    const hellos = await loadHellos()
    const h = hellos.find(x => x.fromPub === ev.pub)
    if (h) await patchHello(h.id, { handled: true, read: true })
    return msg
  } catch { return null }
}


/** MEET-35：1065 加密清单 → 本机分片缓冲；重复清单保留已收片。 */
export async function receiveMeetMediaManifest(ev: WireEvent): Promise<boolean> {
  if (ev.kind !== EVENT_KIND.MEET_MEDIA_MANIFEST) return false
  const id = await getMeetIdentity()
  if (!id || ev.pub === id.edPubHex) return false
  if (!ev.tags.some(t => t[0] === TAGS.recipient && t[1] === id.edPubHex)) return false
  if (await isMeetMuted(ev.pub)) return false
  if (!await verifyEvent(ev)) return false
  try {
    const p: MeetMediaManifestPayload = JSON.parse(await decryptFrom(id.xSeedHex, ev.content))
    if (p?.v !== '1' || !/^[0-9a-f]{32}$/i.test(String(p.cid))) return false
    if (!ev.tags.some(t => t[0] === TAGS.query && t[1] === p.cid)) return false
    if (!/^image\//.test(String(p.mime))) return false
    if (!Number.isFinite(p.size) || p.size <= 0 || p.size > MEET_IMAGE_MAX_BYTES) return false
    if (!Number.isInteger(p.chunkCount) || p.chunkCount < 1 || p.chunkCount > MEET_MEDIA_MAX_CHUNKS) return false
    if (p.size > p.chunkCount * MEET_IMAGE_CHUNK_BYTES || p.size <= (p.chunkCount - 1) * MEET_IMAGE_CHUNK_BYTES) return false
    if (!Array.isArray(p.chunkHashes) || p.chunkHashes.length !== p.chunkCount) return false
    if (p.chunkHashes.some(h => !/^[0-9a-f]{16}$/i.test(String(h)))) return false
    const key = `${MEET_MEDIA_PREFIX}${p.cid}`
    const old = await getKV<MeetMediaBuffer>(key)
    const same = !!old && old.tempPub === ev.pub && old.size === p.size
      && old.chunkCount === p.chunkCount && old.chunkHashes.join(',') === p.chunkHashes.join(',')
    const chunks = same ? old!.chunks : {}
    const buf: MeetMediaBuffer = {
      cid: p.cid, tempPub: ev.pub, manifestEvId: ev.id, mime: p.mime,
      size: p.size, width: Number(p.width) || 0, height: Number(p.height) || 0,
      chunkCount: p.chunkCount, chunkHashes: p.chunkHashes, chunks,
      received: Object.keys(chunks).length, createdAt: same ? old!.createdAt : Date.now(),
      ts: Number(p.ts) || Date.now()
    }
    await setKV(key, buf)
    return true
  } catch { return false }
}

/** MEET-35：1066 加密分片 → 收齐后组装 dataUrl 并入库；未收齐返回 null。 */
export async function receiveMeetMediaChunk(ev: WireEvent): Promise<MeetChatMessage | null> {
  if (ev.kind !== EVENT_KIND.MEET_MEDIA_CHUNK) return null
  const id = await getMeetIdentity()
  if (!id || ev.pub === id.edPubHex) return null
  if (!ev.tags.some(t => t[0] === TAGS.recipient && t[1] === id.edPubHex)) return null
  if (await isMeetMuted(ev.pub)) return null
  if (!await verifyEvent(ev)) return null
  try {
    const p: MeetMediaChunkPayload = JSON.parse(await decryptFrom(id.xSeedHex, ev.content))
    if (p?.v !== '1' || !/^[0-9a-f]{32}$/i.test(String(p.cid))) return null
    if (!ev.tags.some(t => t[0] === TAGS.query && t[1] === p.cid)) return null
    if (!ev.tags.some(t => t[0] === TAGS.shard && t[1] === String(p.seq))) return null
    if (!Number.isInteger(p.seq) || !Number.isInteger(p.total)) return null
    if (typeof p.data !== 'string' || !p.data) return null
    const key = `${MEET_MEDIA_PREFIX}${p.cid}`
    const buf = await getKV<MeetMediaBuffer>(key)
    if (!buf || buf.tempPub !== ev.pub || buf.chunkCount !== p.total) return null
    if (p.seq < 0 || p.seq >= buf.chunkCount || buf.chunks[p.seq]) return null
    const bytes = fromB64(p.data)
    if (bytes.length > MEET_IMAGE_CHUNK_BYTES) { await delKV(key); return null }
    if ((await sha256Hex(bytes)).slice(0, 16) !== buf.chunkHashes[p.seq]) {
      await delKV(key)
      return null
    }
    buf.chunks[p.seq] = toB64(bytes)
    buf.received = Object.keys(buf.chunks).length
    await setKV(key, buf)
    if (buf.received < buf.chunkCount) return null

    // 收齐：按 seq 重组，校验总字节数。
    const all = new Uint8Array(buf.size)
    let off = 0
    for (let i = 0; i < buf.chunkCount; i++) {
      const b64 = buf.chunks[i]
      if (!b64) { await delKV(key); return null }
      const part = fromB64(b64)
      if (off + part.length > buf.size) { await delKV(key); return null }
      all.set(part, off)
      off += part.length
    }
    if (off !== buf.size) { await delKV(key); return null }
    const dataUrl = `data:${buf.mime};base64,${toB64(all)}`

    const profile = await getMeetProfile(ev.pub)
    const existing = await getMeetChat(ev.pub)
    const chat: MeetChat = existing || {
      tempPub: ev.pub, alias: profile?.alias || '遇见朋友', avatar: profile?.avatar || '',
      xpub: profile?.xpub || '', area: profile?.area || '', cardExpiresAt: profile?.expiresAt || 0,
      cardRevoked: profile?.revoked, messages: [], lastTs: 0, unread: 0
    }
    if (chat.messages.some(m => m.id === buf.manifestEvId)) { await delKV(key); return null }
    const msg: MeetChatMessage = {
      id: buf.manifestEvId, from: 'them', type: 'image',
      media: { mime: buf.mime, dataUrl }, text: '', ts: buf.ts || Date.now(), status: 'sent'
    }
    chat.messages.push(msg)
    chat.lastTs = msg.ts
    chat.unread += 1
    await saveChat(chat)
    await delKV(key)
    const hellos = await loadHellos()
    const h = hellos.find(x => x.fromPub === ev.pub)
    if (h) await patchHello(h.id, { handled: true, read: true })
    return msg
  } catch { return null }
}

async function dropMediaForPeer(tempPub: string): Promise<void> {
  const entries = await listKVEntries<MeetMediaBuffer>(MEET_MEDIA_PREFIX)
  for (const e of entries) if (e.value?.tempPub === tempPub) await delKV(e.key)
}

/** 待重试记录：只存本机 kv（含已签名事件），不上行、不新增事件号，重投用同一个 event id。 */
export interface MeetOutboxEntry {
  msgId: string
  tempPub: string
  ev: WireEvent
  /** 分片消息：清单+全部分片事件；重投时整批重发，接收端按 cid/seq 去重。 */
  evs?: WireEvent[]
  ts: number
  attempts: number
}

async function loadOutbox(): Promise<Record<string, MeetOutboxEntry>> {
  const raw = await getKV<unknown>(MEET_OUTBOX_KEY)
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<string, MeetOutboxEntry> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const e = v as Partial<MeetOutboxEntry> | null
    if (e && typeof e.msgId === 'string' && typeof e.tempPub === 'string' && e.ev && typeof (e.ev as WireEvent).id === 'string') {
      out[k] = { msgId: e.msgId, tempPub: e.tempPub, ev: e.ev as WireEvent, evs: Array.isArray(e.evs) ? e.evs as WireEvent[] : undefined, ts: Number(e.ts) || 0, attempts: Number(e.attempts) || 0 }
    }
  }
  return out
}

async function saveOutbox(outbox: Record<string, MeetOutboxEntry>): Promise<void> {
  const cutoff = Date.now() - MEET_CHAT_TTL
  const list = Object.values(outbox).filter(e => e.ts >= cutoff).sort((a, b) => b.ts - a.ts).slice(0, MEET_OUTBOX_MAX)
  await setKV(MEET_OUTBOX_KEY, entriesToRecord(list.map(e => [e.msgId, e] as [string, typeof e])))
}

async function putOutbox(entry: MeetOutboxEntry): Promise<void> {
  const outbox = await loadOutbox()
  outbox[entry.msgId] = entry
  await saveOutbox(outbox)
}

async function dropOutbox(msgId: string): Promise<void> {
  const outbox = await loadOutbox()
  if (!outbox[msgId]) return
  delete outbox[msgId]
  await saveOutbox(outbox)
}

/** 待重试列表（最近优先），供 UI 判断哪些消息可以点「重试」。 */
export async function listMeetOutbox(): Promise<MeetOutboxEntry[]> {
  return Object.values(await loadOutbox()).sort((a, b) => b.ts - a.ts)
}

async function patchMessageStatus(tempPub: string, msgId: string, status: MeetChatMessage['status']): Promise<void> {
  const chat = await getMeetChat(tempPub)
  if (!chat) return
  const i = chat.messages.findIndex(m => m.id === msgId)
  if (i < 0 || chat.messages[i].status === status) return
  chat.messages[i] = { ...chat.messages[i], status }
  await saveChat(chat)
}

/**
 * 手动重投一条失败消息（MEET-35「失败重试」）：
 * 取回当初那份已签名事件原样重发——event id 不变，接收端 receiveMeetMessage 按 id 去重，
 * 因此即使上一次其实已到达中继，也不会在对方那里多出一个气泡。
 */
export async function retryMeetMessage(
  tempPub: string,
  msgId: string,
  opts: { onProgress?: (p: MeetSendProgress) => void } = {}
): Promise<'sent' | 'failed' | 'missing'> {
  if (!tempPub || !msgId) return 'missing'
  const outbox = await loadOutbox()
  const entry = outbox[msgId]
  if (!entry || entry.tempPub !== tempPub) return 'missing'
  const attempt = entry.attempts + 1
  const evs = entry.evs && entry.evs.length ? entry.evs : [entry.ev]
  let sentCount = 0
  for (let i = 0; i < evs.length; i++) {
    let one = false
    try { one = relay.publish(evs[i]) } catch { one = false }
    if (one) sentCount++
    opts.onProgress?.({ phase: 'retry', percent: 20 + Math.round(((i + 1) / evs.length) * 80), attempt })
  }
  if (sentCount === evs.length) {
    await dropOutbox(msgId)
    await patchMessageStatus(tempPub, msgId, 'sent')
    opts.onProgress?.({ phase: 'done', percent: 100, attempt })
    return 'sent'
  }
  outbox[msgId] = { ...entry, attempts: attempt, ts: Date.now() }
  await saveOutbox(outbox)
  await patchMessageStatus(tempPub, msgId, 'failed')
  opts.onProgress?.({ phase: 'retry', percent: 100, attempt })
  return 'failed'
}

export async function markChatSeen(tempPub: string): Promise<void> {
  const chat = await getMeetChat(tempPub)
  if (!chat || !chat.unread) return
  await saveChat({ ...chat, unread: 0 })
}

async function dropOutboxForPeer(tempPub: string): Promise<void> {
  const outbox = await loadOutbox()
  const kept = entriesToRecord(Object.entries(outbox).filter(([, e]) => e.tempPub !== tempPub) as Array<[string, typeof outbox[string]]>)
  if (Object.keys(kept).length !== Object.keys(outbox).length) await saveOutbox(kept)
}

export async function endMeetChat(tempPub: string): Promise<void> {
  await delKV(await chatKey(tempPub))
  await dropOutboxForPeer(tempPub)
  await dropMediaForPeer(tempPub)
}
export async function forgetMeetPerson(tempPub: string): Promise<void> {
  await muteMeetPerson(tempPub)
  await delKV(await chatKey(tempPub))
  await dropOutboxForPeer(tempPub)
  await dropMediaForPeer(tempPub)
  const list = await loadHellos()
  await saveHellos(list.filter(h => h.fromPub !== tempPub))
}

export async function getMeetBadge(): Promise<MeetBadge> {
  const hellos = (await listNewHellos()).filter(h => !h.read).length
  const chats = (await listMeetChats()).reduce((n, c) => n + Math.max(0, c.unread || 0), 0)
  return { hellos, chats, total: hellos + chats }
}

/** v1.1 生命周期：名片到期只影响广场；有未处理招呼或进行中对话就保留临时身份。 */
export async function pruneExpired(now = Date.now()): Promise<{ cards: number; chats: number; identityCleared: boolean }> {
  const cards = await loadCards()
  let removedCards = 0
  for (const [pub, card] of Object.entries(cards)) {
    if (now > card.expiresAt + MEET_CARD_TTL) { delete cards[pub]; removedCards++ }
  }
  if (removedCards) await saveCards(cards)

  const chats = await listMeetChats()
  let removedChats = 0
  for (const chat of chats) {
    if (now - chat.lastTs > MEET_CHAT_TTL) { await endMeetChat(chat.tempPub); removedChats++ }
  }

  const hellos = await loadHellos()
  const trimmed = hellos.filter(h => h.handled || now - h.ts < MEET_CHAT_TTL)
  if (trimmed.length !== hellos.length) await saveHellos(trimmed)

  // 待重试队列同样跟会话走：会话没了或超过 7 天就清掉，避免 kv 里攒着大图密文。
  const outbox = await loadOutbox()
  const livePeers = new Set((await listMeetChats()).map(c => c.tempPub))
  // MEET-35：没收齐的分片缓冲 10 分钟过期；会话已结束的也清掉。
  const mediaBufs = await listKVEntries<MeetMediaBuffer>(MEET_MEDIA_PREFIX)
  for (const b of mediaBufs) {
    if (now - (Number(b.value?.createdAt) || 0) > MEET_MEDIA_TTL || !livePeers.has(b.value?.tempPub || '')) await delKV(b.key)
  }
  const keptOutbox = Object.entries(outbox).filter(([, e]) => now - e.ts < MEET_CHAT_TTL && livePeers.has(e.tempPub))
  if (keptOutbox.length !== Object.keys(outbox).length) await saveOutbox(entriesToRecord(keptOutbox as Array<[string, typeof outbox[string]]>))

  const my = await getMyMeetCard()
  const pending = (await listNewHellos()).length
  const activeChats = (await listMeetChats()).length
  let identityCleared = false
  if (!myCardActive(my) && !pending && !activeChats) {
    const id = await getMeetIdentity()
    if (id) {
      await delKV(MEET_IDENTITY_KEY)
      // 保留名片记录用于「已下架/已过期」状态；重新上线会覆盖它。
      identityCleared = true
      try { relay.closeSubscription('nochat-meet') } catch { /* 未连接忽略 */ }
    }
  }
  return { cards: removedCards, chats: removedChats, identityCleared }
}

/** 首页/我页用：一次给出遇见当前状态与未读数。 */
export async function getMeetStatus(): Promise<{
  status: MeetStatus; area: string; card?: MyMeetCard; hours: number; activeChats: number; pendingHellos: number; badge: MeetBadge
}> {
  const area = await getMeetArea()
  const card = await getMyMeetCard()
  const chats = await listMeetChats()
  const pending = (await listNewHellos()).length
  let status: MeetStatus
  if (card?.revoked || card?.closed) status = 'revoked'
  else if (card && card.expiresAt > Date.now()) status = 'online'
  else if (card) status = 'expired'
  else if (!area) status = 'never'
  else status = 'offline'
  return { status, area, card, hours: remainingHours(card), activeChats: chats.length, pendingHellos: pending, badge: await getMeetBadge() }
}

/** 名片剩余时间文案（只到小时，符合信息白名单）。 */
export function remainingLabel(card: MeetCard | undefined): string {
  if (!card) return ''
  if (card.expiresAt <= Date.now()) return '名片已过期'
  const h = Math.ceil((card.expiresAt - Date.now()) / 3600000)
  return h <= 1 ? '名片还剩不到 1 小时' : `名片还剩 ${h} 小时`
}

/** 隐私说明只弹一次（kv 记住，不跨设备同步）。 */
export async function hasSeenMeetPrivacy(): Promise<boolean> {
  return !!(await getKV<boolean>(MEET_PRIVACY_SEEN_KEY))
}
export async function markMeetPrivacySeen(): Promise<void> { await setKV(MEET_PRIVACY_SEEN_KEY, true) }
export async function hasSeenMeetTip(): Promise<boolean> { return !!(await getKV<boolean>(MEET_TIP_PROFILE_KEY)) }
export async function markMeetTipSeen(): Promise<void> { await setKV(MEET_TIP_PROFILE_KEY, true) }
