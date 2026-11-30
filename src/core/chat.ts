// 消息服务：单聊加密收发、群聊收发、拉人踢人换钥匙。
import { getIdentity, getContact, putContact, listContacts, getGroup, putGroup, putMessage, listMessages, getProfile, putProfile } from './db'
import { encryptFor, decryptFrom, encryptSym, decryptSym, makeGroupKey, sign, verify } from './crypto'
import { buildSignedEvent, bodyToJson, jsonToBody, profileCanonical, type MessageBody } from './events'
import { EVENT_KIND, type Message, type WireEvent, type Member } from './types'
import { relay } from './relay'

// ---------- 发送单聊 ----------
export async function sendDM(toPub: string, body: Omit<MessageBody, 'v' | 'clientId'>): Promise<Message> {
  const id = await getIdentity()
  const contact = await getContact(toPub)
  if (!id || !contact) throw new Error('no identity or contact')
  const full: MessageBody = { ...body, v: '1', clientId: crypto.randomUUID() }
  const content = await encryptFor(contact.profile?.xpub || '', bodyToJson(full))
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.DM,
    [['p', toPub], ['v', '1']], content)
  const msg: Message = {
    id: ev.id, convId: toPub, kind: 'dm', from: id.edPubHex, to: toPub,
    type: full.type as Message['type'], plaintext: full.text || '',
    media: full.media ? { mime: full.media.mime, dataUrl: full.media.dataUrl, durationMs: full.media.durationMs, cipher: content } : undefined,
    ciphertext: content, ts: ev.created_at * 1000, status: 'sending'
  }
  await putMessage(msg)
  const sent = relay.publish(ev)
  msg.status = sent ? 'sent' : 'failed'; await putMessage(msg)
  return msg
}

// ---------- 发送群聊 ----------
export async function sendGroup(groupId: string, body: Omit<MessageBody, 'v' | 'clientId'>): Promise<Message> {
  const id = await getIdentity()
  const g = await getGroup(groupId)
  if (!id || !g) throw new Error('no identity or group')
  const full: MessageBody = { ...body, v: '1', clientId: crypto.randomUUID() }
  const content = await encryptSym(g.key, bodyToJson(full))
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.GROUP,
    [['g', groupId], ['v', '1']], content)
  const msg: Message = {
    id: ev.id, convId: groupId, kind: 'group', from: id.edPubHex, groupId,
    type: full.type as Message['type'], plaintext: full.text || '',
    media: full.media ? { mime: full.media.mime, dataUrl: full.media.dataUrl, durationMs: full.media.durationMs, cipher: content } : undefined,
    ciphertext: content, ts: ev.created_at * 1000, status: 'sending'
  }
  await putMessage(msg)
  const sent = relay.publish(ev)
  msg.status = sent ? 'sent' : 'failed'; await putMessage(msg)
  return msg
}

// ---------- 接收事件 ----------
export async function receiveEvent(ev: WireEvent): Promise<Message | null> {
  const id = await getIdentity()
  if (!id || ev.pub === id.edPubHex) return null
  let contentText: string
  let kind: 'dm' | 'group'
  let convId: string

  if (ev.kind === EVENT_KIND.DM) {
    const toTag = ev.tags.find(t => t[0] === 'p')?.[1]
    if (toTag !== id.edPubHex) return null
    contentText = await decryptFrom(id.xSeedHex, ev.content)
    kind = 'dm'; convId = ev.pub
  } else if (ev.kind === EVENT_KIND.GROUP) {
    const gTag = ev.tags.find(t => t[0] === 'g')?.[1]
    const g = gTag ? await getGroup(gTag) : undefined
    if (!g) return null
    contentText = await decryptSym(g.key, ev.content)
    kind = 'group'; convId = gTag!
  } else if (ev.kind === EVENT_KIND.PROFILE) {
    await receiveProfile(ev)
    return null
  } else return null

  let body: MessageBody
  try { body = jsonToBody(contentText) } catch { return null }
  if (body.type === 'group-key') {
    await applyGroupKey(body)
    return null
  }
  // 去重
  const existing = await listMessages(convId)
  if (existing.some(m => m.id === ev.id)) return null

  const msg: Message = {
    id: ev.id, convId, kind, from: ev.pub,
    type: body.type, plaintext: body.text || '',
    media: body.media ? { mime: body.media.mime, dataUrl: body.media.dataUrl, durationMs: body.media.durationMs, cipher: ev.content } : undefined,
    ciphertext: ev.content, ts: ev.created_at * 1000, status: 'sent'
  }
  await putMessage(msg)
  return msg
}

async function applyGroupKey(body: MessageBody) {
  if (!body.groupId || !body.key) return
  const g = await getGroup(body.groupId)
  if (!g) return // 只接受自己已加入的群的新钥匙
  g.key = body.key
  await putGroup(g)
}

async function receiveProfile(ev: WireEvent) {
  try {
    const p = JSON.parse(ev.content)
    if (p?.pubkey !== ev.pub || !p?.xpub) return
    const ok = await verify(p.pubkey, p.sig, profileCanonical(p))
    if (!ok) return
    await putProfile(p)
    const c = await getContact(ev.pub)
    if (c) { c.profile = p; await putContact(c) }
  } catch { /* ignore bad profile */ }
}

// ---------- 群管理 ----------
export async function createGroup(): Promise<string> {
  const id = await getIdentity()
  if (!id) throw new Error('no identity')
  const gid = crypto.randomUUID()
  await putGroup({ id: gid, key: makeGroupKey(), members: [{ pubkey: id.edPubHex, invitedBy: id.edPubHex }], createdAt: Date.now() })
  return gid
}

// 拉人：只能从自己通讯录里拉。拉进来的人由我负责。
export async function inviteToGroup(groupId: string, pubkey: string) {
  const me = await getIdentity(); const g = await getGroup(groupId); const c = await getContact(pubkey)
  if (!me || !g || !c) throw new Error('invalid invite')
  if (g.members.some(m => m.pubkey === pubkey)) return
  g.members.push({ pubkey, invitedBy: me.edPubHex })
  await putGroup(g)
  // 把当前群钥匙加密发给新成员（否则他解不开群消息）
  if (c.profile?.xpub) {
    const keyBody: MessageBody = { v: '1', type: 'group-key', groupId, key: g.key, text: `【系统】${me.edPubHex.slice(0, 6)} 邀请你加入群聊`, clientId: crypto.randomUUID() }
    const content = await encryptFor(c.profile.xpub, bodyToJson(keyBody))
    const ev = await buildSignedEvent(me.edSeedHex, me.edPubHex, EVENT_KIND.DM, [['p', pubkey], ['v', '1']], content)
    relay.publish(ev)
  }
}

// 踢人：只能踢自己拉进来的人；踢后轮换群密钥并只给留下的人（需重新分发新钥匙）。
export async function kickFromGroup(groupId: string, pubkey: string): Promise<boolean> {
  const me = await getIdentity(); const g = await getGroup(groupId)
  if (!me || !g) return false
  const target = g.members.find(m => m.pubkey === pubkey)
  if (!target || target.invitedBy !== me.edPubHex) return false // 不是我拉的，不能踢
  g.members = g.members.filter(m => m.pubkey !== pubkey)
  g.key = makeGroupKey() // 换钥匙：被踢者旧钥匙失效
  await putGroup(g)
  // 给留下的每个成员单独加密分发新钥匙（通过 DM 加密通道）
  for (const m of g.members) {
    if (m.pubkey === me.edPubHex) continue
    const c = await getContact(m.pubkey)
    if (!c?.profile?.xpub) continue
    const keyBody: MessageBody = { v: '1', type: 'group-key', groupId, key: g.key, text: '【系统】群密钥已更新', clientId: crypto.randomUUID() }
    const content = await encryptFor(c.profile.xpub, bodyToJson(keyBody))
    const ev = await buildSignedEvent(me.edSeedHex, me.edPubHex, EVENT_KIND.DM, [['p', m.pubkey], ['v', '1']], content)
    relay.publish(ev)
  }
  return true
}

export { listMessages }
