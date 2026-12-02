// 通讯录自备份：把 contacts/groups（+ 可选的聊天密文）用「我自己的加密公钥」加密后发到中继。
// 中继只看到密文，看不到内容；换设备凭恢复码还原身份后从中继取回，真正实现「恢复码带回身份和通讯录」。
//
// 老板 2026-12-02 决策：聊天记录备份「默认关、用户自己开」——默认只备份通讯录，
// 只有用户在「我」页主动打开「聊天记录自备份」，才把消息密文一并打包。守住默认隐私。
// v1 备份（老版本）只有 contacts/groups，恢复时照常兼容。
import { getIdentity, putContact, putGroup, putMessage, listContacts, listGroups, listMessages, getMsgBackupEnabled } from './db'
import { encryptFor, decryptFrom } from './crypto'
import { buildSignedEvent } from './events'
import { EVENT_KIND } from './types'
import type { WireEvent, Contact, Group, Message } from './types'
import { relay } from './relay'

interface BackupPayload {
  v: 1 | 2
  contacts: Contact[]
  groups: Group[]
  messages?: Message[]   // v2 且用户开启时才带
  ts: number
}

// 生成并发布一份自备份。通讯录/群/消息变化时调用。
// includeMessages 传 true 时打包所有会话的密文消息（默认由 getMsgBackupEnabled 决定）。
export async function publishBackup(): Promise<void> {
  const id = await getIdentity()
  if (!id || !relay.hasConnection()) return
  const withMessages = await getMsgBackupEnabled()
  const payload: BackupPayload = {
    v: withMessages ? 2 : 1,
    contacts: await listContacts(),
    groups: await listGroups(),
    ts: Date.now()
  }
  if (withMessages) {
    // 遍历所有已知会话，收集消息（密文 + 明文都在包里，但整包用我的公钥加密）
    const convs = new Set<string>()
    for (const c of payload.contacts) convs.add(c.pubkey)
    for (const g of payload.groups) convs.add(g.id)
    convs.add('self')
    const messages: Message[] = []
    for (const conv of convs) messages.push(...await listMessages(conv))
    payload.messages = messages
  }
  const content = await encryptFor(id.xPubHex, JSON.stringify(payload))
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.BACKUP,
    [['p', id.edPubHex], ['v', String(payload.v)]], content)
  relay.publish(ev)
}

// 从中继取回最新一份自备份并合并进本地（不覆盖已有的本地数据）。
// 返回恢复到的联系人/群/消息数量；无备份返回 null。
export async function restoreBackupFromRelay(): Promise<{ contacts: number; groups: number; messages: number } | null> {
  const id = await getIdentity()
  if (!id) return null
  const seen: WireEvent[] = []
  const off = relay.onEvent((ev) => {
    if (ev.kind === EVENT_KIND.BACKUP && ev.pub === id.edPubHex) seen.push(ev)
  })
  for (let i = 0; i < 12 && !relay.hasConnection(); i++) await new Promise(r => setTimeout(r, 200))
  relay.requestBackfill(0)
  await new Promise(r => setTimeout(r, 2000))
  off()
  return applyLatest(seen, id.xSeedHex)
}

async function applyLatest(events: WireEvent[], xSeedHex: string): Promise<{ contacts: number; groups: number; messages: number } | null> {
  if (!events.length) return null
  const latest = events.slice().sort((a, b) => b.created_at - a.created_at)[0]
  let payload: BackupPayload
  try {
    payload = JSON.parse(await decryptFrom(xSeedHex, latest.content))
  } catch { return null }
  if (!Array.isArray(payload.contacts)) return null
  const localContacts = await listContacts()
  const localGroups = await listGroups()
  const localCPub = new Set(localContacts.map(c => c.pubkey))
  const localGId = new Set(localGroups.map(g => g.id))
  let c = 0, g = 0, m = 0
  for (const ct of payload.contacts) {
    if (!localCPub.has(ct.pubkey)) { await putContact(ct); c++ }
  }
  for (const gr of payload.groups || []) {
    if (!localGId.has(gr.id)) { await putGroup(gr); g++ }
  }
  // v2 且带消息时才恢复；按消息 id 去重，不覆盖本地已有的
  if (Array.isArray(payload.messages)) {
    const convs = new Set<string>()
    for (const ct of payload.contacts) convs.add(ct.pubkey)
    for (const gr of payload.groups || []) convs.add(gr.id)
    convs.add('self')
    for (const conv of convs) {
      const localIds = new Set((await listMessages(conv)).map(x => x.id))
      for (const msg of payload.messages.filter(x => x.convId === conv)) {
        if (!localIds.has(msg.id)) { await putMessage(msg); m++ }
      }
    }
  }
  return { contacts: c, groups: g, messages: m }
}
