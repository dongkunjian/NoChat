import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import 'fake-indexeddb/auto'
import * as db from '../core/db'

// 数据迁移：老版本（v1/v2 建表、缺字段/缺索引）的库，在启动迁移后补齐到 v3，且可重复执行（幂等）。
//
// 关键点：core/db 打开时会跑 upgrade。要测「老库升级」，必须先造一个**真正的 v2 库**（带 v1 建表
// 回调），再让 core/db 以 v3 打开，触发 2→3 的 upgrade（建 by-clientid 索引）。否则直接对空库
// openDB('nochat', 2) 不会建任何 store。

/** 关掉 core/db 单例连接并物理删除 nochat 库（每个用例都要从干净的空库开始） */
async function closeAndWipe() {
  try { await db.closeForTest() } catch { /* 尚未打开 */ }
  const FDB = (globalThis as any).indexedDB
  await new Promise<void>((res) => {
    const q = FDB.deleteDatabase('nochat')
    const timer = setTimeout(() => res(), 3000) // 极端情况下 onsuccess 不回调，兜底
    q.onsuccess = () => { clearTimeout(timer); res() }
    q.onerror = () => { clearTimeout(timer); res() }
    q.onblocked = () => { clearTimeout(timer); res() }
  })
}

/** 造一个老版本（版本号 2、v1 建表、无 by-clientid 索引）的库 */
async function makeOldDB() {
  const { openDB } = await import('idb')
  return openDB('nochat', 2, {
    upgrade(d: any) {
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
}

describe('数据迁移 v1→v3', () => {
  beforeEach(async () => { await closeAndWipe() }, 15000)
  afterEach(async () => { await closeAndWipe() }, 15000)

  it('补齐群记录的 name / announcement', async () => {
    const d = await makeOldDB()
    await d.put('groups', { id: 'g1', key: 'k', keyVersion: 1, members: [], createdAt: 1 })
    d.close()

    const r = await db.runMigrations()
    expect(r.groups).toBe(1)
    const g = await db.getGroup('g1')
    expect(g?.name).toBe('群聊')
    expect(g?.announcement).toBe('')
  })

  it('补齐消息的 clientId / seq，seq 按会话递增', async () => {
    const d = await makeOldDB()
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
    const d = await makeOldDB()
    await d.put('groups', { id: 'g1', key: 'k', keyVersion: 1, members: [], createdAt: 1 })
    d.close()
    await db.runMigrations() // 第一次补齐
    const r2 = await db.runMigrations() // 第二次
    expect(r2.groups).toBe(0) // 没有需要改的了
  })

  it('v3 升级后 by-clientid 索引可用，老数据补上 clientId 后能被索引查到', async () => {
    const d = await makeOldDB()
    await d.put('messages', { id: 'old-1', convId: 'a', kind: 'dm', from: 'x', type: 'text', plaintext: 'old', ciphertext: 'c', ts: 1, status: 'sent' })
    d.close()

    await db.runMigrations() // 补 clientId（用旧 id 兜底）
    const hit = await db.listMessagesByClientId('old-1')
    expect(hit).toHaveLength(1)
    expect(hit[0].plaintext).toBe('old')
  })

  it('同步水位：老数据按本地时间戳初始化，且不被重复覆盖', async () => {
    const d = await makeOldDB()
    await d.put('contacts', { pubkey: 'pk-old', remark: '老王', addedAt: 111 })
    await d.put('groups', { id: 'g-old', key: 'k', keyVersion: 1, members: [], createdAt: 222 })
    d.close()

    await db.runMigrations()
    expect(await db.getSyncRev('contact:pk-old')).toBe(111)
    expect(await db.getSyncRev('group:g-old')).toBe(222)

    // 已有水位不被改写（幂等）
    await db.setSyncRev('contact:pk-old', 999)
    await db.runMigrations()
    expect(await db.getSyncRev('contact:pk-old')).toBe(999)
  })

  it('旧控制密钥在升级时被清掉（主副设备模型废除）', async () => {
    const d = await makeOldDB()
    await d.put('kv', 'secret-control', 'device-control')
    await d.put('kv', 'trusted-pub', 'trusted-control-pub')
    await d.put('kv', 'n1', 'login-nonce')
    await d.put('kv', true, 'device-revoked')
    d.close()

    await db.purgeLegacyControlKeys()
    const raw = await (await import('idb')).openDB('nochat', 3)
    expect(await raw.get('kv', 'device-control')).toBeUndefined()
    expect(await raw.get('kv', 'trusted-control-pub')).toBeUndefined()
    expect(await raw.get('kv', 'login-nonce')).toBeUndefined()
    // 撤销标记迁移成新的软下线标记
    expect(await raw.get('kv', 'device-removed')).toBe(true)
    raw.close()
  })
})
