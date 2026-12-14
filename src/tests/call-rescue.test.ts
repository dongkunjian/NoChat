import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearAll, getKV } from '../core/db'
import { relay } from '../core/relay'
import {
  saveMissedCall, listMissedCalls, clearMissedCall, prewarmIce,
  CALL_TIMEOUT_MS, MISSED_CALLS_KEY, type MissedCall
} from '../core/call'

describe('通话接通 · 层 0（UX 救济）', () => {
  beforeEach(async () => { await clearAll(); vi.restoreAllMocks() })
  afterEach(() => vi.restoreAllMocks())

  it('未接来电：保存/去重/过期清理', async () => {
    const c1: MissedCall = { sid: 's1', peerPub: 'a'.repeat(64), peerName: '张三', video: false, ts: Date.now(), direction: 'in' }
    await saveMissedCall(c1)
    await saveMissedCall({ ...c1 }) // 同 sid 再存 → 去重
    expect(await listMissedCalls()).toHaveLength(1)

    const c2: MissedCall = { sid: 's2', peerPub: 'b'.repeat(64), peerName: '李四', video: true, ts: Date.now() - 1000, direction: 'out' }
    await saveMissedCall(c2)
    const list = await listMissedCalls()
    expect(list).toHaveLength(2)
    expect(list[0].sid).toBe('s1') // 新的在前

    await clearMissedCall('s1')
    expect((await listMissedCalls()).map(x => x.sid)).toEqual(['s2'])
  })

  it('未接来电超过 7 天自动清除', async () => {
    const old: MissedCall = { sid: 'old', peerPub: 'c'.repeat(64), peerName: '旧', video: false, ts: Date.now() - 8 * 24 * 3600 * 1000, direction: 'in' }
    await saveMissedCall(old)
    expect(await listMissedCalls()).toHaveLength(0)
  })

  it('未接来电最多保留 50 条', async () => {
    for (let i = 0; i < 55; i++) {
      await saveMissedCall({ sid: `s${i}`, peerPub: 'd'.repeat(64), peerName: `n${i}`, video: false, ts: Date.now() + i, direction: 'in' })
    }
    const list = await listMissedCalls()
    expect(list.length).toBeLessThanOrEqual(50)
    // 最新的在前
    expect(list[0].sid).toBe('s54')
  })

  it('ICE 预热：无 RTCPeerConnection 环境不抛错', () => {
    expect(() => prewarmIce()).not.toThrow()
  })

  it('主叫超时常量为 30 秒', () => {
    expect(CALL_TIMEOUT_MS).toBe(30000)
  })

  it('未接来电存 kv，不动 schema', async () => {
    const c: MissedCall = { sid: 's-kv', peerPub: 'e'.repeat(64), peerName: '张三', video: true, ts: Date.now(), direction: 'in' }
    await saveMissedCall(c)
    const raw = await getKV<MissedCall[]>(MISSED_CALLS_KEY)
    expect(Array.isArray(raw)).toBe(true)
    expect(raw![0].sid).toBe('s-kv')
  })

  it('relay mock 不影响未接来电存取（纯本地）', async () => {
    vi.spyOn(relay, 'publish').mockReturnValue(false)
    const c: MissedCall = { sid: 's-local', peerPub: 'f'.repeat(64), peerName: '王五', video: false, ts: Date.now(), direction: 'out' }
    await saveMissedCall(c)
    expect((await listMissedCalls())[0].sid).toBe('s-local')
  })
})
