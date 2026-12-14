import { describe, it, expect, beforeEach } from 'vitest'
import { schnorr } from '@noble/curves/secp256k1.js'
import { x25519PublicKey } from '../core/curve-es5'
import { decryptFrom, encryptFor, fromB64, sha256Hex, toB64, toHex } from '../core/crypto'
import { buildSignedEvent, parseShardTag } from '../core/events'
import { EVENT_KIND, TAGS, firstTag, type Contact, type IdentityKeys, type Profile, type WireEvent } from '../core/types'
import * as db from '../core/db'
import {
  acceptGuardianShard, cleanupGuardianData, distributeGuardianBackup,
  getGuardianManifest, listGuardianManifests, listHeldGuardianShards,
  recoverGuardianBackup, verifyGuardianManifest, buildGuardianShardResponse,
  buildGuardianShardRequest, handleGuardianRelayEvent,
  type GuardianManifest, type GuardianShardRequest, type GuardianTransport,
  type HeldGuardianShard
} from '../core/guardian'

// 不触网：mock 传输层完整模拟「分发落片 → 收到请求 → 回传分片」。
class MockGuardianTransport implements GuardianTransport {
  readonly sent: WireEvent[] = []
  readonly offline = new Set<string>()
  readonly corrupt = new Set<number>()
  readonly held = new Map<string, Map<number, HeldGuardianShard>>()

  constructor(private readonly ids: Map<string, IdentityKeys>) {}

  async publish(ev: WireEvent): Promise<boolean> {
    if (ev.kind !== EVENT_KIND.SHARD) return true
    this.sent.push(ev)
    const to = firstTag(ev.tags, TAGS.recipient)
    const gid = to ? this.ids.get(to) : undefined
    if (!to || !gid || this.offline.has(to)) return false
    try {
      const p = JSON.parse(await decryptFrom(gid.xSeedHex, ev.content)) as {
        manifest: GuardianManifest; index: number; shard: string
      }
      const meta = p.manifest.shards[p.index]
      if (!this.held.has(to)) this.held.set(to, new Map())
      this.held.get(to)!.set(p.index, {
        v: 1, owner: p.manifest.owner, blobId: p.manifest.blobId, index: p.index,
        n: p.manifest.n, k: p.manifest.k, hash: meta.hash, size: meta.size,
        expiresAt: p.manifest.expiresAt, shard: p.shard, receivedAt: Date.now()
      })
      return true
    } catch {
      return false
    }
  }

  async requestShard(req: GuardianShardRequest): Promise<WireEvent | null> {
    if (this.offline.has(req.to)) return null
    const gid = this.ids.get(req.to)
    const held = this.held.get(req.to)?.get(req.index)
    if (!gid || !held) return null
    let copy = held
    if (this.corrupt.has(req.index)) {
      const bytes = fromB64(held.shard)
      bytes[0] ^= 0xff
      copy = { ...held, shard: toB64(bytes), hash: await sha256Hex(bytes) }
    }
    return buildGuardianShardResponse(req.event, copy, gid)
  }
}


function makeId(n: number): IdentityKeys {
  const ed = new Uint8Array(32).fill(n)
  const x = new Uint8Array(32).fill(n + 50)
  return {
    seedHex: toHex(new Uint8Array(12).fill(n)),
    edSeedHex: toHex(ed),
    xSeedHex: toHex(x),
    edPubHex: toHex(schnorr.getPublicKey(ed)), // 2026-12-15：身份公钥改为 x-only secp256k1
    xPubHex: toHex(x25519PublicKey(x))
  }
}

function profileOf(id: IdentityKeys): Profile {
  return {
    pubkey: id.edPubHex, xpub: id.xPubHex, displayName: 'guardian',
    realName: '', avatar: '', bio: '', sig: '', updatedAt: 1
  }
}

function contactOf(id: IdentityKeys, i: number): Contact {
  return { pubkey: id.edPubHex, remark: '', profile: profileOf(id), addedAt: 100 + i }
}

const owner = makeId(1)
const friends = Array.from({ length: 8 }, (_, i) => makeId(10 + i))

async function resetDb(): Promise<void> {
  await db.clearAll()
  await db.saveIdentity({ ...owner, recoveryConfirmed: true, createdAt: 1 })
}

async function addFriends(): Promise<void> {
  for (let i = 0; i < friends.length; i++) await db.putContact(contactOf(friends[i], i))
}

function idsMap(): Map<string, IdentityKeys> {
  const m = new Map<string, IdentityKeys>()
  for (const f of friends) m.set(f.edPubHex, f)
  return m
}

function sampleData(): Uint8Array {
  const data = new Uint8Array(4096)
  for (let i = 0; i < data.length; i++) data[i] = i % 251
  data.set(new TextEncoder().encode('TOP-SECRET-PLAINTEXT'), 0)
  return data
}

describe('好友互备 guardian 端到端', () => {
  beforeEach(resetDb)

  it('RS(5,8) 切片、清单签名、加密分发、收 5 片重建', async () => {
    await addFriends()
    const transport = new MockGuardianTransport(idsMap())
    const data = sampleData()
    const dist = await distributeGuardianBackup(data, { transport })

    expect(dist.delivered).toHaveLength(8)
    expect(dist.failed).toHaveLength(0)
    expect(transport.sent).toHaveLength(8)
    expect(dist.manifest.k).toBe(5)
    expect(dist.manifest.n).toBe(8)
    expect(dist.manifest.size).toBe(data.byteLength)
    expect(dist.manifest.shards).toHaveLength(8)
    expect(dist.manifest.shards.every(s => /^[0-9a-f]{64}$/.test(s.hash))).toBe(true)
    expect(dist.manifest.guardians).toHaveLength(8)
    expect(await verifyGuardianManifest(dist.manifest)).toBe(true)
    expect(await verifyGuardianManifest({ ...dist.manifest, size: data.byteLength + 1 })).toBe(false)

    // 中继事件里不能出现明文
    for (const ev of transport.sent) {
      expect(ev.kind).toBe(EVENT_KIND.SHARD)
      expect(ev.content).not.toContain('TOP-SECRET-PLAINTEXT')
    }

    const rec = await recoverGuardianBackup(dist.blobId, { transport })
    expect(rec.usedIndices).toHaveLength(5)
    expect(rec.data.byteLength).toBe(data.byteLength)
    expect(await sha256Hex(rec.data)).toBe(dist.manifest.dataHash)
    expect(Array.from(rec.data)).toEqual(Array.from(data))
  })

  it('少于 k=5 片必须失败（4 个好友在线也不返回半成品）', async () => {
    await addFriends()
    const transport = new MockGuardianTransport(idsMap())
    const dist = await distributeGuardianBackup(sampleData(), { transport })
    for (const f of friends.slice(0, 4)) transport.offline.add(f.edPubHex)

    await expect(recoverGuardianBackup(dist.manifest, { transport, retries: 0, timeoutMs: 5 }))
      .rejects.toMatchObject({ code: 'insufficient-shards' })
  })

  it('坏片被拒绝：单片 SHA-256 不匹配时不入库，恢复时自动跳过', async () => {
    await addFriends()
    const transport = new MockGuardianTransport(idsMap())
    const dist = await distributeGuardianBackup(sampleData(), { transport })
    const g0 = friends[0]
    const ev = transport.sent.find(e => firstTag(e.tags, TAGS.recipient) === g0.edPubHex)!
    const payload = JSON.parse(await decryptFrom(g0.xSeedHex, ev.content)) as {
      v: 1; manifest: GuardianManifest; index: number; shard: string
    }
    const bytes = fromB64(payload.shard)
    bytes[0] ^= 0x01
    payload.shard = toB64(bytes)
    const bad = await buildSignedEvent(owner.edSeedHex, owner.edPubHex, EVENT_KIND.SHARD, ev.tags,
      await encryptFor(g0.xPubHex, JSON.stringify(payload)))
    const rejected = await acceptGuardianShard(bad, g0)
    expect(rejected.ok).toBe(false)
    expect(rejected.reason).toBe('bad-shard-hash')
    expect(await listHeldGuardianShards()).toHaveLength(0)

    transport.corrupt.add(0)
    const rec = await recoverGuardianBackup(dist.blobId, { transport })
    expect(rec.usedIndices).not.toContain(0)
    expect(await sha256Hex(rec.data)).toBe(dist.manifest.dataHash)
  })

  it('重复片幂等：同一片重复入库只保留一份', async () => {
    await addFriends()
    const transport = new MockGuardianTransport(idsMap())
    const dist = await distributeGuardianBackup(sampleData(), { transport })
    const g0 = friends[0]
    const ev = transport.sent.find(e => firstTag(e.tags, TAGS.recipient) === g0.edPubHex)!
    const idx = parseShardTag(firstTag(ev.tags, TAGS.shard))!.index
    const first = await acceptGuardianShard(ev, g0)
    const second = await acceptGuardianShard(ev, g0)
    expect(first).toMatchObject({ ok: true, index: idx })
    expect(second).toMatchObject({ ok: true, duplicate: true, index: idx })
    const held = await listHeldGuardianShards()
    expect(held).toHaveLength(1)
    expect(held[0].blobId).toBe(dist.blobId)
    expect(await sha256Hex(fromB64(held[0].shard))).toBe(held[0].hash)
  })

  it('relay 接线：SHARD 分片入库、SHARD_REQ 应答并发布，不误进聊天管道', async () => {
    await addFriends()
    const transport = new MockGuardianTransport(idsMap())
    const dist = await distributeGuardianBackup(sampleData(), { transport })
    const g0 = friends[0]
    const assignment = dist.manifest.guardians.find(g => g.pubkey === g0.edPubHex)!
    const shardEvent = transport.sent.find(e => firstTag(e.tags, TAGS.recipient) === g0.edPubHex)!

    // 收包入口：guardian 分片验签/验清单/验哈希后落 held kv，返回 true 表示已消费。
    expect(await handleGuardianRelayEvent(shardEvent, { identity: g0 })).toBe(true)
    const held = await listHeldGuardianShards()
    expect(held).toHaveLength(1)
    expect(held[0]).toMatchObject({ owner: owner.edPubHex, blobId: dist.blobId, index: assignment.index })

    // 取片请求：应答必须经注入的 transport 发布一条 SHARD，且内容可被 owner 解出原片。
    const req = await buildGuardianShardRequest(dist.manifest, assignment, owner, 'nonce-wire')
    const published: WireEvent[] = []
    const pubTransport: GuardianTransport = {
      publish: async (ev) => { published.push(ev); return true },
      requestShard: async () => null
    }
    expect(await handleGuardianRelayEvent(req, { identity: g0, transport: pubTransport })).toBe(true)
    expect(published).toHaveLength(1)
    expect(published[0].kind).toBe(EVENT_KIND.SHARD)
    const payload = JSON.parse(await decryptFrom(owner.xSeedHex, published[0].content)) as { shard: string; index: number }
    expect(payload.index).toBe(assignment.index)
    expect(payload.shard).toBe(held[0].shard)
  })

  it('TTL 清理只清 guardian kv，不动聊天记录', async () => {
    await db.putMessage({
      id: 'm-keep', convId: 'self', kind: 'dm', from: owner.edPubHex,
      type: 'text', plaintext: '必须保留', ciphertext: 'x', ts: 1, status: 'sent'
    })
    await addFriends()
    const transport = new MockGuardianTransport(idsMap())
    const dist = await distributeGuardianBackup(sampleData(), {
      transport, ttlMs: 1000, now: Date.now() - 10_000
    })
    expect(await listGuardianManifests()).toHaveLength(1)
    expect(await getGuardianManifest(dist.blobId)).toBeTruthy()

    const cleaned = await cleanupGuardianData(Date.now())
    expect(cleaned.manifests).toBe(1)
    expect(await listGuardianManifests()).toHaveLength(0)
    expect(await getGuardianManifest(dist.blobId)).toBeUndefined()
    expect(await db.getMessage('m-keep')).toMatchObject({ plaintext: '必须保留' })
  })

  it('无身份 / 无好友安全失败，不抛明文、不建清单', async () => {
    await db.clearAll()
    await expect(distributeGuardianBackup(sampleData(), { transport: new MockGuardianTransport(idsMap()) }))
      .rejects.toMatchObject({ code: 'no-identity' })
    expect(await listGuardianManifests()).toHaveLength(0)

    await resetDb()
    await expect(distributeGuardianBackup(sampleData(), { transport: new MockGuardianTransport(idsMap()) }))
      .rejects.toMatchObject({ code: 'no-friends' })
    expect(await listGuardianManifests()).toHaveLength(0)
  })
})


