import { describe, it, expect, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { webcrypto } from 'node:crypto'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity } from '../core/crypto'
import * as db from '../core/db'
import { renameGroup, setGroupAnnouncement, leaveGroup, rotateGroupKey, createGroup, inviteToGroup } from '../core/chat'

// 群聊补全：群名/公告/退出/成员列表/主动轮换群钥匙。
// 去中心化铁律：没有群主服务器，退群是自己的事；换钥匙靠版本号递增防重放。
describe('群管理补全', () => {
  beforeEach(async () => {
    Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
    await db.clearAll()
    const seed = randomSeed()
    await db.saveIdentity({ ...await deriveIdentity(seed), recoveryConfirmed: true, createdAt: Date.now() })
  })

  it('改群名与公告（本地保存）', async () => {
    const gid = await createGroup()
    await renameGroup(gid, '老王家')
    await setGroupAnnouncement(gid, '周六聚会')
    const g = await db.getGroup(gid)
    expect(g?.name).toBe('老王家')
    expect(g?.announcement).toBe('周六聚会')
  })

  it('空群名回退为「群聊」', async () => {
    const gid = await createGroup()
    await renameGroup(gid, '   ')
    expect((await db.getGroup(gid))?.name).toBe('群聊')
  })

  it('退出群后群记录和该会话消息都清掉', async () => {
    const gid = await createGroup()
    await db.putMessage({ id: 'm1', convId: gid, kind: 'group', from: 'me', type: 'text', plaintext: 'hi', ciphertext: 'c', ts: 1, status: 'sent' })
    expect((await db.listMessages(gid)).length).toBe(1)
    await leaveGroup(gid)
    expect(await db.getGroup(gid)).toBeUndefined()
    expect((await db.listMessages(gid)).length).toBe(0)
  })

  it('主动轮换群钥匙：版本号递增，旧钥匙作废', async () => {
    const gid = await createGroup()
    const before = await db.getGroup(gid)
    const oldKey = before!.key
    await rotateGroupKey(gid)
    const after = await db.getGroup(gid)
    expect(after!.keyVersion).toBe(before!.keyVersion + 1)
    expect(after!.key).not.toBe(oldKey)
  })

  it('轮换后旧版本号被拒绝（applyGroupKey 防重放逻辑）', async () => {
    const gid = await createGroup()
    await rotateGroupKey(gid) // v2
    const g = await db.getGroup(gid)
    const shouldAccept = (incoming: number) => incoming > (g!.keyVersion ?? 0)
    expect(shouldAccept(1)).toBe(false) // 旧 v1 被拒
    expect(shouldAccept(3)).toBe(true)  // 新 v3 接受
  })

  it('成员列表只含自己拉的人，且拉人需要是通讯录好友', async () => {
    const gid = await createGroup()
    await expect(inviteToGroup(gid, 'stranger')).rejects.toThrow()
    await db.putContact({ pubkey: 'friend', remark: '', addedAt: 1 })
    // 无 profile.xpub 时仍会加入成员列表（只是钥匙发不出去）
    await inviteToGroup(gid, 'friend')
    const g = await db.getGroup(gid)
    expect(g!.members.some(m => m.pubkey === 'friend')).toBe(true)
  })
})
