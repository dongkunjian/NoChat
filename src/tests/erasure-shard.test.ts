import { describe, it, expect } from 'vitest'
import { encodeShards, decodeShards, shardHeader, ERASURE_K, ERASURE_N, SHARD_MAX_BYTES, POST_PLAINTEXT_MAX_BYTES } from '../core/erasure'
import { DIST_EVENT_KIND } from '../core/distributed-constants'
import { sha256Hex } from '../core/crypto'

// 05 规格 §5.1/§5.2 + 附录 B：RS(5,8)、分片 ≤32 KiB、单帖 ≤160 KiB、kind 1036。
function combos<T>(arr: T[], k: number, start = 0, cur: T[] = []): T[][] {
  if (cur.length === k) return [cur]
  const out: T[][] = []
  for (let i = start; i < arr.length; i++) out.push(...combos(arr, k, i + 1, [...cur, arr[i]]))
  return out
}

describe('RS(5,8) 纠删码与分片尺寸', () => {
  it('钉死数值：k=5/n=8、分片 32 KiB、单帖 160 KiB、SHARD kind=1036', () => {
    expect(ERASURE_K).toBe(5)
    expect(ERASURE_N).toBe(8)
    expect(SHARD_MAX_BYTES).toBe(32768)
    expect(POST_PLAINTEXT_MAX_BYTES).toBe(163840)
    expect(DIST_EVENT_KIND.SHARD).toBe(1036)
  })

  it('160 KiB 满幅明文：8 片每片 ≤32 KiB，任意 5 片可还原且内容指纹一致', async () => {
    const data = new Uint8Array(POST_PLAINTEXT_MAX_BYTES)
    for (let i = 0; i < data.length; i++) data[i] = i % 251
    const shards = encodeShards(data)
    expect(shards).toHaveLength(8)
    expect(shards.every(s => s.byteLength <= SHARD_MAX_BYTES)).toBe(true)
    expect(Math.max(...shards.map(s => s.byteLength))).toBe(SHARD_MAX_BYTES)
    const hash = await sha256Hex(data)
    const all = combos([0, 1, 2, 3, 4, 5, 6, 7], 5)
    expect(all).toHaveLength(56)
    for (const idxs of all) {
      const picked: Array<Uint8Array | undefined> = new Array(8).fill(undefined)
      idxs.forEach((shardIdx, slot) => { picked[shardIdx] = shards[shardIdx] })
      const restored = decodeShards(picked, 5, 8, data.byteLength)
      expect(restored.byteLength).toBe(data.byteLength)
      expect(await sha256Hex(restored)).toBe(hash)
    }
  })

  it('少于 k=5 片必须失败（4 片不可还原）', () => {
    const data = new TextEncoder().encode('NoChat 分布式恢复分片测试')
    const shards = encodeShards(data)
    const four: Array<Uint8Array | undefined> = [shards[0], shards[1], shards[2], shards[3], undefined, undefined, undefined, undefined]
    expect(() => decodeShards(four, 5, 8)).toThrow()
  })

  it('单帖超过 160 KiB 直接拒绝，不硬塞进 8 片', () => {
    expect(() => encodeShards(new Uint8Array(POST_PLAINTEXT_MAX_BYTES + 1))).toThrow(/160 KiB/)
  })

  it('篡改一片的 1 bit → 还原后内容指纹不匹配（投毒可检出）', async () => {
    const data = new TextEncoder().encode('content-hash-must-match')
    const shards = encodeShards(data)
    const poisoned = shards.slice() as Array<Uint8Array | undefined>
    const bad = new Uint8Array(poisoned[0]!)
    bad[0] ^= 0x01
    poisoned[0] = bad
    const out = new Array<Uint8Array | undefined>(8).fill(undefined)
    ;[0, 1, 2, 3, 4].forEach((idx, j) => { out[idx] = poisoned[j] })
    const restored = decodeShards(out, 5, 8, data.byteLength)
    expect(await sha256Hex(restored)).not.toBe(await sha256Hex(data))
  })

  it('分片头部 12B：版本/序号/阈值，序号越界抛错', () => {
    const h = shardHeader('post-1', 2, 5, 8, 'abcdef')
    expect(h.byteLength).toBe(12)
    const dv = new DataView(h.buffer)
    expect(dv.getUint32(0, false)).toBe(1)
    expect(dv.getUint32(4, false)).toBe(2)
    expect(dv.getUint32(8, false)).toBe(5)
    expect(() => shardHeader('post-1', 8, 5, 8, 'abcdef')).toThrow()
  })
})
