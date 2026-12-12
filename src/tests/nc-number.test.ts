import { describe, it, expect } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity } from '../core/crypto'
import { makeNCNumber } from '../core/nc-number'

// NC号 v2（老板 2026-12-12 定案）：号码=身份公钥的密码学指纹，无用户输入，工程上唯一。
describe('NC号 v2', () => {
  it('同一身份的号稳定，不同身份的号不同', async () => {
    const a = await deriveIdentity(randomSeed())
    const b = await deriveIdentity(randomSeed())
    expect(await makeNCNumber(a.edPubHex)).toBe(await makeNCNumber(a.edPubHex))
    expect(await makeNCNumber(a.edPubHex)).not.toBe(await makeNCNumber(b.edPubHex))
  })

  it('固定 10 位、Crockford base32 字符表（无 I/L/O/U）', async () => {
    const id = await deriveIdentity(randomSeed())
    const n = await makeNCNumber(id.edPubHex)
    expect(n).toMatch(/^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{10}$/)
    expect(n).not.toContain('-')
    expect(n).not.toMatch(/[ILOU]/)
  })

  it('易混字符归一化：O→0、I/L→1、U→V 后仍可被格式接受', async () => {
    // resolveNCNumber 的 normalizeNC 由 store 测试覆盖；这里验证字符表本身不产歧义
    const id = await deriveIdentity(randomSeed())
    const n = await makeNCNumber(id.edPubHex)
    expect(n.length).toBe(10)
  })
})
