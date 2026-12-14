// 好友互备 guardian（SEC-22）：把恢复包按 RS(5,8) 切片，分片加密分发给好友，
// 需要时向好友取回任意 k 片重建。协议层只复用现有 SHARD(1036) / SHARD_REQ(1034)，
// 不新增事件号；所有标签都取自 types.ts::TAGS（q=取件暗号，n=nonce，o=归属身份）。
//
// 安全边界：
// - 分片在离开本机前用接收方 xpub 做 E2E 加密；中继只见密文与路由标签。
// - 清单只含公钥、哈希、片号、TTL，不含明文、不含私钥。
// - 删除/过期只清 guardian 本地 kv，绝不动 messages/contacts 等聊天记录。
import { ERASURE_K, ERASURE_N } from './distributed-constants'
import { decodeShards, encodeShards } from './erasure'
import { buildSignedEvent, parseShardTag, verifyEvent } from './events'
import {
  EVENT_KIND, PROTOCOL_VERSION, TAGS, firstTag,
  type Contact, type IdentityKeys, type WireEvent
} from './types'
import { decryptFrom, encryptFor, fromB64, sha256Hex, sign, toB64, toHex, verify } from './crypto'
import { delKV, getIdentity, getKV, listContacts, listKVEntries, setKV } from './db'
import { relay } from './relay'

/** 默认 TTL：30 天（本模块内部统一用毫秒，写标签时转 Unix 秒）。 */
export const DEFAULT_GUARDIAN_TTL_MS = 30 * 24 * 60 * 60 * 1000
/** 取片超时：8 s（05 §3.2：并发 ≤4、8 s 超时重试 2 次）。 */
export const GUARDIAN_REQUEST_TIMEOUT_MS = 8_000
export const GUARDIAN_REQUEST_RETRIES = 2
export const GUARDIAN_FETCH_CONCURRENCY = 4

const MANIFEST_PREFIX = 'guardian:manifest:'
const HELD_PREFIX = 'guardian:held:'
const VERSION = 1

export type GuardianErrorCode =
  | 'no-identity'
  | 'no-friends'
  | 'invalid-data'
  | 'manifest-invalid'
  | 'manifest-not-found'
  | 'manifest-expired'
  | 'not-owner'
  | 'delivery-failed'
  | 'insufficient-shards'
  | 'recovery-failed'

export class GuardianError extends Error {
  readonly code: GuardianErrorCode
  constructor(code: GuardianErrorCode, message: string) {
    super(message)
    this.name = 'GuardianError'
    this.code = code
  }
}

export interface GuardianShardMeta {
  index: number
  hash: string   // 单片 SHA-256（hex）
  size: number
}

export interface GuardianAssignment {
  pubkey: string
  xpub: string
  index: number
}

/** guardian 清单：owner 签名覆盖除 sig 外的全部字段。 */
export interface GuardianManifest {
  v: 1
  owner: string
  blobId: string       // 32 hex（16B 随机取件暗号）
  size: number         // 原始数据字节数
  dataHash: string     // 原始数据 SHA-256（hex）
  k: number
  n: number
  createdAt: number    // 毫秒
  expiresAt: number    // 毫秒
  shards: GuardianShardMeta[]
  guardians: GuardianAssignment[]
  sig: string
}

export type UnsignedGuardianManifest = Omit<GuardianManifest, 'sig'>

/** 本机保存的备份记录：manifest + 实际发布成功的 guardian。 */
export interface GuardianRecord {
  v: 1
  manifest: GuardianManifest
  delivered: string[]
  savedAt: number
}

/** 作为 guardian 持有的别人的分片（只存分片，不存明文）。 */
export interface HeldGuardianShard {
  v: 1
  owner: string
  blobId: string
  index: number
  n: number
  k: number
  hash: string
  size: number
  expiresAt: number
  shard: string        // base64（RS 分片字节，不是完整明文）
  receivedAt: number
}

export interface GuardianShardRequest {
  to: string
  event: WireEvent
  blobId: string
  index: number
  nonce: string
}

/** 可替换传输层：默认真实中继；测试用内存 mock，不触网。 */
export interface GuardianTransport {
  publish(ev: WireEvent): Promise<boolean>
  requestShard(req: GuardianShardRequest, timeoutMs: number): Promise<WireEvent | null>
}

export interface DistributeGuardianOptions {
  ttlMs?: number
  now?: number
  maxGuardians?: number
  guardianPubkeys?: string[]
  transport?: GuardianTransport
}

export interface GuardianDistribution {
  blobId: string
  manifest: GuardianManifest
  delivered: string[]
  failed: Array<{ pubkey: string; error: string }>
}

export interface RecoverGuardianOptions {
  transport?: GuardianTransport
  timeoutMs?: number
  retries?: number
  concurrency?: number
  now?: number
}

export interface GuardianRecoveryResult {
  data: Uint8Array
  manifest: GuardianManifest
  usedIndices: number[]
}

export interface AcceptGuardianShardResult {
  ok: boolean
  reason?: string
  blobId?: string
  index?: number
  duplicate?: boolean
}

interface ShardPayload {
  v: 1
  manifest: GuardianManifest
  index: number
  shard: string
}

interface ShardRequestPayload {
  v: 1
  blobId: string
  owner: string
  ownerXpub: string
  index: number
  n: number
  nonce: string
  expiresAt: number
}

interface ShardResponsePayload {
  v: 1
  blobId: string
  owner: string
  index: number
  nonce: string
  shard: string
  hash: string
}

function randomHex(bytes = 16): string {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)))
}

function isHex(s: unknown, len: number): s is string {
  return typeof s === 'string' && new RegExp(`^[0-9a-fA-F]{${len}}$`).test(s)
}

function isInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n)
}

function heldKey(owner: string, blobId: string, index: number): string {
  return `${HELD_PREFIX}${owner}:${blobId}:${index}`
}

function fail(code: GuardianErrorCode, message: string): never {
  throw new GuardianError(code, message)
}

/** 清单签名规范串：固定字段顺序，避免 JSON key 顺序漂移导致验签失败。 */
export function guardianManifestCanonical(m: UnsignedGuardianManifest | GuardianManifest): string {
  return JSON.stringify([
    m.v, m.owner, m.blobId, m.size, m.dataHash, m.k, m.n, m.createdAt, m.expiresAt,
    m.shards.map(s => [s.index, s.hash, s.size]),
    m.guardians.map(g => [g.pubkey, g.xpub, g.index])
  ])
}

function manifestShapeOk(m: GuardianManifest): boolean {
  if (!m || m.v !== VERSION) return false
  if (!isHex(m.owner, 64) || !isHex(m.blobId, 32) || !isHex(m.dataHash, 64)) return false
  if (!isInt(m.size) || m.size < 0) return false
  if (!isInt(m.k) || !isInt(m.n) || m.k < 1 || m.n < m.k || m.n > 255) return false
  if (!isInt(m.createdAt) || !isInt(m.expiresAt) || m.expiresAt <= m.createdAt) return false
  if (!Array.isArray(m.shards) || m.shards.length !== m.n) return false
  const shardIdx = new Set<number>()
  for (const s of m.shards) {
    if (!s || !isInt(s.index) || s.index < 0 || s.index >= m.n || shardIdx.has(s.index)) return false
    if (!isHex(s.hash, 64) || !isInt(s.size) || s.size < 0) return false
    shardIdx.add(s.index)
  }
  if (!Array.isArray(m.guardians) || m.guardians.length === 0) return false
  const pubs = new Set<string>()
  const idxs = new Set<number>()
  for (const g of m.guardians) {
    if (!g || !isHex(g.pubkey, 64) || !isHex(g.xpub, 64)) return false
    if (!isInt(g.index) || g.index < 0 || g.index >= m.n || idxs.has(g.index)) return false
    if (pubs.has(g.pubkey)) return false
    pubs.add(g.pubkey)
    idxs.add(g.index)
  }
  return true
}

/** 验签 + 结构校验。任何异常都返回 false，调用方不得把 false 当“未知凭据”继续用。 */
export async function verifyGuardianManifest(m: GuardianManifest): Promise<boolean> {
  try {
    if (!m || typeof m.sig !== 'string' || !manifestShapeOk(m)) return false
    return await verify(m.owner, m.sig, guardianManifestCanonical(m))
  } catch {
    return false
  }
}

interface GuardianCandidate { pubkey: string; xpub: string }

/** 从通讯录挑好友：必须有签名资料里的 xpub；按 pubkey 排序保证可复现，最多 8 人。 */
function pickCandidates(contacts: Contact[], only?: string[]): GuardianCandidate[] {
  const allow = only && only.length ? new Set(only) : null
  const seen = new Set<string>()
  const out: GuardianCandidate[] = []
  for (const c of contacts) {
    if (!c || !isHex(c.pubkey, 64)) continue
    if (allow && !allow.has(c.pubkey)) continue
    if (seen.has(c.pubkey)) continue
    const xpub = c.profile?.xpub
    if (!isHex(xpub, 64)) continue
    seen.add(c.pubkey)
    out.push({ pubkey: c.pubkey, xpub })
  }
  out.sort((a, b) => a.pubkey.localeCompare(b.pubkey))
  return out.slice(0, ERASURE_N)
}

async function buildManifest(
  owner: string,
  edSeedHex: string,
  blobId: string,
  data: Uint8Array,
  shards: Uint8Array[],
  guardians: GuardianAssignment[],
  createdAt: number,
  expiresAt: number
): Promise<GuardianManifest> {
  const hashes = await Promise.all(shards.map(s => sha256Hex(s)))
  const unsigned: UnsignedGuardianManifest = {
    v: VERSION,
    owner,
    blobId,
    size: data.byteLength,
    dataHash: await sha256Hex(data),
    k: ERASURE_K,
    n: ERASURE_N,
    createdAt,
    expiresAt,
    shards: shards.map((s, index) => ({ index, hash: hashes[index], size: s.byteLength })),
    guardians
  }
  const sig = await sign(edSeedHex, guardianManifestCanonical(unsigned))
  return { ...unsigned, sig }
}

/**
 * 把一份数据切片、签名清单并加密分发给好友（一人一片，最多 8 片）。
 * 聊天记录不参与；只新增 guardian kv 与对外 SHARD 事件。
 */
export async function distributeGuardianBackup(
  data: Uint8Array,
  opts: DistributeGuardianOptions = {}
): Promise<GuardianDistribution> {
  const id = await getIdentity()
  if (!id) fail('no-identity', '本机没有身份，不能建立好友互备')
  if (!(data instanceof Uint8Array) || data.byteLength === 0) fail('invalid-data', '恢复包为空')
  const now = opts.now ?? Date.now()
  const ttlMs = opts.ttlMs ?? DEFAULT_GUARDIAN_TTL_MS
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) fail('invalid-data', 'TTL 必须为正数')
  const transport = opts.transport ?? relayGuardianTransport

  const contacts = await listContacts()
  const max = Math.min(Math.max(1, opts.maxGuardians ?? ERASURE_N), ERASURE_N)
  const candidates = pickCandidates(contacts, opts.guardianPubkeys).slice(0, max)
  if (candidates.length === 0) fail('no-friends', '没有可用的好友（需要好友资料里带加密公钥）')
  if (candidates.length < ERASURE_K) fail('no-friends', '好友不足 5 人，无法建立可恢复的 RS(5,8) 互备')

  let shards: Uint8Array[]
  try {
    shards = encodeShards(data)
  } catch (e) {
    fail('invalid-data', e instanceof Error ? e.message : 'RS 切片失败')
  }

  // 一人一片；好友少于 8 人时只分发前 m 片（m≥k 才有基本可恢复性）。
  const assignments: GuardianAssignment[] = candidates.map((c, index) => ({
    pubkey: c.pubkey, xpub: c.xpub, index
  }))
  const blobId = randomHex(16)
  const expiresAt = now + ttlMs
  const manifest = await buildManifest(id.edPubHex, id.edSeedHex, blobId, data, shards, assignments, now, expiresAt)

  const failed: Array<{ pubkey: string; error: string }> = []
  const delivered: string[] = []
  await Promise.all(assignments.map(async (g) => {
    try {
      const payload: ShardPayload = { v: VERSION, manifest, index: g.index, shard: toB64(shards[g.index]) }
      const content = await encryptFor(g.xpub, JSON.stringify(payload))
      const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.SHARD, shardTags(g.pubkey, manifest, g.index), content)
      const ok = await transport.publish(ev)
      if (ok) delivered.push(g.pubkey)
      else failed.push({ pubkey: g.pubkey, error: 'relay rejected or offline' })
    } catch (e) {
      failed.push({ pubkey: g.pubkey, error: e instanceof Error ? e.message : 'send failed' })
    }
  }))

  if (delivered.length === 0) fail('delivery-failed', '所有分片都未能发出')
  const record: GuardianRecord = { v: VERSION, manifest, delivered: delivered.slice(), savedAt: now }
  await setKV(MANIFEST_PREFIX + blobId, record)
  return { blobId, manifest, delivered: record.delivered, failed }
}

/** 分发/响应共用的 SHARD 标签；只用已登记字母。 */
function shardTags(toPub: string, manifest: GuardianManifest, index: number, nonce?: string): string[][] {
  const tags: string[][] = [
    [TAGS.recipient, toPub],
    [TAGS.owner, manifest.owner],
    [TAGS.query, manifest.blobId],
    [TAGS.shard, `${index}/${manifest.n}`],
    [TAGS.threshold, String(manifest.k)],
    [TAGS.hash, manifest.shards[index]?.hash ?? ''],
    [TAGS.expire, String(Math.floor(manifest.expiresAt / 1000))],
    [TAGS.role, 'guardian']
  ]
  if (nonce) tags.push([TAGS.ncNumber, nonce])
  tags.push([TAGS.version, PROTOCOL_VERSION])
  return tags
}

/** 本机保存的 guardian 清单（按创建时间倒序）。 */
export async function listGuardianManifests(): Promise<GuardianManifest[]> {
  const rows = await listKVEntries<GuardianRecord>(MANIFEST_PREFIX)
  return rows.map(r => r.value.manifest).sort((a, b) => b.createdAt - a.createdAt)
}

export async function getGuardianManifest(blobId: string): Promise<GuardianManifest | undefined> {
  return (await getKV<GuardianRecord>(MANIFEST_PREFIX + blobId))?.manifest
}

export async function getGuardianRecord(blobId: string): Promise<GuardianRecord | undefined> {
  return getKV<GuardianRecord>(MANIFEST_PREFIX + blobId)
}

/** 删除本机清单；只删 guardian kv，聊天记录不动。 */
export async function removeGuardianManifest(blobId: string): Promise<void> {
  await delKV(MANIFEST_PREFIX + blobId)
}

/** 作为 guardian 持有的分片列表（本地 kv）。 */
export async function listHeldGuardianShards(): Promise<HeldGuardianShard[]> {
  const rows = await listKVEntries<HeldGuardianShard>(HELD_PREFIX)
  return rows.map(r => r.value).sort((a, b) => b.receivedAt - a.receivedAt)
}


export async function getHeldGuardianShard(owner: string, blobId: string, index: number): Promise<HeldGuardianShard | undefined> {
  return getKV<HeldGuardianShard>(heldKey(owner, blobId, index))
}
export async function deleteHeldGuardianShard(owner: string, blobId: string, index: number): Promise<void> {
  await delKV(heldKey(owner, blobId, index))
}

/** TTL 清理：只清过期 manifest 与过期 held shard，返回清理条数。 */
export async function cleanupGuardianData(now = Date.now()): Promise<{ manifests: number; shards: number }> {
  let manifests = 0
  let shards = 0
  for (const row of await listKVEntries<GuardianRecord>(MANIFEST_PREFIX)) {
    if (row.value?.manifest?.expiresAt <= now) { await delKV(row.key); manifests++ }
  }
  for (const row of await listKVEntries<HeldGuardianShard>(HELD_PREFIX)) {
    if (row.value?.expiresAt <= now) { await delKV(row.key); shards++ }
  }
  return { manifests, shards }
}

export async function buildGuardianShardRequest(
  manifest: GuardianManifest,
  target: GuardianAssignment,
  id: IdentityKeys,
  nonce: string = randomHex(8)
): Promise<WireEvent> {
  const payload: ShardRequestPayload = {
    v: VERSION,
    blobId: manifest.blobId,
    owner: manifest.owner,
    ownerXpub: id.xPubHex,
    index: target.index,
    n: manifest.n,
    nonce,
    expiresAt: manifest.expiresAt
  }
  const content = await encryptFor(target.xpub, JSON.stringify(payload))
  return buildSignedEvent(
    id.edSeedHex, id.edPubHex, EVENT_KIND.SHARD_REQ,
    shardTags(target.pubkey, manifest, target.index, nonce),
    content
  )
}

async function checkShardResponse(
  ev: WireEvent,
  manifest: GuardianManifest,
  target: GuardianAssignment,
  nonce: string,
  id: IdentityKeys
): Promise<Uint8Array | null> {
  try {
    if (ev.kind !== EVENT_KIND.SHARD || ev.pub !== target.pubkey) return null
    if (!(await verifyEvent(ev))) return null
    if (firstTag(ev.tags, TAGS.recipient) !== id.edPubHex) return null
    if (firstTag(ev.tags, TAGS.owner) !== manifest.owner) return null
    if (firstTag(ev.tags, TAGS.query) !== manifest.blobId) return null
    if (firstTag(ev.tags, TAGS.shard) !== `${target.index}/${manifest.n}`) return null
    if (firstTag(ev.tags, TAGS.ncNumber) !== nonce) return null
    const payload = JSON.parse(await decryptFrom(id.xSeedHex, ev.content)) as Partial<ShardResponsePayload>
    if (payload?.v !== VERSION || payload.blobId !== manifest.blobId || payload.owner !== manifest.owner) return null
    if (payload.index !== target.index || typeof payload.shard !== 'string') return null
    const bytes = fromB64(payload.shard)
    const meta = manifest.shards[target.index]
    if (!meta || bytes.byteLength !== meta.size) return null
    const hash = await sha256Hex(bytes)
    if (hash !== meta.hash) return null
    if (payload.hash !== hash || firstTag(ev.tags, TAGS.hash) !== hash) return null
    return bytes
  } catch {
    return null
  }
}

async function runPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let cursor = 0
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    for (;;) {
      const i = cursor++
      if (i >= items.length) return
      await fn(items[i])
    }
  })
  await Promise.all(workers)
}

function combinations(items: number[], k: number): number[][] {
  const out: number[][] = []
  const cur: number[] = []
  const walk = (start: number): void => {
    if (cur.length === k) { out.push(cur.slice()); return }
    for (let i = start; i < items.length; i++) {
      cur.push(items[i])
      walk(i + 1)
      cur.pop()
    }
  }
  walk(0)
  return out
}

/**
 * 向清单里的 guardian 取片：并发 ≤4、单片超时重试；校验事件签名/片哈希/归属，
 * 收够 k 片后重建并校验整体 SHA-256。失败不落库、不返回半成品。
 */
export async function recoverGuardianBackup(
  blobIdOrManifest: string | GuardianManifest,
  opts: RecoverGuardianOptions = {}
): Promise<GuardianRecoveryResult> {
  const id = await getIdentity()
  if (!id) fail('no-identity', '本机没有身份，不能取回好友互备')

  let record: GuardianRecord | undefined
  let manifest: GuardianManifest
  let targets: GuardianAssignment[]
  if (typeof blobIdOrManifest === 'string') {
    record = await getKV<GuardianRecord>(MANIFEST_PREFIX + blobIdOrManifest)
    if (!record) fail('manifest-not-found', '本机没有这份 guardian 清单')
    manifest = record.manifest
    const delivered = new Set(record.delivered)
    targets = manifest.guardians.filter(g => delivered.has(g.pubkey))
  } else {
    manifest = blobIdOrManifest
    targets = manifest.guardians
  }

  if (!(await verifyGuardianManifest(manifest))) fail('manifest-invalid', 'guardian 清单签名/结构无效')
  if (manifest.owner !== id.edPubHex) fail('not-owner', '只能取回自己名下的备份')
  const now = opts.now ?? Date.now()
  if (manifest.expiresAt <= now) {
    if (record) await removeGuardianManifest(manifest.blobId)
    fail('manifest-expired', 'guardian 清单已过期')
  }

  const byIndex = new Map<number, GuardianAssignment>()
  for (const g of targets) if (!byIndex.has(g.index)) byIndex.set(g.index, g)
  const uniqueTargets = [...byIndex.values()]
  if (uniqueTargets.length < manifest.k) fail('insufficient-shards', `只有 ${uniqueTargets.length} 个 guardian，至少需要 ${manifest.k} 片`)

  const transport = opts.transport ?? relayGuardianTransport
  const timeoutMs = Math.max(1, opts.timeoutMs ?? GUARDIAN_REQUEST_TIMEOUT_MS)
  const retries = Math.max(0, opts.retries ?? GUARDIAN_REQUEST_RETRIES)
  const concurrency = Math.max(1, Math.min(opts.concurrency ?? GUARDIAN_FETCH_CONCURRENCY, 4))
  const shards = new Map<number, Uint8Array>()

  await runPool(uniqueTargets, concurrency, async (target) => {
    for (let attempt = 0; attempt <= retries; attempt++) {
      const nonce = randomHex(8)
      let ev: WireEvent | null = null
      try {
        const req = await buildGuardianShardRequest(manifest, target, id, nonce)
        ev = await transport.requestShard({ to: target.pubkey, event: req, blobId: manifest.blobId, index: target.index, nonce }, timeoutMs)
      } catch {
        ev = null
      }
      if (!ev) continue
      const bytes = await checkShardResponse(ev, manifest, target, nonce, id)
      if (bytes) {
        if (!shards.has(target.index)) shards.set(target.index, bytes)
        return
      }
    }
  })

  if (shards.size < manifest.k) fail('insufficient-shards', `只收到 ${shards.size} 片有效分片，至少需要 ${manifest.k} 片`)

  const indices = [...shards.keys()].sort((a, b) => a - b)
  for (const combo of combinations(indices, manifest.k)) {
    const slots: Array<Uint8Array | undefined> = new Array(manifest.n).fill(undefined)
    for (const idx of combo) slots[idx] = shards.get(idx)
    try {
      const data = decodeShards(slots, manifest.k, manifest.n, manifest.size)
      if (await sha256Hex(data) === manifest.dataHash) {
        return { data, manifest, usedIndices: combo }
      }
    } catch { /* 组合不可解，继续试下一组 */ }
  }
  fail('recovery-failed', '分片已收够，但无法还原出与清单哈希一致的数据')
}

/**
 * 作为 guardian 接收并保存别人的分片：验签 → 解密 → 验清单签名 → 验单片 SHA-256 → 落本地 kv。
 * 重复同一片是幂等成功；内容冲突/坏片一律拒绝。identity 参数仅供测试注入。
 */
export async function acceptGuardianShard(
  ev: WireEvent,
  identity?: IdentityKeys
): Promise<AcceptGuardianShardResult> {
  try {
    const id = identity ?? await getIdentity()
    if (!id) return { ok: false, reason: 'no-identity' }
    if (ev.kind !== EVENT_KIND.SHARD || ev.pub === id.edPubHex) return { ok: false, reason: 'wrong-kind' }
    if (firstTag(ev.tags, TAGS.recipient) !== id.edPubHex) return { ok: false, reason: 'not-for-me' }
    if (!(await verifyEvent(ev))) return { ok: false, reason: 'bad-signature' }
    const payload = JSON.parse(await decryptFrom(id.xSeedHex, ev.content)) as Partial<ShardPayload>
    const manifest = payload?.manifest
    if (payload?.v !== VERSION || typeof payload.shard !== 'string' || !isInt(payload.index) || !manifest) {
      return { ok: false, reason: 'bad-payload' }
    }
    if (!(await verifyGuardianManifest(manifest))) return { ok: false, reason: 'bad-manifest' }
    if (manifest.owner !== ev.pub || firstTag(ev.tags, TAGS.owner) !== manifest.owner) return { ok: false, reason: 'owner-mismatch' }
    if (firstTag(ev.tags, TAGS.query) !== manifest.blobId) return { ok: false, reason: 'blob-mismatch' }
    const parsed = parseShardTag(firstTag(ev.tags, TAGS.shard))
    if (!parsed || parsed.index !== payload.index || parsed.total !== manifest.n) return { ok: false, reason: 'index-mismatch' }
    const meta = manifest.shards[payload.index]
    if (!meta) return { ok: false, reason: 'index-mismatch' }
    if (firstTag(ev.tags, TAGS.hash) !== meta.hash) return { ok: false, reason: 'hash-tag-mismatch' }
    if (manifest.expiresAt <= Date.now()) return { ok: false, reason: 'expired' }
    const bytes = fromB64(payload.shard)
    if (bytes.byteLength !== meta.size) return { ok: false, reason: 'size-mismatch' }
    const hash = await sha256Hex(bytes)
    if (hash !== meta.hash) return { ok: false, reason: 'bad-shard-hash' }

    const key = heldKey(manifest.owner, manifest.blobId, payload.index)
    const existing = await getKV<HeldGuardianShard>(key)
    if (existing) {
      if (existing.hash === hash && existing.shard === payload.shard) {
        return { ok: true, duplicate: true, blobId: manifest.blobId, index: payload.index }
      }
      return { ok: false, reason: 'held-conflict' }
    }
    const held: HeldGuardianShard = {
      v: VERSION,
      owner: manifest.owner,
      blobId: manifest.blobId,
      index: payload.index,
      n: manifest.n,
      k: manifest.k,
      hash,
      size: meta.size,
      expiresAt: manifest.expiresAt,
      shard: payload.shard,
      receivedAt: Date.now()
    }
    await setKV(key, held)
    return { ok: true, blobId: manifest.blobId, index: payload.index }
  } catch {
    return { ok: false, reason: 'decrypt-or-store-failed' }
  }
}

/**
 * guardian 侧应答取片请求：先验请求签名/路由/加密，再只回传自己持有的对应片。
 * 返回 null 表示没片/请求无效；调用方负责发布（默认 responder 可直接用 relay）。
 */
export async function buildGuardianShardResponse(
  req: WireEvent,
  held: HeldGuardianShard,
  identity?: IdentityKeys
): Promise<WireEvent | null> {
  try {
    const id = identity ?? await getIdentity()
    if (!id) return null
    if (req.kind !== EVENT_KIND.SHARD_REQ || req.pub === id.edPubHex) return null
    if (firstTag(req.tags, TAGS.recipient) !== id.edPubHex) return null
    if (!(await verifyEvent(req))) return null
    if (held.expiresAt <= Date.now()) return null
    if (firstTag(req.tags, TAGS.owner) !== held.owner) return null
    if (firstTag(req.tags, TAGS.query) !== held.blobId) return null
    const parsed = parseShardTag(firstTag(req.tags, TAGS.shard))
    if (!parsed || parsed.index !== held.index || parsed.total !== held.n) return null
    const nonce = firstTag(req.tags, TAGS.ncNumber)
    if (!nonce) return null
    const payload = JSON.parse(await decryptFrom(id.xSeedHex, req.content)) as Partial<ShardRequestPayload>
    if (payload?.v !== VERSION || payload.owner !== held.owner || payload.blobId !== held.blobId) return null
    if (payload.index !== held.index || payload.n !== held.n || payload.nonce !== nonce) return null
    if (!isHex(payload.ownerXpub, 64) || !isInt(payload.expiresAt) || payload.expiresAt <= Date.now()) return null
    if (await sha256Hex(fromB64(held.shard)) !== held.hash) return null

    const out: ShardResponsePayload = {
      v: VERSION,
      blobId: held.blobId,
      owner: held.owner,
      index: held.index,
      nonce,
      shard: held.shard,
      hash: held.hash
    }
    const content = await encryptFor(payload.ownerXpub, JSON.stringify(out))
    const tags: string[][] = [
      [TAGS.recipient, held.owner],
      [TAGS.owner, held.owner],
      [TAGS.query, held.blobId],
      [TAGS.shard, `${held.index}/${held.n}`],
      [TAGS.threshold, String(held.k)],
      [TAGS.hash, held.hash],
      [TAGS.expire, String(Math.floor(held.expiresAt / 1000))],
      [TAGS.ncNumber, nonce],
      [TAGS.role, 'guardian'],
      [TAGS.version, PROTOCOL_VERSION]
    ]
    return buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.SHARD, tags, content)
  } catch {
    return null
  }
}


export interface RespondGuardianOptions {
  identity?: IdentityKeys
  transport?: GuardianTransport
}

/**
 * guardian 侧一步应答：识别 SHARD_REQ → 解出 owner/blobId/片号 → 查本地片 → 签名加密回传。
 * 传入 transport 时直接发布响应；不传则只返回事件，便于调用方自行控制发送。
 */
export async function respondToShardRequest(
  req: WireEvent,
  opts: RespondGuardianOptions = {}
): Promise<WireEvent | null> {
  try {
    const id = opts.identity ?? await getIdentity()
    if (!id) return null
    if (req.kind !== EVENT_KIND.SHARD_REQ) return null
    if (firstTag(req.tags, TAGS.recipient) !== id.edPubHex) return null
    if (!(await verifyEvent(req))) return null
    const p = JSON.parse(await decryptFrom(id.xSeedHex, req.content)) as Partial<ShardRequestPayload>
    if (p?.v !== VERSION || !isHex(p.owner, 64) || !isHex(p.blobId, 32) || !isInt(p.index)) return null
    const held = await getHeldGuardianShard(p.owner, p.blobId, p.index)
    if (!held) return null
    const ev = await buildGuardianShardResponse(req, held, id)
    if (ev && opts.transport) await opts.transport.publish(ev)
    return ev
  } catch {
    return null
  }
}

/**
 * relay 事件入口的 guardian 接线（SEC-22）：
 * - SHARD_REQ：验签/解密后从本地 held kv 取片，签名加密回传并发布；
 * - SHARD（role=guardian）：验签/验清单/验片哈希后落 held kv。
 * 返回 true 表示该事件已被 guardian 消费，调用方不应再进聊天管道。
 */
export interface GuardianRelayEventOptions extends RespondGuardianOptions {}

export async function handleGuardianRelayEvent(
  ev: WireEvent,
  opts: GuardianRelayEventOptions = {}
): Promise<boolean> {
  if (ev.kind === EVENT_KIND.SHARD_REQ) {
    const res = await respondToShardRequest(ev, {
      identity: opts.identity,
      transport: opts.transport ?? relayGuardianTransport
    })
    return !!res
  }
  if (ev.kind === EVENT_KIND.SHARD) {
    if (firstTag(ev.tags, TAGS.role) !== 'guardian') return false
    await acceptGuardianShard(ev, opts.identity)
    return true
  }
  return false
}

/**
 * 默认传输：走现有 relay。publish 只表示“已交给至少一条在线中继”，
 * 不等于好友已落盘；取片按 p/o/q/s/n 标签匹配响应，超时返回 null。
 */

export const relayGuardianTransport: GuardianTransport = {
  publish(ev: WireEvent): Promise<boolean> {
    return Promise.resolve(relay.publish(ev))
  },
  requestShard(req: GuardianShardRequest, timeoutMs: number): Promise<WireEvent | null> {
    return new Promise(resolve => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | undefined
      let off: (() => void) | undefined
      const finish = (value: WireEvent | null) => {
        if (settled) return
        settled = true
        if (timer !== undefined) clearTimeout(timer)
        if (off) off()
        resolve(value)
      }
      const wantShard = firstTag(req.event.tags, TAGS.shard)
      off = relay.onEvent((ev) => {
        if (ev.kind !== EVENT_KIND.SHARD) return
        if (firstTag(ev.tags, TAGS.recipient) !== req.event.pub) return
        if (firstTag(ev.tags, TAGS.owner) !== req.event.pub) return
        if (firstTag(ev.tags, TAGS.query) !== req.blobId) return
        if (firstTag(ev.tags, TAGS.shard) !== wantShard) return
        if (firstTag(ev.tags, TAGS.ncNumber) !== req.nonce) return
        finish(ev)
      })
      timer = setTimeout(() => finish(null), timeoutMs)
      if (!relay.publish(req.event)) finish(null)
    })
  }
}

