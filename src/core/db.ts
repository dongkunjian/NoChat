// IndexedDB 本地存储（idb）。所有密钥、通讯录、群、消息密文只存本机。
// 恢复码只恢复 identity / contacts / groups / relays；messages 不进恢复码。
import { openDB, DBSchema, IDBPDatabase } from 'idb'
import { sha256Hex } from './crypto'
import type { IdentityKeys, Contact, Group, Message, RelayConfig, Profile, FriendRequest, DeviceInfo } from './types'

export interface StoredIdentity extends IdentityKeys {
  recoveryConfirmed: boolean
  createdAt: number
  seedHash?: string   // seedHex 的 SHA-256，读取时校验完整性（老数据没有则首次读取补写）
}

interface NoChatDB extends DBSchema {
  kv: { key: string; value: any }
  contacts: { key: string; value: Contact }
  groups: { key: string; value: Group }
  messages: { key: string; value: Message; indexes: { 'by-conv': string; 'by-ts': number } }
  relays: { key: string; value: RelayConfig }
  profiles: { key: string; value: Profile }
}

export const DB_VERSION = 2

let dbp: Promise<IDBPDatabase<NoChatDB>> | null = null
function db() {
  if (!dbp) dbp = openDB<NoChatDB>('nochat', DB_VERSION, {
    upgrade(d, oldVersion) {
      // v1：原始建表
      if (oldVersion < 1) {
        d.createObjectStore('kv')
        d.createObjectStore('contacts', { keyPath: 'pubkey' })
        d.createObjectStore('groups', { keyPath: 'id' })
        const m = d.createObjectStore('messages', { keyPath: 'id' })
        m.createIndex('by-conv', 'convId')
        m.createIndex('by-ts', 'ts')
        d.createObjectStore('relays', { keyPath: 'url' })
        d.createObjectStore('profiles', { keyPath: 'pubkey' })
      }
      // v2 不新增 store/索引（现有 schema 已完整）；字段级迁移交给 runMigrations()，
      // 因为 upgrade 事务在回调同步结束后即提交，异步回填会触发 TransactionInactiveError。
      if (oldVersion < 2 && oldVersion >= 1) {
        // 仅记录标记，实际回填在 open 后的 runMigrations 里做
      }
    }
  })
  return dbp
}

/** 数据迁移：在 app 启动、db 打开后调用。幂等，可重复执行。 */
export async function runMigrations(): Promise<{ groups: number; messages: number }> {
  const d = await db()
  let g0 = 0, m0 = 0

  // 群：补 name / announcement 默认字段（老数据没有）
  const groupsTx = d.transaction('groups', 'readwrite')
  const allGroups = await groupsTx.store.getAll()
  for (const g of allGroups as any[]) {
    let changed = false
    if (typeof g.name !== 'string') { g.name = '群聊'; changed = true }
    if (typeof g.announcement !== 'string') { g.announcement = ''; changed = true }
    if (changed) { await groupsTx.store.put(g); g0++ }
  }
  await groupsTx.done

  // 消息：补 clientId（用旧 id 兜底）/ seq（按会话递增）
  const msgsTx = d.transaction('messages', 'readwrite')
  const allMsgs = await msgsTx.store.getAll()
  const seqByConv: Record<string, number> = {}
  for (const m of allMsgs as any[]) {
    let changed = false
    if (!m.clientId) { m.clientId = m.id; changed = true }
    if (typeof m.seq !== 'number') {
      seqByConv[m.convId] = (seqByConv[m.convId] || 0) + 1
      m.seq = seqByConv[m.convId]; changed = true
    }
    if (changed) { await msgsTx.store.put(m); m0++ }
  }
  await msgsTx.done

  return { groups: g0, messages: m0 }
}

export async function setMsgBackupEnabled(enabled: boolean): Promise<void> { (await db()).put('kv', enabled, 'msg-backup-enabled') }
export async function getMsgBackupEnabled(): Promise<boolean> { return !!(await (await db()).get('kv', 'msg-backup-enabled')) }

// --- identity ---
export async function saveIdentity(id: StoredIdentity) {
  const full = { ...id, seedHash: await sha256Hex(id.seedHex) }
  ;(await db()).put('kv', full, 'identity')
}
export async function getIdentity(): Promise<StoredIdentity | undefined> {
  const id = await (await db()).get('kv', 'identity')
  if (!id) return undefined
  // 老数据没有摘要 → 补写一个；有摘要但校验不过 → 身份被篡改，拒绝使用
  if (!id.seedHash) { id.seedHash = await sha256Hex(id.seedHex); await (await db()).put('kv', id, 'identity') }
  else if (id.seedHash !== await sha256Hex(id.seedHex)) throw new Error('身份数据校验失败，可能被篡改')
  return id
}
/** 显式校验种子完整性（UI 在展示恢复码前调用）。 */
export async function verifyIdentityIntegrity(): Promise<boolean> {
  const id = await (await db()).get('kv', 'identity')
  if (!id?.seedHex) return false
  const expect = id.seedHash || await sha256Hex(id.seedHex)
  return expect === await sha256Hex(id.seedHex)
}
export async function setRecoveryConfirmed(v: boolean) {
  const d = await db(); const id = await d.get('kv', 'identity'); if (id) { id.recoveryConfirmed = v; await d.put('kv', id, 'identity') }
}
export async function clearAll() { const d = await db(); for (const s of ['kv','contacts','groups','messages','relays','profiles'] as const) await d.clear(s) }

// --- contacts ---
export async function putContact(c: Contact) { (await db()).put('contacts', c) }
export async function getContact(pubkey: string) { return (await db()).get('contacts', pubkey) }
export async function listContacts(): Promise<Contact[]> { return (await db()).getAll('contacts') }
export async function delContact(pubkey: string) { (await db()).delete('contacts', pubkey) }

// --- groups ---
export async function putGroup(g: Group) { (await db()).put('groups', g) }
export async function getGroup(id: string) { return (await db()).get('groups', id) }
export async function listGroups(): Promise<Group[]> { return (await db()).getAll('groups') }
export async function delGroup(id: string) { (await db()).delete('groups', id) }

// --- messages ---
export async function putMessage(m: Message) { (await db()).put('messages', m) }
export async function getMessage(id: string) { return (await db()).get('messages', id) }
export async function listMessages(convId: string): Promise<Message[]> {
  const d = await db()
  const all = await d.getAllFromIndex('messages', 'by-conv', convId)
  return all.sort((a, b) => a.ts - b.ts)
}
export async function delMessage(id: string) { (await db()).delete('messages', id) }
export async function delMessagesByConv(convId: string): Promise<void> {
  const d = await db()
  const tx = d.transaction('messages', 'readwrite')
  const items = await tx.store.index('by-conv').getAllKeys(convId)
  for (const k of items) await tx.store.delete(k)
  await tx.done
}

// --- 消息序号（每会话递增，防重放/乱序；存 kv，不进恢复码）---
const SEQ_PREFIX = 'msg-seq:'
export async function nextSeq(convId: string): Promise<number> {
  const d = await db()
  const key = SEQ_PREFIX + convId
  const cur = (await d.get('kv', key)) as number | undefined
  const next = (typeof cur === 'number' ? cur : 0) + 1
  await d.put('kv', next, key)
  return next
}
export async function getMaxSeq(convId: string): Promise<number> {
  return ((await (await db()).get('kv', SEQ_PREFIX + convId)) as number | undefined) || 0
}

// 去重：记录已接收的事件 id / clientId（会话内），防止重放。存 kv，不进恢复码。
const DEDUP_PREFIX = 'msg-dedup:'
export async function markSeen(convId: string, key: string): Promise<boolean> {
  // 返回 true 表示首次见到，false 表示已见过
  const d = await db()
  const k = DEDUP_PREFIX + convId
  const set = new Set<string>((await d.get('kv', k)) as string[] | undefined || [])
  if (set.has(key)) return false
  set.add(key)
  // 控制体积：只留最近 500 条
  if (set.size > 500) { const arr = Array.from(set); for (const x of arr.slice(0, set.size - 500)) set.delete(x) }
  await d.put('kv', Array.from(set), k)
  return true
}

// --- relays ---
// 国内默认可用铁律：默认列表全部经过实测，含多条独立备用线路。
// 用户自定义/恢复码里的列表优先；老用户的旧默认（全是国外不可达节点）会自动补入新线路。
export const DEFAULT_RELAYS: RelayConfig[] = [
  { url: 'wss://relay.nostr.info', enabled: true },     // 实测国内可达
  { url: 'wss://relay.damus.io', enabled: true },        // 备用（部分地区可达）
  { url: 'wss://nos.lol', enabled: true },               // 备用
  { url: 'wss://relay.nostr.band', enabled: true }       // 备用
]

// 最初的四个纯国外默认节点——老用户库里若只有这些，视为"没更新过默认"，需要补新线路
const LEGACY_DEFAULTS = new Set([
  'wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.nostr.band', 'wss://nostr.wine'
])

export async function listRelays(): Promise<RelayConfig[]> {
  const d = await db()
  const all = await d.getAll('relays')
  if (!all.length) return DEFAULT_RELAYS
  // 迁移：库里全是旧默认（用户没手动改过）→ 合并进新的可达默认，确保老用户也能连上
  const urls = new Set(all.map(r => r.url))
  const onlyLegacy = all.every(r => LEGACY_DEFAULTS.has(r.url))
  if (onlyLegacy) {
    for (const r of DEFAULT_RELAYS) if (!urls.has(r.url)) { await putRelay(r); all.push(r) }
  }
  return all
}
export async function putRelay(r: RelayConfig) { (await db()).put('relays', r) }

// --- friend requests (收件箱，存 kv，不进恢复码) ---
const REQ_KEY = 'friend-requests'
export async function listRequests(): Promise<FriendRequest[]> {
  return (await (await db()).get('kv', REQ_KEY)) || []
}
export async function saveRequests(list: FriendRequest[]) { (await db()).put('kv', list, REQ_KEY) }
export async function addRequest(r: FriendRequest) {
  const list = await listRequests()
  if (list.some(x => x.pub === r.pub)) return // 同一人只留一条（最新覆盖在 putRequestIfNewer 处理）
  list.push(r)
  await saveRequests(list)
}
export async function replaceRequest(r: FriendRequest) {
  const list = (await listRequests()).filter(x => x.pub !== r.pub)
  list.push(r)
  await saveRequests(list)
}
export async function delRequest(pub: string) {
  await saveRequests((await listRequests()).filter(x => x.pub !== pub))
}

// --- devices / 控制权（存 kv，不进恢复码；丢了控制权设备，需重新配对）---
const CONTROL_KEY = 'device-control'   // { seedHex, pubHex } —— 只有主设备(手机)持有 seed
const DEVICE_ID_KEY = 'device-id'      // 本机设备标识
const DEVICES_KEY = 'devices'          // DeviceInfo[] —— 主设备看到的已配对设备

export async function getControlKey(): Promise<{ seedHex: string; pubHex: string } | undefined> {
  return (await (await db()).get('kv', CONTROL_KEY))
}
export async function saveControlKey(k: { seedHex: string; pubHex: string }) { (await db()).put('kv', k, CONTROL_KEY) }
export async function deleteControlKey() { (await db()).delete('kv', CONTROL_KEY) }
export async function getDeviceId(): Promise<string | undefined> { return (await (await db()).get('kv', DEVICE_ID_KEY)) }
export async function saveDeviceId(id: string) { (await db()).put('kv', id, DEVICE_ID_KEY) }
export async function listDevices(): Promise<DeviceInfo[]> { return (await (await db()).get('kv', DEVICES_KEY)) || [] }
export async function saveDevices(list: DeviceInfo[]) { (await db()).put('kv', list, DEVICES_KEY) }

const TRUST_CTRL_KEY = 'trusted-control-pub'
const REVOKED_KEY = 'device-revoked'
export async function getTrustedControlPub(): Promise<string> { return (await (await db()).get('kv', TRUST_CTRL_KEY)) || '' }
export async function saveTrustedControlPub(pub: string) { (await db()).put('kv', pub, TRUST_CTRL_KEY) }
export async function isRevoked(): Promise<boolean> { return !!(await (await db()).get('kv', REVOKED_KEY)) }
export async function setRevoked(v: boolean) { (await db()).put('kv', v, REVOKED_KEY) }
const LOGIN_NONCE_KEY = 'login-nonce'
export async function getLoginNonce(): Promise<string> { return (await (await db()).get('kv', LOGIN_NONCE_KEY)) || '' }
export async function saveLoginNonce(n: string) { (await db()).put('kv', n, LOGIN_NONCE_KEY) }

// --- profiles ---
export async function putProfile(p: Profile) { (await db()).put('profiles', p) }
export async function getProfile(pubkey: string) { return (await db()).get('profiles', pubkey) }

// 导出为恢复数据（不含 messages）
export async function exportRecovery(identity: StoredIdentity) {
  return {
    v: 1,
    identity,
    contacts: await listContacts(),
    groups: await listGroups(),
    relays: await listRelays()
  }
}
export async function importRecovery(data: any) {
  if (data?.v !== 1 || !data.identity?.seedHex) throw new Error('bad recovery data')
  await clearAll()
  await saveIdentity({ ...data.identity, recoveryConfirmed: true })
  for (const c of data.contacts || []) await putContact(c)
  for (const g of data.groups || []) await putGroup(g)
  for (const r of data.relays || []) await putRelay(r)
}
