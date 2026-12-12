import { describe, it, expect } from 'vitest'
import { makeNCNumber } from '../core/nc-number'

// NC号 v2 指纹用 Crockford base32 表（无易混的 I/L/O/U）。
// 每个字符必须落在表内；旧版 30 字符表取模越界问题在 v2 不复存在（32 恰为 2 的幂）。
const A32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

describe('NC号指纹只在合法字符表内', () => {
  it('大量随机公钥的号码绝不出现越界字符', async () => {
    for (let i = 0; i < 300; i++) {
      const pub = Array.from({ length: 64 }, () =>
        Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join('')
      const num = await makeNCNumber(pub)
      expect(num.length).toBe(10)
      for (const ch of num) expect(A32).toContain(ch)
    }
  })

  it('同一个公钥指纹稳定不变', async () => {
    const pub = 'a1b2c3d4'.repeat(8)
    expect(await makeNCNumber(pub)).toBe(await makeNCNumber(pub))
  })

  it('同号碰撞概率受控：1000 个随机公钥产生的号几乎全不同', async () => {
    const seen = new Set<string>()
    for (let i = 0; i < 1000; i++) {
      const pub = Array.from({ length: 64 }, () =>
        Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join('')
      seen.add(await makeNCNumber(pub))
    }
    // 1000 个样本、48bit 空间，期望碰撞 ≈ 1000²/2^49 ≈ 0.0000009 —— 实际应为 0
    expect(seen.size).toBe(1000)
  })
})
