// 通讯录自备份 + 恢复事件（1031 RECOVER_REQ / 1032 RECOVER_RES）。
// 中继只看到密文；换设备凭 12 词身份码还原身份 → 1031 广播 → 持有者 1032 自动回传 → 并集合并。
//
// 老板 2026-12-02 决策：聊天记录备份「默认关、用户自己开」。
// 删除铁律：恢复/同步只增不改不删；applyLatest 已改为多来源并集合并，绝不"只取最新一份"。
import { getIdentity, putContact, putGroup, putMessage, listContacts, listGroups, listMessages, getMsgBackupEnabled } from './db'
import { encryptFor, decryptFrom } from './crypto'
import { buildSignedEvent } from './events'
import { EVENT_KIND } from './types'
import type { WireEvent, Contact, Group, Message } from './types'
import { DIST_EVENT_KIND, tag } from './distributed-constants'
import { applyBackupPayload, type BackupPayload } from './recovery'
import { relay } from './relay'

export type { BackupPayload } from './recovery'
export { applyBackupPayload } from './recovery'

/** 1031 RECOVER_REQ：标签 ep=身份代数（非 e），o=归属身份。 */
export async function publishRecoveryRequest(ownerPub: string, edSeedHex: string, epoch = 1, want: string[] = ['contacts', 'groups', 'posts', 'messages']): Promise<WireEvent> {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return buildSignedEvent(edSeedHex, ownerPub, DIST_EVENT_KIND.RECOVER_REQ,
    [['o', ownerPub], ['ep', String(epoch)], ['v', '1'], ['n', nonce], ['t', String(Math.floor(Date.now() / 1000))]],
    JSON.stringify({ v: 1, want, page: 0, bloomHint: '', sigProof: 'event-signature' }))
}

/**
 * 持有者侧：收到 1031 → 自动回传 1032（只发给请求者，不广播）。
 * 这是"持有者自动回传"的实现：无数据者沉默；加密给请求者 ownerPub 对应 xpub。
 */
export async function publishRecoveryResponse(req: WireEvent, payload: BackupPayload, toXPubHex: string, edSeedHex: string, edPubHex: string): Promise<WireEvent | null> {
  if (req.kind !== DIST_EVENT_KIND.RECOVER_REQ) return null
  const ownerPub = tag(req.tags, 'o')
  if (!ownerPub) return null
  const content = await encryptFor(toXPubHex, JSON.stringify(payload))
  return buildSignedEvent(edSeedHex, edPubHex, DIST_EVENT_KIND.RECOVER_RES,
    [['o', ownerPub], ['p', ownerPub], ['v', '1'], ['n', tag(req.tags, 'n') || req.id],
     ['ep', tag(req.tags, 'ep') || '1'], ['h', tag(req.tags, 'h') || ''], ['r', 'author']],
    content)
}

// 生成并发布一份自备份。通讯录/群/消息变化时调用。
// includeMessages 默认由 getMsgBackupEnabled 决定（默认关）。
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
    const convs = new Set<string>()
    for (const c of payload.contacts) convs.add(c.pubkey)
    for (const g of payload.groups) convs.add(g.id)
    convs.add('self')
    const messages: Message[] = []
    for (const conv of convs) messages.push(...await listMessages(conv))
    payload.messages = messages
  }
  const content = await encryptFor(id.xPubHex, JSON.stringify(payload))
  // v1 备份事件保持兼容（老端仍可读）；新的恢复走 1031/1032，标签带 ep/o。
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.BACKUP,
    [['p', id.edPubHex], ['o', id.edPubHex], ['ep', '1'], ['v', String(payload.v)]], content)
  relayedPublish(ev)
}

function relayedPublish(ev: WireEvent): void { relay.publish(ev) }

/**
 * 从中继取回所有自备份并**并集合并**（05 规格 §4.5，修正"只取最新一份"单点失败）。
 * 删除 2.4 s 硬等待趋势：事件驱动收齐后合并，不覆盖本地已有数据。
 */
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

/** 兼容旧名：多来源并集合并，绝不"只取最新一份"。 */
export async function applyLatest(events: WireEvent[], xSeedHex: string): Promise<{ contacts: number; groups: number; messages: number } | null> {
  if (!events.length) return null
  const payloads: BackupPayload[] = []
  for (const ev of events) {
    try {
      const p = JSON.parse(await decryptFrom(xSeedHex, ev.content)) as BackupPayload
      if (Array.isArray(p.contacts)) payloads.push(p)
    } catch { /* 单个损坏包不影响其他来源 */ }
  }
  if (!payloads.length) return null
  let total = { contacts: 0, groups: 0, messages: 0 }
  for (const p of payloads) {
    const part = await applyBackupPayload(p)
    total = { contacts: total.contacts + part.contacts, groups: total.groups + part.groups, messages: total.messages + part.messages }
  }
  return total
}

/** 收到 1032：验签 → 解密 → 并集合并（委托 recovery.handleRecoverRes）。 */
export async function handleRecoveryResponse(ev: WireEvent): Promise<boolean> {
  const { verifyEvent } = await import('./events')
  if (ev.kind !== DIST_EVENT_KIND.RECOVER_RES || !(await verifyEvent(ev))) return false
  const id = await getIdentity()
  if (!id) return false
  const to = tag(ev.tags, 'p')
  if (to && to !== id.edPubHex) return false
  let payload: BackupPayload
  try { payload = JSON.parse(await decryptFrom(id.xSeedHex, ev.content)) } catch { return false }
  if (!Array.isArray(payload.contacts)) return false
  await applyBackupPayload(payload)
  return true
}
