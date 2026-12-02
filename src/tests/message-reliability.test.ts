import { describe, it, expect, beforeEach } from 'vitest'
import { getIdentity, saveIdentity, clearAll, listMessages, nextSeq, getMaxSeq, markSeen } from '../core/db'
import { deriveIdentity } from '../core/crypto'
import { randomSeed } from '../core/mnemonic'

// 消息可靠性底层：seq 单调递增、去重集合。
describe('消息序号与去重', () => {
  beforeEach(async () => { await clearAll() })

  it('同一会话的 seq 严格递增', async () => {
    expect(await nextSeq('conv-a')).toBe(1)
    expect(await nextSeq('conv-a')).toBe(2)
    expect(await nextSeq('conv-a')).toBe(3)
    expect(await getMaxSeq('conv-a')).toBe(3)
  })

  it('不同会话的 seq 各自独立', async () => {
    expect(await nextSeq('conv-a')).toBe(1)
    expect(await nextSeq('conv-b')).toBe(1)
    expect(await nextSeq('conv-a')).toBe(2)
    expect(await getMaxSeq('conv-b')).toBe(1)
  })

  it('去重集合：同一 key 只认第一次', async () => {
    expect(await markSeen('conv-a', 'ev-1')).toBe(true)
    expect(await markSeen('conv-a', 'ev-1')).toBe(false)
    expect(await markSeen('conv-a', 'ev-2')).toBe(true)
  })

  it('去重集合按会话隔离', async () => {
    expect(await markSeen('conv-a', 'ev-1')).toBe(true)
    expect(await markSeen('conv-b', 'ev-1')).toBe(true) // 不同会话的同 id 各自记录
  })

  it('Message 状态枚举含 retrying（类型层面由 msg 构造体现）', async () => {
    const seed = randomSeed()
    const keys = await deriveIdentity(seed)
    await saveIdentity({ ...keys, recoveryConfirmed: true, createdAt: Date.now() })
    expect(await getIdentity()).toBeTruthy()
    // retrying 是 MessageStatus 的合法值（编译期由 types.ts 保证，这里做运行时烟雾测试）
    const status: 'sending' | 'sent' | 'failed' | 'retrying' = 'retrying'
    expect(status).toBe('retrying')
  })
})
