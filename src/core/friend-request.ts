// 好友请求服务：二维码=公开号码；扫码=拨号（发请求）；通过=接听（双方才互进通讯录）。
// 核心原则不变：没通过之前，对方不在我通讯录，他发的消息被 chat.receiveEvent 白名单挡掉——这就是「不接听」。
import { getIdentity, getProfile, putContact, getContact, listRequests, replaceRequest, delRequest } from './db'
import { encryptFor, decryptFrom, sign } from './crypto'
import { buildSignedEvent, profileCanonical } from './events'
import { parseCard } from './friend'
import { EVENT_KIND } from './types'
import type { Profile, WireEvent, FriendRequest } from './types'
import { relay } from './relay'

// 请求/通过事件里携带的内容：我的签名名片（+ 请求时的一句话）
interface HandshakePayload {
  card: Profile
  greeting?: string
}

// 用当前已保存的资料签一张名片，让对方看得见是谁在请求。
async function mySignedCard(): Promise<Profile> {
  const id = await getIdentity()
  if (!id) throw new Error('no identity')
  const saved = await getProfile(id.edPubHex)
  const profile: Profile = saved && saved.pubkey === id.edPubHex
    ? { ...saved }
    : { pubkey: id.edPubHex, xpub: id.xPubHex, displayName: '', realName: '', avatar: '', bio: '', sig: '', updatedAt: 0 }
  profile.updatedAt = Date.now()
  profile.sig = await sign(id.edSeedHex, profileCanonical(profile))
  return profile
}

// 扫码后「拨号」：把我的名片加密发给对方，请对方通过。不直接进通讯录。
// 会短暂等待中继连上；若确实发不出去则抛错，让 UI 明确提示（不能假装发出去了）。
export async function sendFriendRequest(targetCard: Profile, greeting = ''): Promise<void> {
  const id = await getIdentity()
  if (!id || !targetCard?.xpub || !targetCard?.pubkey) throw new Error('bad invite')
  for (let i = 0; i < 15 && !relay.hasConnection(); i++) await new Promise(r => setTimeout(r, 200))
  const card = await mySignedCard()
  const payload: HandshakePayload = { card, greeting: greeting.slice(0, 60) }
  const content = await encryptFor(targetCard.xpub, JSON.stringify(payload))
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.FRIEND_REQUEST,
    [['p', targetCard.pubkey], ['v', '1']], content)
  if (!relay.publish(ev)) throw new Error('relay unavailable')
}

// 收到好友请求：解密 -> 验对方名片签名 -> 存入收件箱（不自动加通讯录）。
export async function receiveFriendRequest(ev: WireEvent): Promise<boolean> {
  const id = await getIdentity()
  if (!id || ev.pub === id.edPubHex) return false
  try {
    const payload: HandshakePayload = JSON.parse(await decryptFrom(id.xSeedHex, ev.content))
    const profile = await parseCard(JSON.stringify({ p: payload.card, ts: ev.created_at * 1000 }))
    if (profile.pubkey !== ev.pub) return false // 名片身份必须与事件签名者一致，防掉包
    const r: FriendRequest = { pub: profile.pubkey, card: profile, greeting: payload.greeting || '', ts: ev.created_at * 1000 }
    const existing = await listRequests()
    const old = existing.find(x => x.pub === r.pub)
    if (old && old.ts >= r.ts) return true // 已是较新的同一请求
    await replaceRequest(r)
    return true
  } catch { return false }
}

// 「接听」：把请求方加进我的通讯录，并把我的名片加密回给他，让他也把我加进去。
export async function acceptRequest(pub: string): Promise<boolean> {
  const id = await getIdentity()
  if (!id) return false
  const req = (await listRequests()).find(x => x.pub === pub)
  if (!req) return false
  await putContact({ pubkey: req.card.pubkey, remark: '', profile: req.card, addedAt: Date.now() })
  await delRequest(pub)
  const card = await mySignedCard()
  const payload: HandshakePayload = { card }
  const content = await encryptFor(req.card.xpub, JSON.stringify(payload))
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.FRIEND_ACCEPT,
    [['p', pub], ['v', '1']], content)
  relay.publish(ev)
  return true
}

// 收到「通过」：解密 -> 验签名 -> 把对方加进通讯录。到此双方才真正互为好友。
export async function receiveFriendAccept(ev: WireEvent): Promise<boolean> {
  const id = await getIdentity()
  if (!id || ev.pub === id.edPubHex) return false
  try {
    const payload: HandshakePayload = JSON.parse(await decryptFrom(id.xSeedHex, ev.content))
    const profile = await parseCard(JSON.stringify({ p: payload.card, ts: ev.created_at * 1000 }))
    if (profile.pubkey !== ev.pub) return false
    if (await getContact(profile.pubkey)) return true // 幂等
    await putContact({ pubkey: profile.pubkey, remark: '', profile, addedAt: Date.now() })
    return true
  } catch { return false }
}

// 「忽略」：从收件箱删掉，不加通讯录，也不回执——对方一直停在「已发出、等待通过」。
export async function ignoreRequest(pub: string) { await delRequest(pub) }
