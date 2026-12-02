import { describe, it, expect, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'
import * as db from '../core/db'

// 数据迁移：老版本缺字段的数据，在启动迁移后补齐，且可重复执行（幂等）。
describe('数据迁移 v1→v2', () => {
  beforeEach(async () => { await db.clearAll() })

  it('补齐群记录的 name / announcement', async () => {
    const { openDB } = await import('idb')
    const d = await openDB('nochat', 2)
    await d.put('groups', { id: 'g1', key: 'k', keyVersion: 1, members: [], createdAt: 1 })
    d.close()

    const r = await db.runMigrations()
    expect(r.groups).toBe(1)
    const g = await db.getGroup('g1')
    expect(g?.name).toBe('群聊')
    expect(g?.announcement).toBe('')
  })

  it('补齐消息的 clientId / seq，seq 按会话递增', async () => {
    const { openDB } = await import('idb')
    const d = await openDB('nochat', 2)
    await d.put('messages', { id: 'm1', convId: 'a', kind: 'dm', from: 'x', type: 'text', plaintext: 'hi', ciphertext: 'c', ts: 1, status: 'sent' })
    await d.put('messages', { id: 'm2', convId: 'a', kind: 'dm', from: 'x', type: 'text', plaintext: 'yo', ciphertext: 'c', ts: 2, status: 'sent' })
    await d.put('messages', { id: 'm3', convId: 'b', kind: 'dm', from: 'x', type: 'text', plaintext: 'ok', ciphertext: 'c', ts: 3, status: 'sent' })
    d.close()

    const r = await db.runMigrations()
    expect(r.messages).toBe(3)
    const ma = await db.listMessages('a')
    const mb = await db.listMessages('b')
    expect(ma.every(m => !!m.clientId)).toBe(true)
    expect(ma.map(m => m.seq).sort()).toEqual([1, 2]) // 会话 a 内递增
    expect(mb[0].seq).toBe(1) // 会话 b 独立从 1 开始
  })

  it('幂等：再跑一次不重复改写', async () => {
    const { openDB } = await import('idb')
    const d = await openDB('nochat', 2)
    await d.put('groups', { id: 'g1', key: 'k', keyVersion: 1, members: [], createdAt: 1 })
    d.close()
    await db.runMigrations() // 第一次补齐
    const r2 = await db.runMigrations() // 第二次
    expect(r2.groups).toBe(0) // 没有需要改的了
  })
})
