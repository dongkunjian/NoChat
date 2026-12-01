import { describe, it, expect, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'
import * as db from '../core/db'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity } from '../core/crypto'

// 收件箱：同一人重复请求只留一条，新的覆盖旧的；忽略后清空。
describe('好友请求收件箱', () => {
  beforeEach(async () => { await db.clearAll() })

  const req = (pub: string, greeting: string, ts: number) => ({
    pub,
    card: { pubkey: pub, xpub: 'x', displayName: greeting, realName: '', avatar: '', bio: '', sig: 's', updatedAt: ts },
    greeting, ts
  })

  it('同一人多次请求只保留最新一条', async () => {
    await db.replaceRequest(req('alice', '第一次', 100))
    await db.replaceRequest(req('alice', '第二次', 200))
    const list = await db.listRequests()
    expect(list.length).toBe(1)
    expect(list[0].greeting).toBe('第二次')
  })

  it('addRequest 对同一 pub 幂等', async () => {
    await db.addRequest(req('bob', '你好', 100))
    await db.addRequest(req('bob', '你好', 100))
    expect((await db.listRequests()).length).toBe(1)
  })

  it('忽略后收件箱删掉该请求', async () => {
    await db.replaceRequest(req('carol', '在吗', 100))
    await db.delRequest('carol')
    expect((await db.listRequests()).length).toBe(0)
  })
})
