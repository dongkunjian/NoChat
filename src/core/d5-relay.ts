// D5「读即中转」本地缓存状态机（05 §3.4 / §5.6）。
//
// 法则：读即缓存、缓存即共享、钥匙只给通讯录。
// 本模块只处理“密文块”的缓存/配额/淘汰/应答，不解密、不缓存明文、不删除聊天记录。
// 事件 kind 一律取自 types.ts::EVENT_KIND（经 distributed-constants 别名），本文件不新增事件号。
//
// 状态机（单条缓存记录）：
//   unseen --read--> fetching --fetch-ok--> cached --serve--> serving
//                         |                  |                |
//                    fetch-fail          expire/evict     expire/evict
//                         v                  v                v
//                      failed            expired          evicted
//   failed --retry--> fetching
//   expired --evict--> evicted
//
// 对外应答：收到 SHARD_REQ 后，仅当请求的 audienceTag 与缓存条目一致时才返回
// SHARD_RES + SHARD；节点级限速 20 次/分钟；TTL 到期立即停止服务（INV-5）。
import { DIST_EVENT_KIND, POST_PLAINTEXT_MAX_BYTES, tag } from './distributed-constants'
import { TAGS, type WireEvent } from './types'
import { fromB64, sha256Hex, toB64 } from './crypto'
import { buildSignedEvent } from './events'
import { getIdentity } from './db'
import { relay } from './relay'

/** 05 §3.4/§5.6：本机 posts 缓存 200 MiB、单条 160 KiB、对外服务 20 次/分钟/节点。 */
export const D5_LIMITS = Object.freeze({
  QUOTA_BYTES: 200 * 1024 * 1024,
  MAX_ENTRY_BYTES: POST_PLAINTEXT_MAX_BYTES,
  SERVE_LIMIT: 20,
  SERVE_WINDOW_MS: 60 * 1000,
  DEFAULT_TTL_MS: 7 * 24 * 60 * 60 * 1000
})

export const D5_QUOTA_BYTES = D5_LIMITS.QUOTA_BYTES
export const D5_MAX_ENTRY_BYTES = D5_LIMITS.MAX_ENTRY_BYTES
export const D5_SERVE_LIMIT = D5_LIMITS.SERVE_LIMIT
export const D5_SERVE_WINDOW_MS = D5_LIMITS.SERVE_WINDOW_MS
export const D5_DEFAULT_TTL_MS = D5_LIMITS.DEFAULT_TTL_MS

export type D5State = 'unseen' | 'fetching' | 'cached' | 'serving' | 'expired' | 'evicted' | 'failed'

export type D5Action =
  | 'read'
  | 'fetch-ok'
  | 'fetch-fail'
  | 'retry'
  | 'serve'
  | 'expire'
  | 'evict'
  | 'refresh'

export type D5ServeDenyReason =
  | 'not-a-request'
  | 'bad-request'
  | 'unknown-post'
  | 'audience-mismatch'
  | 'not-servable'
  | 'rate-limited'

export type D5IngestFailure =
  | 'missing-id'
  | 'missing-bytes'
  | 'malformed-content'
  | 'empty-bytes'
  | 'too-large'
  | 'bad-hash'
  | 'audience-required'
  | 'unsupported-kind'

/**
 * 单条缓存记录。`bytes` 只允许放密文块（或加密后的分片），本模块绝不写入明文。
 * postId/cid 是本地检索主键；sha256 是对 `bytes` 的完整性指纹（支持 16/64 hex 前缀校验）。
 */
export interface D5CacheEntry {
  postId: string
  cid: string
  bytes: Uint8Array
  sha256: string
  receivedAt: number
  lastServedAt: number
  size: number
  audience: string
  ttlExp: number
  state: D5State
}

/** 事件处理只依赖这几个字段，WireEvent 可直接传入。 */
export interface D5EventLike {
  id?: string
  pub?: string
  created_at?: number
  kind: number
  tags: string[][]
  content: string
  sig?: string
}

/** 待签名的出站事件载荷；签名/发布仍由 relay/events 负责。 */
export interface D5OutboundEvent {
  kind: number
  tags: string[][]
  content: string
}

export interface D5ServeResult {
  served: boolean
  reason?: D5ServeDenyReason
  events: D5OutboundEvent[]
  postId?: string
}

export interface D5IngestResult {
  cached: boolean
  postId?: string
  state: D5State
  reason?: D5IngestFailure
}

export interface D5FetchTicket {
  postId: string
  owner: boolean
  state: D5State
}

export interface D5CacheInput {
  postId?: string
  cid?: string
  bytes: Uint8Array
  sha256?: string
  audience: string
  ttlMs?: number
  ttlExp?: number
  receivedAt?: number
}

export interface D5RelayOptions {
  quotaBytes?: number
  maxEntryBytes?: number
  serveLimit?: number
  serveWindowMs?: number
  defaultTtlMs?: number
  now?: () => number
  /** 可选：在 audienceTag 相等之外，再校验请求者是否属于该受众。 */
  audienceMatcher?: (audience: string, request: D5EventLike) => boolean
}

export interface D5Stats {
  entries: number
  bytes: number
  quotaBytes: number
  serveCountInWindow: number
}

type TransitionTable = Readonly<Record<D5State, Readonly<Partial<Record<D5Action, D5State>>>>>

const TRANSITIONS: TransitionTable = Object.freeze({
  unseen: Object.freeze({ read: 'fetching' }),
  fetching: Object.freeze({ 'fetch-ok': 'cached', 'fetch-fail': 'failed' }),
  cached: Object.freeze({ serve: 'serving', expire: 'expired', evict: 'evicted', refresh: 'cached' }),
  serving: Object.freeze({ serve: 'serving', expire: 'expired', evict: 'evicted', refresh: 'cached' }),
  expired: Object.freeze({ evict: 'evicted', refresh: 'cached' }),
  failed: Object.freeze({ retry: 'fetching', evict: 'evicted' }),
  evicted: Object.freeze({})
})

export function canTransition(state: D5State, action: D5Action): boolean {
  return TRANSITIONS[state][action] !== undefined
}

/** 纯状态迁移：非法迁移直接抛错，便于单测与调用方尽早暴露 bug。 */
export function transition(state: D5State, action: D5Action): D5State {
  const next = TRANSITIONS[state][action]
  if (!next) throw new Error(`D5 非法状态迁移：${state} --${action}-->`)
  return next
}

/** TTL 到期判定：ttlExp=0 表示“不自动过期”。 */
export function isExpired(entry: Pick<D5CacheEntry, 'ttlExp'>, now: number): boolean {
  return entry.ttlExp > 0 && now >= entry.ttlExp
}

/** 纯 LRU 选择：默认按首次落库时间 receivedAt（05 §5.6）。 */
export function selectLruEvictions(
  entries: readonly D5CacheEntry[],
  quotaBytes: number,
  key: 'receivedAt' | 'lastServedAt' = 'receivedAt'
): string[] {
  const sorted = entries.slice().sort((a, b) => {
    const av = key === 'lastServedAt' ? (a.lastServedAt || a.receivedAt) : a.receivedAt
    const bv = key === 'lastServedAt' ? (b.lastServedAt || b.receivedAt) : b.receivedAt
    if (av !== bv) return av - bv
    return a.postId < b.postId ? -1 : a.postId > b.postId ? 1 : 0
  })
  let total = entries.reduce((sum, e) => sum + e.size, 0)
  const out: string[] = []
  for (const e of sorted) {
    if (total <= quotaBytes) break
    out.push(e.postId)
    total -= e.size
  }
  return out
}

function isHashHex(value: string): boolean {
  return /^[0-9a-f]+$/.test(value) && value.length >= 16 && value.length <= 64 && value.length % 2 === 0
}

/** 支持完整 64 hex 精确匹配，也支持 05 规格里的 contentHash16 前缀匹配。 */
export function hashMatches(expected: string, actual: string): boolean {
  const e = expected.trim().toLowerCase()
  const a = actual.trim().toLowerCase()
  if (!isHashHex(e) || !isHashHex(a)) return false
  return a === e || a.startsWith(e)
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function parseObject(content: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(content)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    return value as Record<string, unknown>
  } catch {
    return null
  }
}

function positive(value: number | undefined, fallback: number, name: string): number {
  const n = value ?? fallback
  if (!Number.isFinite(n) || n <= 0) throw new Error(`D5 ${name} 必须是正数`)
  return n
}

/**
 * D5 本地缓存与应答器。所有时间均可注入，便于单测 TTL/限速/并发。
 * 安全不变量：进入 entries 的 bytes 必须先通过 sha256 校验；只对 audience 命中者应答。
 */
export class D5Relay {
  private readonly quotaBytes: number
  private readonly maxEntryBytes: number
  private readonly serveLimit: number
  private readonly serveWindowMs: number
  private readonly defaultTtlMs: number
  private readonly clock: () => number
  private readonly audienceMatcher?: (audience: string, request: D5EventLike) => boolean

  private entries = new Map<string, D5CacheEntry>()
  private states = new Map<string, D5State>()
  private serveLog: number[] = []
  private inflight = new Map<string, Promise<D5IngestResult>>()

  constructor(options: D5RelayOptions = {}) {
    this.quotaBytes = positive(options.quotaBytes, D5_LIMITS.QUOTA_BYTES, 'quotaBytes')
    this.maxEntryBytes = positive(options.maxEntryBytes, D5_LIMITS.MAX_ENTRY_BYTES, 'maxEntryBytes')
    this.serveLimit = positive(options.serveLimit, D5_LIMITS.SERVE_LIMIT, 'serveLimit')
    this.serveWindowMs = positive(options.serveWindowMs, D5_LIMITS.SERVE_WINDOW_MS, 'serveWindowMs')
    this.defaultTtlMs = positive(options.defaultTtlMs, D5_LIMITS.DEFAULT_TTL_MS, 'defaultTtlMs')
    this.clock = options.now ?? (() => Date.now())
    this.audienceMatcher = options.audienceMatcher
  }

  stateOf(postId: string): D5State {
    return this.states.get(postId) ?? 'unseen'
  }

  /** 返回副本，避免调用方修改内部缓存。 */
  get(postId: string): D5CacheEntry | undefined {
    const entry = this.entries.get(postId)
    return entry ? { ...entry, bytes: new Uint8Array(entry.bytes) } : undefined
  }

  has(postId: string): boolean {
    return this.entries.has(postId)
  }

  stats(now = this.clock()): D5Stats {
    this.pruneServeLog(now)
    let bytes = 0
    for (const entry of this.entries.values()) bytes += entry.size
    return {
      entries: this.entries.size,
      bytes,
      quotaBytes: this.quotaBytes,
      serveCountInWindow: this.serveLog.length
    }
  }

  /**
   * 并发去重入口：同一条记录只有第一个调用者拿到 owner=true。
   * 上层据此只发起一轮 SHARD_REQ；后来的调用等待/复用已有取件流程。
   */
  beginFetch(postId: string): D5FetchTicket {
    let state = this.stateOf(postId)
    if (state === 'evicted') {
      this.states.delete(postId)
      state = 'unseen'
    }
    if (state === 'unseen') {
      state = transition(state, 'read')
      this.states.set(postId, state)
      return { postId, owner: true, state }
    }
    if (state === 'failed') {
      state = transition(state, 'retry')
      this.states.set(postId, state)
      return { postId, owner: true, state }
    }
    return { postId, owner: false, state }
  }

  /** 取件失败出口（8s 超时 / 2 次重试耗尽后由上层调用）。 */
  failFetch(postId: string): D5State {
    return this.failFetchState(postId)
  }

  /**
   * 缓存一条已验签/已加密的密文块。sha256 不匹配、超过 160 KiB、无 audience 一律拒绝。
   * 同 postId 的并发调用会复用同一次 Promise，避免重复落库（并发去重）。
   */
  async cache(input: D5CacheInput): Promise<D5IngestResult> {
    const postId = (input.postId || input.cid || '').trim()
    if (!postId) return { cached: false, state: 'unseen', reason: 'missing-id' }
    const existing = this.inflight.get(postId)
    if (existing) return existing
    const task = this.cacheInner(input, postId)
    this.inflight.set(postId, task)
    try {
      return await task
    } finally {
      this.inflight.delete(postId)
    }
  }

  /** 接收 SHARD(1036)/SHARD_RES(1035) 并尝试读即缓存。content 里的 bytes 必须是 base64 密文。 */
  async ingest(ev: D5EventLike, opts: { receivedAt?: number } = {}): Promise<D5IngestResult> {
    if (ev.kind !== DIST_EVENT_KIND.SHARD && ev.kind !== DIST_EVENT_KIND.SHARD_RES) {
      return { cached: false, state: 'unseen', reason: 'unsupported-kind' }
    }
    const content = parseObject(ev.content)
    const postId = asString(content?.postId) || asString(content?.cid) || ev.id || ''
    if (!content) {
      if (postId) return this.rejectCache(postId, 'malformed-content')
      return { cached: false, state: 'unseen', reason: 'malformed-content' }
    }
    if (!postId) return { cached: false, state: 'unseen', reason: 'missing-id' }
    const b64 = asString(content.bytes) || asString(content.payload)
    if (!b64) return this.rejectCache(postId, 'missing-bytes')
    let bytes: Uint8Array
    try {
      bytes = fromB64(b64)
    } catch {
      return this.rejectCache(postId, 'malformed-content')
    }
    const audience = tag(ev.tags, TAGS.audience) || asString(content.audience)
    const sha256 = asString(content.sha256) || tag(ev.tags, TAGS.hash) || ''
    const expRaw = tag(ev.tags, TAGS.expire)
    const expSec = expRaw ? Number(expRaw) : NaN
    const ttlExp = Number.isFinite(expSec) && expSec > 0 ? expSec * 1000 : undefined
    return this.cache({
      postId,
      cid: asString(content.cid) || postId,
      bytes,
      sha256,
      audience,
      ttlExp,
      receivedAt: opts.receivedAt
    })
  }

  /**
   * 处理 SHARD_REQ(1034)：只有 audience 命中、状态可服务、未触发限速时才返回
   * SHARD_RES(1035) + SHARD(1036)。返回的是待签名载荷，不直接发网络。
   */
  serveRequest(ev: D5EventLike, now = this.clock()): D5ServeResult {
    if (ev.kind !== DIST_EVENT_KIND.SHARD_REQ) {
      return { served: false, reason: 'not-a-request', events: [] }
    }
    this.sweepExpired(now)
    const content = parseObject(ev.content)
    const postId = asString(content?.postId) || asString(content?.cid)
    const wantedHash = tag(ev.tags, TAGS.hash) || asString(content?.sha256)
    let entry = postId ? this.entries.get(postId) : undefined
    if (!entry && wantedHash) entry = this.findByHash(wantedHash)
    if (!entry) return { served: false, reason: 'unknown-post', events: [] }

    const requestedAudience = tag(ev.tags, TAGS.audience) || asString(content?.audience)
    if (!requestedAudience || !entry.audience || requestedAudience !== entry.audience) {
      return { served: false, reason: 'audience-mismatch', events: [], postId: entry.postId }
    }
    if (this.audienceMatcher && !this.audienceMatcher(requestedAudience, ev)) {
      return { served: false, reason: 'audience-mismatch', events: [], postId: entry.postId }
    }
    if (entry.state !== 'cached' && entry.state !== 'serving') {
      return { served: false, reason: 'not-servable', events: [], postId: entry.postId }
    }
    if (!this.takeServeSlot(now)) {
      return { served: false, reason: 'rate-limited', events: [], postId: entry.postId }
    }

    entry.state = transition(entry.state, 'serve')
    entry.lastServedAt = now
    this.states.set(entry.postId, entry.state)

    const requester = tag(ev.tags, TAGS.recipient)
    const nonce = tag(ev.tags, TAGS.ncNumber) || asString(content?.nonce)
    const idxRaw = content?.idx
    const idx = typeof idxRaw === 'number' && Number.isInteger(idxRaw) ? idxRaw : undefined

    const tags: string[][] = [
      [TAGS.hash, entry.sha256.slice(0, 16)],
      [TAGS.audience, entry.audience],
      [TAGS.role, 'cache'],
      [TAGS.version, '1']
    ]
    if (requester) tags.push([TAGS.recipient, requester])
    if (nonce) tags.push([TAGS.ncNumber, nonce])

    const meta: Record<string, unknown> = {
      postId: entry.postId,
      cid: entry.cid,
      sha256: entry.sha256,
      size: entry.size,
      audience: entry.audience
    }
    if (nonce) meta.nonce = nonce
    if (idx !== undefined) meta.idx = idx

    return {
      served: true,
      postId: entry.postId,
      events: [
        { kind: DIST_EVENT_KIND.SHARD_RES, tags, content: JSON.stringify(meta) },
        {
          kind: DIST_EVENT_KIND.SHARD,
          tags,
          content: JSON.stringify({ ...meta, bytes: toB64(entry.bytes) })
        }
      ]
    }
  }

  /** 统一事件入口：SHARD_REQ 返回出站事件；SHARD/SHARD_RES 走读即缓存；其余忽略。 */
  async handleEvent(ev: D5EventLike, opts: { now?: number; receivedAt?: number } = {}): Promise<D5OutboundEvent[]> {
    if (ev.kind === DIST_EVENT_KIND.SHARD_REQ) return this.serveRequest(ev, opts.now).events
    if (ev.kind === DIST_EVENT_KIND.SHARD || ev.kind === DIST_EVENT_KIND.SHARD_RES) {
      await this.ingest(ev, { receivedAt: opts.receivedAt ?? opts.now })
      return []
    }
    return []
  }

  /** TTL 扫描：只把 cached/serving 标记为 expired，不删除本地密文（INV-5）。 */
  sweepExpired(now = this.clock()): string[] {
    const expired: string[] = []
    for (const entry of this.entries.values()) {
      if ((entry.state === 'cached' || entry.state === 'serving') && isExpired(entry, now)) {
        entry.state = transition(entry.state, 'expire')
        this.states.set(entry.postId, entry.state)
        expired.push(entry.postId)
      }
    }
    return expired
  }

  /** 清理 expired：先扫描再真正删除密文并进入 evicted。 */
  evictExpired(now = this.clock()): string[] {
    this.sweepExpired(now)
    const ids = Array.from(this.entries.values())
      .filter(entry => entry.state === 'expired')
      .map(entry => entry.postId)
    for (const id of ids) this.evict(id)
    return ids
  }

  /** 用户清理 / 配额淘汰出口。 */
  evict(postId: string): boolean {
    const entry = this.entries.get(postId)
    if (!entry) return false
    const next = canTransition(entry.state, 'evict') ? transition(entry.state, 'evict') : 'evicted'
    this.entries.delete(postId)
    this.states.set(postId, next)
    return true
  }

  private async cacheInner(input: D5CacheInput, postId: string): Promise<D5IngestResult> {
    const audience = (input.audience || '').trim()
    if (!audience) return this.rejectCache(postId, 'audience-required')
    const raw = input.bytes
    if (!(raw instanceof Uint8Array) || raw.byteLength === 0) return this.rejectCache(postId, 'empty-bytes')
    if (raw.byteLength > this.maxEntryBytes || raw.byteLength > this.quotaBytes) {
      return this.rejectCache(postId, 'too-large')
    }
    const expected = (input.sha256 || '').trim().toLowerCase()
    if (expected && !isHashHex(expected)) return this.rejectCache(postId, 'bad-hash')

    const bytes = new Uint8Array(raw)
    const actual = await sha256Hex(bytes)
    if (expected && !hashMatches(expected, actual)) return this.rejectCache(postId, 'bad-hash')

    const now = input.receivedAt ?? this.clock()
    const old = this.entries.get(postId)
    let state = this.stateOf(postId)
    if (state === 'evicted') {
      this.states.delete(postId)
      state = 'unseen'
    }
    if (state === 'unseen') {
      state = transition(state, 'read')
      this.states.set(postId, state)
    } else if (state === 'failed') {
      state = transition(state, 'retry')
      this.states.set(postId, state)
    } else if (state !== 'fetching') {
      state = transition(state, 'refresh')
      this.states.set(postId, state)
    }
    if (state === 'fetching') {
      state = transition(state, 'fetch-ok')
      this.states.set(postId, state)
    }

    const ttlExp = input.ttlExp !== undefined
      ? input.ttlExp
      : now + (input.ttlMs !== undefined ? Math.max(0, input.ttlMs) : this.defaultTtlMs)
    const entry: D5CacheEntry = {
      postId,
      cid: (input.cid || postId).trim() || postId,
      bytes,
      sha256: actual,
      receivedAt: old ? Math.min(old.receivedAt, now) : now,
      lastServedAt: old?.lastServedAt ?? 0,
      size: bytes.byteLength,
      audience,
      ttlExp,
      state: 'cached'
    }
    this.entries.set(postId, entry)
    this.states.set(postId, 'cached')
    this.enforceQuota()
    return { cached: this.entries.has(postId), postId, state: this.stateOf(postId) }
  }

  private rejectCache(postId: string, reason: D5IngestFailure): D5IngestResult {
    return { cached: false, postId, state: this.failFetchState(postId), reason }
  }

  private failFetchState(postId: string): D5State {
    let state = this.stateOf(postId)
    if (state === 'evicted') {
      this.states.delete(postId)
      state = 'unseen'
    }
    if (state === 'unseen') {
      state = transition(state, 'read')
      this.states.set(postId, state)
    }
    if (state === 'fetching') {
      state = transition(state, 'fetch-fail')
      this.states.set(postId, state)
    }
    return state
  }

  private enforceQuota(): string[] {
    let total = 0
    for (const entry of this.entries.values()) total += entry.size
    if (total <= this.quotaBytes) return []
    const ids = selectLruEvictions(Array.from(this.entries.values()), this.quotaBytes)
    for (const id of ids) this.evict(id)
    return ids
  }

  private findByHash(expected: string): D5CacheEntry | undefined {
    for (const entry of this.entries.values()) {
      if (hashMatches(expected, entry.sha256)) return entry
    }
    return undefined
  }

  private pruneServeLog(now: number): void {
    const cutoff = now - this.serveWindowMs
    while (this.serveLog.length && this.serveLog[0] <= cutoff) this.serveLog.shift()
  }

  private takeServeSlot(now: number): boolean {
    this.pruneServeLog(now)
    if (this.serveLog.length >= this.serveLimit) return false
    this.serveLog.push(now)
    return true
  }
}

/** 类型兼容提示：WireEvent 满足 D5EventLike，可直接传给 handleEvent。 */
export type D5CompatibleEvent = WireEvent

/** D5 出站发布器：测试可注入 mock，生产默认走 relay + 本机身份签名。 */
export interface D5Publisher {
  publish(events: readonly D5OutboundEvent[], source?: D5EventLike): Promise<boolean>
}

/** 默认发布器：serveRequest 只产出待签名载荷，这里统一签名并交给 relay.publish。 */
export const relayD5Publisher: D5Publisher = {
  async publish(events: readonly D5OutboundEvent[]): Promise<boolean> {
    if (!events.length) return false
    const id = await getIdentity()
    if (!id) return false
    let sent = false
    for (const out of events) {
      try {
        const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, out.kind, out.tags, out.content)
        if (relay.publish(ev)) sent = true
      } catch { /* 单条失败不影响其它出站事件 */ }
    }
    return sent
  }
}

/**
 * relay 收包 → D5 ingest/serve 的统一接线（SEC-23）：
 * - SHARD_REQ：命中 audience 时返回 SHARD_RES + SHARD，并交由 publisher 签名发布；
 * - SHARD / SHARD_RES：读即缓存，不发任何出站事件。
 * 发布时间由 publisher 注入，便于单测不触网。
 */
export async function handleD5RelayEvent(
  store: D5Relay,
  ev: D5EventLike,
  publisher: D5Publisher = relayD5Publisher
): Promise<D5OutboundEvent[]> {
  const out = await store.handleEvent(ev)
  if (out.length) await publisher.publish(out, ev)
  return out
}
