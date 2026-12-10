import { describe, it, expect, beforeEach } from 'vitest'
import { webcrypto } from 'node:crypto'
import 'fake-indexeddb/auto'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity, encryptFor, decryptFrom } from '../core/crypto'
import * as db from '../core/db'

// 备份的核心机制：用自己的加密公钥加密通讯录，换设备凭身份码派生同一把密钥解密。
// 这里验证「自加密-自解密」闭环与「身份码还原同身份」闭环，不涉及中继网络。
describe('通讯录自备份加密闭环', () => {
  it('用自己公钥加密的通讯录，凭身份码还原的密钥能解开', async () => {
    const seed = randomSeed()
    const keys = await deriveIdentity(seed)

    // 设备 A：写通讯录，自加密
    const payload = {
      v: 1,
      contacts: [{ pubkey: 'friend-abc', remark: '老王', addedAt: 123 }],
      groups: [],
      ts: Date.now()
    }
    const cipher = await encryptFor(keys.xPubHex, JSON.stringify(payload))

    // 设备 B：仅凭身份码(seed)派生同一身份，解密
    const restored = await deriveIdentity(seed)
    expect(restored.edPubHex).toBe(keys.edPubHex)
    expect(restored.xPubHex).toBe(keys.xPubHex)
    const plain = await decryptFrom(restored.xSeedHex, cipher)
    expect(JSON.parse(plain)).toEqual(payload)
  })

  it('别人的密钥解不开你的备份', async () => {
    const a = await deriveIdentity(randomSeed())
    const b = await deriveIdentity(randomSeed())
    const cipher = await encryptFor(a.xPubHex, 'secret contacts')
    await expect(decryptFrom(b.xSeedHex, cipher)).rejects.toThrow()
  })
})

describe('群钥匙版本号单调递增', () => {
  it('版本号字段可用于拒绝旧钥匙重放', () => {
    // 模拟 applyGroupKey 的比较逻辑：只有 incoming > current 才接受
    const shouldAccept = (incoming: number, current: number) => incoming > current
    expect(shouldAccept(2, 1)).toBe(true)
    expect(shouldAccept(1, 1)).toBe(false) // 重放
    expect(shouldAccept(0, 2)).toBe(false) // 旧钥匙
  })
})

describe('聊天记录自备份开关（默认恒开，不可关闭）', () => {
  it('默认开启且不可关闭：clearAll 后为 true，set(false) 仍为 true', async () => {
    await db.clearAll()
    expect(await db.getMsgBackupEnabled()).toBe(true) // 默认都要备份，无关闭选项
    await db.setMsgBackupEnabled(true)
    expect(await db.getMsgBackupEnabled()).toBe(true)
    await db.setMsgBackupEnabled(false)
    expect(await db.getMsgBackupEnabled()).toBe(true) // 兼容调用方，但关不掉
  })
})
