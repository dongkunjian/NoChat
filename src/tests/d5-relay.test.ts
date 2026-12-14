import { describe, it, expect } from 'vitest'
import { DIST_EVENT_KIND } from '../core/distributed-constants'
import { TAGS } from '../core/types'
import { fromB64, sha256Hex, toB64 } from '../core/crypto'
import {
  D5Relay,
  D5_MAX_ENTRY_BYTES,
  handleD5RelayEvent,
  transition,
  hashMatches,
  selectLruEvictions,
  type D5CacheEntry,
  type D5EventLike,
  type D5OutboundEvent,
  type D5Publisher
} from '../core/d5-relay'

const enc = new TextEncoder()
const AUD = 'aud:circle-1'

function cipher(text: string): Uint8Array {
  return enc.encode(text)
}

function shardReq(postId: string, audience: string | undefined, hash: string | undefined, content: Record<string, unknown> = {}): D5EventLike {
  const tags: string[][] = []
  if (audience) tags.push([TAGS.audience, audience])
  if (hash) tags.push([TAGS.hash, hash])
  return {
    kind: DIST_EVENT_KIND.SHARD_REQ,
    tags,
    content: JSON.stringify({ postId, ...content })
  }
}

function entry(postId: string, receivedAt: number, size: number, lastServedAt = 0): D5CacheEntry {
  return {
    postId,
    cid: postId,
    bytes: new Uint8Array(0),
    sha256: '0'.repeat(64),
    receivedAt,
    lastServedAt,
    size,
    audience: AUD,
    ttlExp: 0,
    state: 'cached'
  }
}

describe('D5 读即中转状态机', () => {
  it('合法迁移：unseen → fetching → cached → serving → expired/evicted/failed', () => {
    expect(transition('unseen', 'read')).toBe('fetching')
    expect(transition('fetching', 'fetch-ok')).toBe('cached')
    expect(transition('fetching', 'fetch-fail')).toBe('failed')
    expect(transition('failed', 'retry')).toBe('fetching')
    expect(transition('cached', 'serve')).toBe('serving')
    expect(transition('serving', 'serve')).toBe('serving')
    expect(transition('cached', 'expire')).toBe('expired')
    expect(transition('serving', 'expire')).toBe('expired')
    expect(transition('cached', 'evict')).toBe('evicted')
    expect(transition('serving', 'evict')).toBe('evicted')
    expect(transition('expired', 'evict')).toBe('evicted')
    expect(transition('cached', 'refresh')).toBe('cached')
  })

  it('非法迁移一律拒绝：未取件不能服务、过期不能服务、终态不能重开', () => {
    expect(() => transition('unseen', 'serve')).toThrow(/非法状态迁移/)
    expect(() => transition('cached', 'fetch-ok')).toThrow(/非法状态迁移/)
    expect(() => transition('expired', 'serve')).toThrow(/非法状态迁移/)
    expect(() => transition('failed', 'serve')).toThrow(/非法状态迁移/)
    expect(() => transition('evicted', 'read')).toThrow(/非法状态迁移/)
  })

  it('完整生命周期：缓存密文 → 对外服务 → TTL 过期 → 清理淘汰', async () => {
    let now = 1_000
    const store = new D5Relay({ now: () => now, defaultTtlMs: 100 })
    const bytes = cipher('opaque-ciphertext-only')
    const hash = await sha256Hex(bytes)

    const cached = await store.cache({ postId: 'p1', cid: 'cid-1', bytes, sha256: hash, audience: AUD })
    expect(cached).toMatchObject({ cached: true, postId: 'p1', state: 'cached' })
    expect(store.get('p1')?.sha256).toBe(hash)
    expect(store.get('p1')?.size).toBe(bytes.byteLength)
    expect(store.get('p1')?.receivedAt).toBe(now)
    expect(store.get('p1')?.lastServedAt).toBe(0)

    const served = store.serveRequest(shardReq('p1', AUD, hash), now)
    expect(served.served).toBe(true)
    expect(store.stateOf('p1')).toBe('serving')
    expect(store.get('p1')?.lastServedAt).toBe(now)

    now += 100
    expect(store.sweepExpired(now)).toEqual(['p1'])
    expect(store.stateOf('p1')).toBe('expired')
    expect(store.serveRequest(shardReq('p1', AUD, hash), now)).toMatchObject({
      served: false,
      reason: 'not-servable'
    })

    expect(store.evict('p1')).toBe(true)
    expect(store.stateOf('p1')).toBe('evicted')
    expect(store.has('p1')).toBe(false)
  })

  it('配额 200MiB 可配：超限按 LRU(receivedAt) 淘汰最旧条目', async () => {
    const store = new D5Relay({ quotaBytes: 1_000 })
    const bytes = new Uint8Array(400)

    await store.cache({ postId: 'p1', bytes, audience: AUD, receivedAt: 1_000 })
    await store.cache({ postId: 'p2', bytes, audience: AUD, receivedAt: 2_000 })
    await store.cache({ postId: 'p3', bytes, audience: AUD, receivedAt: 3_000 })

    expect(store.stats().entries).toBe(2)
    expect(store.stats().bytes).toBe(800)
    expect(store.has('p1')).toBe(false)
    expect(store.stateOf('p1')).toBe('evicted')
    expect(store.has('p2')).toBe(true)
    expect(store.has('p3')).toBe(true)
  })

  it('纯 LRU 选择：默认 receivedAt，可切换 lastServedAt', () => {
    const rows = [entry('a', 100, 400, 900), entry('b', 200, 400, 100), entry('c', 300, 400, 800)]
    expect(selectLruEvictions(rows, 1_000)).toEqual(['a'])
    expect(selectLruEvictions(rows, 1_000, 'lastServedAt')).toEqual(['b'])
  })

  it('TTL 到期后停止服务，清理后进入 evicted', async () => {
    let now = 0
    const store = new D5Relay({ now: () => now })
    const bytes = cipher('ttl-cipher')
    const hash = await sha256Hex(bytes)

    await store.cache({ postId: 'ttl', bytes, sha256: hash, audience: AUD, ttlMs: 1_000 })
    expect(store.stateOf('ttl')).toBe('cached')
    now = 999
    expect(store.sweepExpired(now)).toEqual([])
    expect(now < (store.get('ttl')?.ttlExp ?? 0)).toBe(true)

    now = 1_000
    expect(store.sweepExpired(now)).toEqual(['ttl'])
    expect(store.stateOf('ttl')).toBe('expired')
    expect(store.serveRequest(shardReq('ttl', AUD, hash), now).events).toHaveLength(0)

    expect(store.evictExpired(now)).toEqual(['ttl'])
    expect(store.stateOf('ttl')).toBe('evicted')
    expect(store.has('ttl')).toBe(false)
  })

  it('对外服务限速 20 次/分钟/节点，窗口滑过后恢复', async () => {
    let now = 10_000
    const store = new D5Relay({ now: () => now })
    const bytes = cipher('rate-limit-cipher')
    const hash = await sha256Hex(bytes)
    await store.cache({ postId: 'rate', bytes, sha256: hash, audience: AUD })

    for (let i = 0; i < 20; i++) {
      expect(store.serveRequest(shardReq('rate', AUD, hash), now).served).toBe(true)
    }
    expect(store.serveRequest(shardReq('rate', AUD, hash), now)).toMatchObject({
      served: false,
      reason: 'rate-limited'
    })
    expect(store.stats(now).serveCountInWindow).toBe(20)

    now += 60_000
    expect(store.serveRequest(shardReq('rate', AUD, hash), now).served).toBe(true)
  })

  it('非受众不服务：audience 缺失/不一致/额外校验失败都拒绝', async () => {
    const bytes = cipher('audience-gated')
    const hash = await sha256Hex(bytes)
    const store = new D5Relay()
    await store.cache({ postId: 'gated', bytes, sha256: hash, audience: AUD })

    expect(store.serveRequest(shardReq('gated', undefined, hash))).toMatchObject({
      served: false,
      reason: 'audience-mismatch'
    })
    expect(store.serveRequest(shardReq('gated', 'aud:someone-else', hash))).toMatchObject({
      served: false,
      reason: 'audience-mismatch'
    })
    expect(store.get('gated')?.lastServedAt).toBe(0)

    const strict = new D5Relay({ audienceMatcher: () => false })
    await strict.cache({ postId: 'gated', bytes, sha256: hash, audience: AUD })
    expect(strict.serveRequest(shardReq('gated', AUD, hash))).toMatchObject({
      served: false,
      reason: 'audience-mismatch'
    })
  })

  it('坏 hash 不缓存：直接缓存与事件摄取都进入 failed，且 bytes 不落库', async () => {
    const bytes = cipher('poisoned-cipher')
    const good = await sha256Hex(bytes)
    const store = new D5Relay()

    const rejected = await store.cache({
      postId: 'bad',
      bytes,
      audience: AUD,
      sha256: '0'.repeat(64)
    })
    expect(rejected).toMatchObject({ cached: false, reason: 'bad-hash', state: 'failed' })
    expect(store.has('bad')).toBe(false)

    const ev: D5EventLike = {
      kind: DIST_EVENT_KIND.SHARD,
      tags: [[TAGS.audience, AUD], [TAGS.hash, good]],
      content: JSON.stringify({ postId: 'bad-event', bytes: toB64(bytes), sha256: 'f'.repeat(64) })
    }
    const ingested = await store.ingest(ev)
    expect(ingested).toMatchObject({ cached: false, reason: 'bad-hash', state: 'failed' })
    expect(store.has('bad-event')).toBe(false)
  })

  it('SHARD_REQ 仅向 audience 命中者返回 SHARD_RES + SHARD，载荷为原密文', async () => {
    const bytes = cipher('serve-me-as-ciphertext')
    const hash = await sha256Hex(bytes)
    const store = new D5Relay()
    await store.cache({ postId: 'serve', bytes, sha256: hash, audience: AUD })

    const req: D5EventLike = {
      kind: DIST_EVENT_KIND.SHARD_REQ,
      tags: [
        [TAGS.audience, AUD],
        [TAGS.hash, hash],
        [TAGS.ncNumber, 'nonce-1'],
        [TAGS.recipient, 'peer-pub']
      ],
      content: JSON.stringify({ postId: 'serve', idx: 2 })
    }
    const res = store.serveRequest(req)
    expect(res.served).toBe(true)
    expect(res.events.map(e => e.kind)).toEqual([
      DIST_EVENT_KIND.SHARD_RES,
      DIST_EVENT_KIND.SHARD
    ])
    expect(res.events[0].tags).toContainEqual([TAGS.audience, AUD])
    expect(res.events[0].tags).toContainEqual([TAGS.hash, hash.slice(0, 16)])
    expect(res.events[1].tags).toContainEqual([TAGS.recipient, 'peer-pub'])
    expect(res.events[1].tags).toContainEqual([TAGS.ncNumber, 'nonce-1'])

    const meta = JSON.parse(res.events[0].content) as Record<string, unknown>
    const shard = JSON.parse(res.events[1].content) as Record<string, unknown>
    expect(meta).toMatchObject({ postId: 'serve', sha256: hash, idx: 2, audience: AUD })
    expect(fromB64(String(shard.bytes))).toEqual(bytes)
    expect(store.stateOf('serve')).toBe('serving')

    // 统一事件入口同样返回两个待签名事件。
    expect(await store.handleEvent(req)).toHaveLength(2)
  })

  it('relay 接线：SHARD_REQ 应答交给 publisher 发布，SHARD 只入库不再发布', async () => {
    const bytes = cipher('wire-through-relay')
    const hash = await sha256Hex(bytes)
    const store = new D5Relay()
    await store.cache({ postId: 'wire', bytes, sha256: hash, audience: AUD })

    const published: D5OutboundEvent[] = []
    const publisher: D5Publisher = {
      async publish(events) { published.push(...events); return true }
    }

    const req = shardReq('wire', AUD, hash, { idx: 3 })
    const out = await handleD5RelayEvent(store, req, publisher)
    expect(out.map(e => e.kind)).toEqual([DIST_EVENT_KIND.SHARD_RES, DIST_EVENT_KIND.SHARD])
    expect(published.map(e => e.kind)).toEqual([DIST_EVENT_KIND.SHARD_RES, DIST_EVENT_KIND.SHARD])
    expect(published[0].tags).toContainEqual([TAGS.audience, AUD])

    const shardEvent: D5EventLike = {
      kind: DIST_EVENT_KIND.SHARD,
      tags: [[TAGS.audience, AUD], [TAGS.hash, hash]],
      content: JSON.stringify({ postId: 'wire-ingest', bytes: toB64(bytes), sha256: hash })
    }
    const before = published.length
    expect(await handleD5RelayEvent(store, shardEvent, publisher)).toHaveLength(0)
    expect(published).toHaveLength(before)
    expect(store.has('wire-ingest')).toBe(true)
    expect(Array.from(store.get('wire-ingest')!.bytes)).toEqual(Array.from(bytes))
  })

  it('并发去重：同一条记录只有一个取件 owner，并发 cache 只落一份', async () => {
    const store = new D5Relay()
    const first = store.beginFetch('dup')
    const second = store.beginFetch('dup')
    expect(first.owner).toBe(true)
    expect(first.state).toBe('fetching')
    expect(second.owner).toBe(false)
    expect(store.stateOf('dup')).toBe('fetching')

    const bytes = cipher('dedup-cipher')
    const hash = await sha256Hex(bytes)
    const [a, b] = await Promise.all([
      store.cache({ postId: 'dup', bytes, sha256: hash, audience: AUD }),
      store.cache({ postId: 'dup', bytes, sha256: hash, audience: AUD })
    ])
    expect(a.cached).toBe(true)
    expect(b.cached).toBe(true)
    expect(store.stats().entries).toBe(1)
    expect(store.stateOf('dup')).toBe('cached')
    expect(store.beginFetch('dup').owner).toBe(false)
  })

  it('单条 ≤160KiB 与 audience 必填：超限/缺失一律拒绝', async () => {
    const store = new D5Relay()
    const tooBig = new Uint8Array(D5_MAX_ENTRY_BYTES + 1)
    expect(await store.cache({ postId: 'big', bytes: tooBig, audience: AUD })).toMatchObject({
      cached: false,
      reason: 'too-large'
    })
    expect(await store.cache({ postId: 'no-aud', bytes: cipher('x'), audience: '' })).toMatchObject({
      cached: false,
      reason: 'audience-required'
    })
  })

  it('hash 校验同时支持 16 hex 前缀与完整 64 hex', () => {
    const full = '0123456789abcdef'.repeat(4)
    expect(hashMatches(full.slice(0, 16), full)).toBe(true)
    expect(hashMatches(full, full)).toBe(true)
    expect(hashMatches('0'.repeat(64), full)).toBe(false)
    expect(hashMatches('not-hex', full)).toBe(false)
  })
})
