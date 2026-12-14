// 2026-12-15 回归：线上事件必须是**公网 Nostr 中继能验过**的 NIP-01 形状。
// 这里复刻中继的校验逻辑（不依赖我们自己的 verifyEvent），把「自说自话」堵死：
//   1) 线上 JSON 字段必须是 pubkey（不是 pub）
//   2) 事件 id = sha256(JSON.stringify([0, pubkey, created_at, kind, tags, content]))
//   3) 签名必须是 secp256k1 BIP340 对 32 字节 id 的签名
import { describe, it, expect } from 'vitest'
import { schnorr } from '@noble/curves/secp256k1.js'
import { sha256 as nobleSha256 } from '@noble/hashes/sha2.js'
import { deriveIdentity, fromHex } from '../core/crypto'
import { randomSeed } from '../core/mnemonic'
import { buildSignedEvent } from '../core/events'
import { toWireEvent, fromWireEvent } from '../core/relay'
import { EVENT_KIND } from '../core/types'

const hex = (u: Uint8Array) => [...u].map(b => b.toString(16).padStart(2, '0')).join('')

describe('NIP-01 线格式（中继能验过）', () => {
  it('发布前映射成 pubkey 字段，且不残留内部 pub 字段', async () => {
    const id = await deriveIdentity(randomSeed())
    const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.IDENTITY_HANDOFF, [['claim', 'x'], ['p', id.edPubHex], ['v', '1']], 'cipher')
    const wire = toWireEvent(ev)
    expect(wire.pubkey).toBe(id.edPubHex)
    expect('pub' in wire).toBe(false)
    expect(Object.keys(wire).sort()).toEqual(['content', 'created_at', 'id', 'kind', 'pubkey', 'sig', 'tags'])
    // 回程归一：中继发回的 pubkey 事件要能变回内部形状
    const back = fromWireEvent(JSON.parse(JSON.stringify(wire)))
    expect(back && back.pub).toBe(id.edPubHex)
    expect(back && back.id).toBe(ev.id)
  })

  it('中继视角验签：id 与 BIP340 签名都对得上（用 noble 独立复算）', async () => {
    const id = await deriveIdentity(randomSeed())
    const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.IDENTITY_HANDOFF, [['p', id.edPubHex], ['v', '1']], 'cipher')
    const wire = toWireEvent(ev) as any
    // 1) 复算 id
    const recomputed = hex(nobleSha256(new TextEncoder().encode(
      JSON.stringify([0, wire.pubkey, wire.created_at, wire.kind, wire.tags, wire.content])
    )))
    expect(recomputed).toBe(wire.id)
    // 2) 验签（中继的做法）
    expect(schnorr.verify(fromHex(wire.sig), fromHex(wire.id), fromHex(wire.pubkey))).toBe(true)
    // 3) 篡改内容 → id 不匹配（中继会拒收）
    const tampered = { ...wire, content: 'tampered' }
    const id2 = hex(nobleSha256(new TextEncoder().encode(
      JSON.stringify([0, tampered.pubkey, tampered.created_at, tampered.kind, tampered.tags, tampered.content])
    )))
    expect(id2).not.toBe(wire.id)
  })

  it('fromWireEvent 兼容老格式（pub）且拒绝畸形输入', () => {
    const legacy = { id: 'a'.repeat(64), pub: 'b'.repeat(64), created_at: 1, kind: 1001, tags: [], content: '', sig: 'c'.repeat(128) }
    expect(fromWireEvent(legacy)?.pub).toBe('b'.repeat(64))
    expect(fromWireEvent({} as any)).toBeNull()
    expect(fromWireEvent({ pub: 'x', id: 1 } as any)).toBeNull()
  })
})
