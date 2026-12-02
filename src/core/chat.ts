// 消息服务：单聊加密收发、群聊收发、拉人踢人换钥匙。
import { getIdentity, getContact, putContact, listContacts, getGroup, putGroup, putMessage, listMessages, getProfile, putProfile, nextSeq } from './db'
import { encryptFor, decryptFrom, encryptSym, decryptSym, makeGroupKey, sign, verify } from './crypto'
import { buildSignedEvent, bodyToJson, jsonToBody, profileCanonical, type MessageBody } from './events'
import { EVENT_KIND, type Message, type WireEvent, type Member } from './types'
import { relay } from './relay'

// 发送失败自动重试：1s/2s/4s 退避，最多 3 次；期间状态 retrying。
// 关键：不阻塞发送方 UI——消息先落本地（status=sending），立即返回；
// 后台重试成功后把状态改成 sent。中继短暂抖动时能自愈，用户不卡住。
const RETRY_DELAYS = [1000, 2000, 4000]
async function publishWithRetry(ev: WireEvent, msg: Message): Promise<void> {
  if (relay.publish(ev)) { msg.status = 'sent'; await putMessage(msg); return }
  msg.status = 'retrying'; await putMessage(msg)
  // 后台重试，不 await 完整个序列
  void (async () => {
    for (const delay of RETRY_DELAYS) {
      await new Promise(r => setTimeout(r, delay))
      if (relay.publish(ev)) {
        msg.status = 'sent'; await putMessage(msg); return
      }
    }
    msg.status = 'failed'; await putMessage(msg)
  })()
}

// ---------- 文件传输助手：发给自己（跨设备） ----------
export const SELF_CONV = 'self'
export async function sendSelfNote(body: Omit<MessageBody, 'v' | 'clientId'>): Promise<Message> {
  const id = await getIdentity()
  if (!id) throw new Error('no identity')
  const seq = await nextSeq(SELF_CONV)
  const full: MessageBody = { ...body, v: '1', clientId: crypto.randomUUID(), seq }
  const content = await encryptFor(id.xPubHex, bodyToJson(full)) // 用我自己的加密公钥——只有我的设备能解开
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.SELF_NOTE,
    [['p', id.edPubHex], ['v', '1']], content)
  const msg: Message = {
    id: ev.id, convId: SELF_CONV, kind: 'dm', from: id.edPubHex, to: id.edPubHex,
    type: full.type as Message['type'], plaintext: full.text || '',
    media: full.media ? { mime: full.media.mime, dataUrl: full.media.dataUrl, durationMs: full.media.durationMs, fileName: full.media.fileName, cipher: content } : undefined,
    ciphertext: content, ts: ev.created_at * 1000, status: 'sending', seq, clientId: full.clientId
  }
  await putMessage(msg)
  await publishWithRetry(ev, msg)
  return msg
}

// ---------- 发送单聊 ----------
export async function sendDM(toPub: string, body: Omit<MessageBody, 'v' | 'clientId'>): Promise<Message> {
  const id = await getIdentity()
  const contact = await getContact(toPub)
  if (!id || !contact) throw new Error('no identity or contact')
  const seq = await nextSeq(toPub)
  const full: MessageBody = { ...body, v: '1', clientId: crypto.randomUUID(), seq }
  const content = await encryptFor(contact.profile?.xpub || '', bodyToJson(full))
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.DM,
    [['p', toPub], ['v', '1']], content)
  const msg: Message = {
    id: ev.id, convId: toPub, kind: 'dm', from: id.edPubHex, to: toPub,
    type: full.type as Message['type'], plaintext: full.text || '',
    media: full.media ? { mime: full.media.mime, dataUrl: full.media.dataUrl, durationMs: full.media.durationMs, fileName: full.media.fileName, cipher: content } : undefined,
    ciphertext: content, ts: ev.created_at * 1000, status: 'sending', seq, clientId: full.clientId
  }
  await putMessage(msg)
  await publishWithRetry(ev, msg)
  return msg
}

// ---------- 发送群聊 ----------
export async function sendGroup(groupId: string, body: Omit<MessageBody, 'v' | 'clientId'>): Promise<Message> {
  const id = await getIdentity()
  const g = await getGroup(groupId)
  if (!id || !g) throw new Error('no identity or group')
  const seq = await nextSeq(groupId)
  const full: MessageBody = { ...body, v: '1', clientId: crypto.randomUUID(), seq }
  const content = await encryptSym(g.key, bodyToJson(full))
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.GROUP,
    [['g', groupId], ['v', '1']], content)
  const msg: Message = {
    id: ev.id, convId: groupId, kind: 'group', from: id.edPubHex, groupId,
    type: full.type as Message['type'], plaintext: full.text || '',
    media: full.media ? { mime: full.media.mime, dataUrl: full.media.dataUrl, durationMs: full.media.durationMs, fileName: full.media.fileName, cipher: content } : undefined,
    ciphertext: content, ts: ev.created_at * 1000, status: 'sending', seq, clientId: full.clientId
  }
  await putMessage(msg)
  await publishWithRetry(ev, msg)
  return msg
}

// ---------- 失败重发：用已存的密文重新发布，不改内容 ----------
export async function retryMessage(msgId: string): Promise<boolean> {
  const id = await getIdentity()
  if (!id) return false
  // 从各会话里找到这条消息（messages 表按 conv 索引，需遍历已知会话）
  const convs = new Set<string>()
  for (const c of await listContacts()) convs.add(c.pubkey)
  for (const g of await listGroupsCompat()) convs.add(g)
  convs.add(SELF_CONV)
  let target: Message | undefined
  for (const conv of convs) {
    const found = (await listMessages(conv)).find(m => m.id === msgId)
    if (found) { target = found; break }
  }
  if (!target) return false
  target.status = 'retrying'; await putMessage(target)
  // 重建事件：content/原签名都在消息里没存 sig，改用原 ciphertext 重新签一个等价事件
  // 但事件 id 由 content+时间决定，重发会得到新 id；为避免重复，这里只重发、去重靠 clientId。
  const kind = target.to === id.edPubHex ? EVENT_KIND.SELF_NOTE : (target.kind === 'group' ? EVENT_KIND.GROUP : EVENT_KIND.DM)
  const tags = target.kind === 'group'
    ? [['g', target.groupId || target.convId], ['v', '1']]
    : [['p', target.to || id.edPubHex], ['v', '1']]
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, kind, tags, target.ciphertext)
  const sent = relay.publish(ev)
  target.status = sent ? 'sent' : 'failed'; await putMessage(target)
  return sent
}

// 兼容：列出本地所有群 id（chat.ts 里 groupList 来自 store，这里从 db 取）
async function listGroupsCompat(): Promise<string[]> {
  const { listGroups } = await import('./db')
  return (await listGroups()).map(g => g.id)
}

// ---------- 接收事件 ----------
export async function receiveEvent(ev: WireEvent): Promise<Message | null> {
  const id = await getIdentity()
  if (!id) return null

  // 文件传输助手：发给我自己的消息。签名者必须是我本人；用自己的加密私钥解开。
  if (ev.kind === EVENT_KIND.SELF_NOTE) {
    const toTag = ev.tags.find(t => t[0] === 'p')?.[1]
    if (ev.pub !== id.edPubHex || toTag !== id.edPubHex) return null // 别人伪造的「我的笔记」丢弃
    let contentText: string
    try { contentText = await decryptFrom(id.xSeedHex, ev.content) } catch { return null }
    let body: MessageBody
    try { body = jsonToBody(contentText) } catch { return null }
    // 去重：发给自己时本机也会收到回环事件，用 id / clientId 判重即可。
    // 注意：这里不能做 seq 校验——发送时本机已推进 seq，回环的 seq 会被误判为重放。
    const existing = await listMessages(SELF_CONV)
    if (existing.some(m => m.id === ev.id || m.clientId === body.clientId || m.ciphertext === ev.content)) return null
    const msg: Message = {
      id: ev.id, convId: SELF_CONV, kind: 'dm', from: id.edPubHex, to: id.edPubHex,
      type: body.type as Message['type'], plaintext: body.text || '',
      media: body.media ? { mime: body.media.mime, dataUrl: body.media.dataUrl, durationMs: body.media.durationMs, fileName: body.media.fileName, cipher: ev.content } : undefined,
      ciphertext: ev.content, ts: ev.created_at * 1000, status: 'sent', seq: body.seq, clientId: body.clientId
    }
    await putMessage(msg)
    return msg
  }

  if (ev.pub === id.edPubHex) return null
  let contentText: string
  let kind: 'dm' | 'group'
  let convId: string

  if (ev.kind === EVENT_KIND.DM) {
    const toTag = ev.tags.find(t => t[0] === 'p')?.[1]
    if (toTag !== id.edPubHex) return null
    // 核心原则「只收通讯录里的人」：陌生人投递一律丢弃。
    // 群钥匙分发也走 DM，发送者必须是通讯录里的人（拉我进群的人必然在通讯录）。
    const fromContact = await getContact(ev.pub)
    if (!fromContact) return null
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
    await applyGroupKey(body, ev.pub, id.edPubHex)
    return null
  }
  // 去重：事件 id + clientId 双保险，重放/回环事件直接丢弃。
  // 注意：seq 由各设备独立生成，不能跨设备比较大小（会误杀），仅作记录与本地排序参考。
  const existing = await listMessages(convId)
  if (existing.some(m => m.id === ev.id || (!!body.clientId && m.clientId === body.clientId))) return null

  const msg: Message = {
    id: ev.id, convId, kind, from: ev.pub,
    type: body.type, plaintext: body.text || '',
    media: body.media ? { mime: body.media.mime, dataUrl: body.media.dataUrl, durationMs: body.media.durationMs, fileName: body.media.fileName, cipher: ev.content } : undefined,
    ciphertext: ev.content, ts: ev.created_at * 1000, status: 'sent', seq: body.seq, clientId: body.clientId
  }
  await putMessage(msg)
  return msg
}

// 收到群钥匙：首次加入时建群；更新时校验发送者身份与版本号，防重放。
async function applyGroupKey(body: MessageBody, fromPub: string, myPubLocal: string) {
  if (!body.groupId || !body.key) return
  const g = await getGroup(body.groupId)
  if (!g) {
    // 首次被拉进群：建群记录，邀请人就是发钥匙的人。
    // 每个用户只对自己的通讯录负责——邀请人必然在我通讯录里（receiveEvent 已校验）。
    await putGroup({
      id: body.groupId,
      key: body.key,
      keyVersion: body.keyVersion ?? 1,
      members: [
        { pubkey: fromPub, invitedBy: fromPub },
        { pubkey: myPubLocal, invitedBy: fromPub }
      ],
      createdAt: Date.now()
    })
    return
  }
  // 已是群成员：只有「我加入时那位邀请人」或群里的人能换钥匙，且版本号必须递增，防旧钥匙重放。
  const inviter = g.members.find(m => m.pubkey === myPubLocal)?.invitedBy
  const senderIsMember = g.members.some(m => m.pubkey === fromPub)
  if (fromPub !== inviter && !senderIsMember) return
  const incoming = body.keyVersion ?? 1
  const current = g.keyVersion ?? 0
  if (incoming <= current) return // 旧钥匙/重放，忽略
  g.keyVersion = incoming
  g.key = body.key
  await putGroup(g)
}

/** 只接受更新的资料，防止 relay 迟到重放的旧资料冲掉新头像/昵称。updatedAt 在签名范围内。 */
export function shouldAcceptProfile(local: { updatedAt?: number } | undefined, incoming: { updatedAt?: number }): boolean {
  if (!local) return true
  return typeof incoming.updatedAt === 'number' && incoming.updatedAt > (local.updatedAt || 0)
}

async function receiveProfile(ev: WireEvent) {
  try {
    const p = JSON.parse(ev.content)
    if (p?.pubkey !== ev.pub || !p?.xpub) return
    const ok = await verify(p.pubkey, p.sig, profileCanonical(p))
    if (!ok) return
    const local = await getProfile(ev.pub)
    if (shouldAcceptProfile(local, p)) {
      await putProfile(p)
      const c = await getContact(ev.pub)
      if (c) { c.profile = p; await putContact(c) }
    }
  } catch { /* ignore bad profile */ }
}

// ---------- 群管理 ----------
export async function createGroup(): Promise<string> {
  const id = await getIdentity()
  if (!id) throw new Error('no identity')
  const gid = crypto.randomUUID()
  await putGroup({ id: gid, key: makeGroupKey(), keyVersion: 1, members: [{ pubkey: id.edPubHex, invitedBy: id.edPubHex }], createdAt: Date.now() })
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
    const keyBody: MessageBody = { v: '1', type: 'group-key', groupId, key: g.key, keyVersion: 1, text: `【系统】${me.edPubHex.slice(0, 6)} 邀请你加入群聊`, clientId: crypto.randomUUID() }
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
  const nextVer = (g.keyVersion ?? 1) + 1
  g.keyVersion = nextVer
  await putGroup(g)
  // 给留下的每个成员单独加密分发新钥匙（通过 DM 加密通道）
  for (const m of g.members) {
    if (m.pubkey === me.edPubHex) continue
    const c = await getContact(m.pubkey)
    if (!c?.profile?.xpub) continue
    const keyBody: MessageBody = { v: '1', type: 'group-key', groupId, key: g.key, keyVersion: nextVer, text: '【系统】群密钥已更新', clientId: crypto.randomUUID() }
    const content = await encryptFor(c.profile.xpub, bodyToJson(keyBody))
    const ev = await buildSignedEvent(me.edSeedHex, me.edPubHex, EVENT_KIND.DM, [['p', m.pubkey], ['v', '1']], content)
    relay.publish(ev)
  }
  return true
}

// 改群名（本地设置，不传播；每个用户只对自己的通讯录/群负责）
export async function renameGroup(groupId: string, name: string): Promise<void> {
  const g = await getGroup(groupId)
  if (!g) return
  g.name = name.trim().slice(0, 40) || '群聊'
  await putGroup(g)
}

// 设群公告（本地设置）
export async function setGroupAnnouncement(groupId: string, text: string): Promise<void> {
  const g = await getGroup(groupId)
  if (!g) return
  g.announcement = text.trim().slice(0, 300)
  await putGroup(g)
}

// 退出群：本地删群记录与消息。不通知别人（去中心化：没人当群主，退群是自己的事）。
export async function leaveGroup(groupId: string): Promise<void> {
  const { delGroup, delMessagesByConv } = await import('./db')
  await delGroup(groupId)
  await delMessagesByConv(groupId)
}

// 主动轮换群密钥：换钥匙 + 版本号递增，给每个成员单独加密重发。
export async function rotateGroupKey(groupId: string): Promise<boolean> {
  const me = await getIdentity(); const g = await getGroup(groupId)
  if (!me || !g) return false
  const nextVer = (g.keyVersion ?? 1) + 1
  const newKey = makeGroupKey()
  g.key = newKey; g.keyVersion = nextVer
  await putGroup(g)
  for (const m of g.members) {
    if (m.pubkey === me.edPubHex) continue
    const c = await getContact(m.pubkey)
    if (!c?.profile?.xpub) continue
    const keyBody: MessageBody = { v: '1', type: 'group-key', groupId, key: newKey, keyVersion: nextVer, text: '【系统】群密钥已更新', clientId: crypto.randomUUID() }
    const content = await encryptFor(c.profile.xpub, bodyToJson(keyBody))
    const ev = await buildSignedEvent(me.edSeedHex, me.edPubHex, EVENT_KIND.DM, [['p', m.pubkey], ['v', '1']], content)
    relay.publish(ev)
  }
  return true
}

export { listMessages }
