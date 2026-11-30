// 通讯录自备份：把 contacts/groups 用「我自己的加密公钥」加密后发到中继。
// 中继只看到密文，看不到通讯录；换设备凭恢复码还原身份后，从中继取回自己的密文解密，
// 真正实现「恢复码带回身份和通讯录」。聊天记录永不备份。
import { getIdentity, putContact, putGroup, listRelays, listContacts, listGroups } from './db'
import { encryptFor, decryptFrom } from './crypto'
import { buildSignedEvent } from './events'
import { EVENT_KIND } from './types'
import type { WireEvent, Contact, Group } from './types'
import { relay } from './relay'

interface BackupPayload {
  v: 1
  contacts: Contact[]
  groups: Group[]
  ts: number
}

// 生成并发布一份自备份。通讯录/群变化时调用。
export async function publishBackup(): Promise<void> {
  const id = await getIdentity()
  if (!id || !relay.hasConnection()) return
  const payload: BackupPayload = {
    v: 1,
    contacts: await listContacts(),
    groups: await listGroups(),
    ts: Date.now()
  }
  const content = await encryptFor(id.xPubHex, JSON.stringify(payload))
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.BACKUP,
    [['p', id.edPubHex], ['v', '1']], content)
  relay.publish(ev)
}

// 从中继取回最新一份自备份并合并进本地（不覆盖已有的本地数据）。
// 返回恢复到的联系人/群数量；无备份返回 null。
export async function restoreBackupFromRelay(): Promise<{ contacts: number; groups: number } | null> {
  const id = await getIdentity()
  if (!id) return null
  const seen: WireEvent[] = []
  const off = relay.onEvent((ev) => {
    if (ev.kind === EVENT_KIND.BACKUP && ev.pub === id.edPubHex) seen.push(ev)
  })
  // 尽量等到中继连上，再请求历史（since=0 取全部备份）。
  for (let i = 0; i < 12 && !relay.hasConnection(); i++) await new Promise(r => setTimeout(r, 200))
  relay.requestBackfill(0)
  await new Promise(r => setTimeout(r, 2000))
  off()
  return applyLatest(seen, id.xSeedHex)
}

async function applyLatest(events: WireEvent[], xSeedHex: string): Promise<{ contacts: number; groups: number } | null> {
  if (!events.length) return null
  // 内容相同时去重（多次备份可能内容一致），按时间取最新。
  const latest = events.slice().sort((a, b) => b.created_at - a.created_at)[0]
  let payload: BackupPayload
  try {
    payload = JSON.parse(await decryptFrom(xSeedHex, latest.content))
  } catch { return null }
  if (payload?.v !== 1 || !Array.isArray(payload.contacts)) return null
  const localContacts = await listContacts()
  const localGroups = await listGroups()
  const localCPub = new Set(localContacts.map(c => c.pubkey))
  const localGId = new Set(localGroups.map(g => g.id))
  let c = 0, g = 0
  for (const ct of payload.contacts) {
    if (!localCPub.has(ct.pubkey)) { await putContact(ct); c++ }
  }
  for (const gr of payload.groups || []) {
    if (!localGId.has(gr.id)) { await putGroup(gr); g++ }
  }
  return { contacts: c, groups: g }
}
