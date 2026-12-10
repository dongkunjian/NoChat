import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import 'fake-indexeddb/auto'
import {
  allStates, nextStates, assertTransition,
  applyBackupPayload, rateLimitAllows, recordRecoveryRequest,
  type BackupPayload, type RecoverState
} from '../core/recovery'
import { DIST_EVENT_KIND, HANDOFF_FALLBACK_MS, RECOVER_BROADCAST_DELAYS_MS, RECOVER_CONVERGE_MS } from '../core/distributed-constants'
import { publishRecoveryRequest, publishRecoveryResponse } from '../core/backup'
import { deriveIdentity } from '../core/crypto'
import { randomSeed } from '../core/mnemonic'
import { buildSignedEvent } from '../core/events'
import * as db from '../core/db'

// 05 规格 §4.3/§4.4：1031/1032、ep/o 标签、12 态状态机、并集合并、限速。
describe('恢复状态机与 1031/1032 协议', () => {
  beforeEach(async () => { await db.clearAll() })
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

  it('终裁 kind：1031 RECOVER_REQ / 1032 RECOVER_RES / 1033 KEEPALIVE', () => {
    expect(DIST_EVENT_KIND.RECOVER_REQ).toBe(1031)
    expect(DIST_EVENT_KIND.RECOVER_RES).toBe(1032)
    expect(DIST_EVENT_KIND.KEEPALIVE).toBe(1033)
  })

  it('1031 事件标签带 o（归属身份）与 ep（身份代数，非 e）', async () => {
    const id = await deriveIdentity(randomSeed())
    const ev = await publishRecoveryRequest(id.edPubHex, id.edSeedHex, 2)
    expect(ev.kind).toBe(1031)
    expect(ev.tags).toContainEqual(['o', id.edPubHex])
    expect(ev.tags).toContainEqual(['ep', '2'])
    expect(ev.tags.some(t => t[0] === 'e')).toBe(false)
  })

  it('状态机：所有状态×合法后继通过；非法跳转一律抛错', () => {
    const states = allStates()
    expect(states.length).toBeGreaterThanOrEqual(12)
    for (const s of states) for (const to of nextStates(s)) expect(() => assertTransition(s, to)).not.toThrow()
    const legal = new Set(states.flatMap(s => nextStates(s)))
    const illegal: Array<[RecoverState, RecoverState]> = []
    for (const s of states) for (const to of states) if (!legal.has(to) && to !== s) illegal.push([s, to])
    expect(illegal.length).toBeGreaterThan(0)
    for (const [from, to] of illegal) expect(() => assertTransition(from, to)).toThrow()
  })

  it('扫码失败 30 秒自动降级到输入 12 词（不需要用户判断走哪条）', () => {
    expect(HANDOFF_FALLBACK_MS).toBe(30000)
    expect(RECOVER_BROADCAST_DELAYS_MS).toEqual([0, 20000, 90000])
    expect(RECOVER_CONVERGE_MS).toBe(300000)
  })

  it('限速：10 分钟内第 4 次请求被本地拦截', () => {
    const now = 1000000
    const pub = 'rate-limit-pub'
    for (let i = 0; i < 3; i++) {
      expect(rateLimitAllows(pub, now)).toBe(true)
      recordRecoveryRequest(pub, now)
    }
    expect(rateLimitAllows(pub, now)).toBe(false)
    expect(rateLimitAllows(pub, now + 10 * 60 * 1000 + 1)).toBe(true)
  })

  it('备份并集合并：3 个持有者各给不同联系人 → 全集，且重复投递不重复写', async () => {
    const payload = (n: number): BackupPayload => ({
      v: 1, contacts: Array.from({ length: n }, (_, i) => ({
        pubkey: `friend-${i}`, remark: `好友${i}`, addedAt: 1000 + i
      })), groups: [], ts: 2000
    })
    expect(await applyBackupPayload(payload(3))).toEqual({ contacts: 3, groups: 0, messages: 0 })
    expect(await applyBackupPayload(payload(5))).toEqual({ contacts: 2, groups: 0, messages: 0 })
    expect(await applyBackupPayload(payload(5))).toEqual({ contacts: 0, groups: 0, messages: 0 })
    expect((await db.listContacts()).map(c => c.pubkey).sort()).toEqual([
      'friend-0', 'friend-1', 'friend-2', 'friend-3', 'friend-4'
    ])
  })

  it('恢复/同步只增不改不删：合并后本地既有联系人仍在', async () => {
    await db.putContact({ pubkey: 'local-keep', remark: '本地联系人', addedAt: 1 })
    await db.putMessage({
      id: 'msg-keep', convId: 'friend-0', kind: 'dm', from: 'friend-0', type: 'text',
      plaintext: '聊天记录不能删', ciphertext: 'c', ts: 1, status: 'sent'
    })
    await applyBackupPayload({
      v: 1,
      contacts: [{ pubkey: 'friend-0', remark: '新联系人', addedAt: 10 }],
      groups: [], ts: 20
    })
    expect((await db.getContact('local-keep'))?.remark).toBe('本地联系人')
    expect((await db.getContact('friend-0'))?.remark).toBe('新联系人')
    expect((await db.getMessage('msg-keep'))?.plaintext).toBe('聊天记录不能删')
  })

  it('1032 RECOVER_RES 只带 p=请求者、o=归属、ep=代数，不广播', async () => {
    const holder = await deriveIdentity(randomSeed())
    const requestor = await deriveIdentity(randomSeed())
    const req = await buildSignedEvent(holder.edSeedHex, holder.edPubHex, 1031,
      [['o', requestor.edPubHex], ['ep', '3'], ['n', 'nonce-1']], '{}')
    const res = await publishRecoveryResponse(req,
      { v: 1, contacts: [], groups: [], ts: 1 }, requestor.xPubHex, holder.edSeedHex, holder.edPubHex)
    expect(res!.kind).toBe(1032)
    expect(res!.tags).toContainEqual(['p', requestor.edPubHex])
    expect(res!.tags).toContainEqual(['o', requestor.edPubHex])
    expect(res!.tags).toContainEqual(['ep', '3'])
  })
})
