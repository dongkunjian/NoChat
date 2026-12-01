// IndexedDB 本地存储（idb）。所有密钥、通讯录、群、消息密文只存本机。
// 恢复码只恢复 identity / contacts / groups / relays；messages 不进恢复码。
import { openDB, DBSchema, IDBPDatabase } from 'idb'
import type { IdentityKeys, Contact, Group, Message, RelayConfig, Profile, FriendRequest, DeviceInfo } from './types'

export interface StoredIdentity extends IdentityKeys {
  recoveryConfirmed: boolean
  createdAt: number
}

interface NoChatDB extends DBSchema {
  kv: { key: string; value: any }
  contacts: { key: string; value: Contact }
  groups: { key: string; value: Group }
  messages: { key: string; value: Message; indexes: { 'by-conv': string; 'by-ts': number } }
  relays: { key: string; value: RelayConfig }
  profiles: { key: string; value: Profile }
}

let dbp: Promise<IDBPDatabase<NoChatDB>> | null = null
function db() {
  if (!dbp) dbp = openDB<NoChatDB>('nochat', 1, {
    upgrade(d) {
      d.createObjectStore('kv')
      d.createObjectStore('contacts', { keyPath: 'pubkey' })
      d.createObjectStore('groups', { keyPath: 'id' })
      const m = d.createObjectStore('messages', { keyPath: 'id' })
      m.createIndex('by-conv', 'convId')
      m.createIndex('by-ts', 'ts')
      d.createObjectStore('relays', { keyPath: 'url' })
      d.createObjectStore('profiles', { keyPath: 'pubkey' })
    }
  })
  return dbp
}

// --- identity ---
export async function saveIdentity(id: StoredIdentity) { (await db()).put('kv', id, 'identity') }
export async function getIdentity(): Promise<StoredIdentity | undefined> { return (await db()).get('kv', 'identity') }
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
