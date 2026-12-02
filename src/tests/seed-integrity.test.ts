import { describe, it, expect, beforeEach } from 'vitest'
import { randomSeed, bytesToPhrase } from '../core/mnemonic'
import { deriveIdentity, sha256Hex, fromHex } from '../core/crypto'
import { getIdentity, saveIdentity, verifyIdentityIntegrity, clearAll, type StoredIdentity, DB_VERSION } from '../core/db'

// 种子完整性校验：种子存 IndexedDB 但带 SHA-256 摘要，读取时校验防篡改。
// 老用户数据没有摘要，首次读取要能自动补写（向后兼容）。
describe('种子完整性校验', () => {
  beforeEach(async () => { await clearAll() })

  async function makeId(): Promise<StoredIdentity> {
    const seed = randomSeed()
    const keys = await deriveIdentity(seed)
    return { ...keys, recoveryConfirmed: true, createdAt: Date.now() }
  }

  it('sha256Hex 对同一数据稳定、对不同数据不同', async () => {
    const a = await sha256Hex('hello')
    const b = await sha256Hex('hello')
    const c = await sha256Hex('world')
    expect(a).toBe(b)
    expect(a).not.toBe(c)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
  })

  it('保存身份后带摘要，读取能校验通过', async () => {
    const id = await makeId()
    await saveIdentity(id)
    const got = await getIdentity()
    expect(got?.seedHash).toBe(await sha256Hex(id.seedHex))
    expect(await verifyIdentityIntegrity()).toBe(true)
  })

  it('种子被篡改后 getIdentity 拒绝使用', async () => {
    const id = await makeId()
    await saveIdentity(id)
    // 直接用原始 idb 写坏 seedHex（摘要保持旧的），模拟恶意脚本绕过封装篡改
    const { openDB } = await import('idb')
    const d = await openDB('nochat', DB_VERSION)
    const stored = await d.get('kv', 'identity')
    await d.put('kv', { ...stored, seedHex: '00'.repeat(12) }, 'identity')
    d.close()
    await expect(getIdentity()).rejects.toThrow(/校验失败/)
  })

  it('老数据没有摘要时自动补写，兼容旧版本', async () => {
    const id = await makeId()
    const { openDB } = await import('idb')
    const d = await openDB('nochat', DB_VERSION)
    await d.put('kv', { ...id, seedHash: undefined }, 'identity') // 模拟老数据
    d.close()
    const got = await getIdentity()
    expect(got?.seedHash).toBe(await sha256Hex(id.seedHex))
    expect(await verifyIdentityIntegrity()).toBe(true)
  })

  it('恢复词由 seed 反推，校验通过后与原始一致', async () => {
    const id = await makeId()
    await saveIdentity(id)
    expect(await verifyIdentityIntegrity()).toBe(true)
    expect(bytesToPhrase(fromHex((await getIdentity())!.seedHex))).toBe(bytesToPhrase(fromHex(id.seedHex)))
  })
})
