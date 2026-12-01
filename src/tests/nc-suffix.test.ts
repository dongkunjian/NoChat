import { describe, it, expect } from 'vitest'
import { makeNCNumber } from '../core/nc-number'

// NC 号后缀用 30 字符表（去掉易混的 I/O/0/1），每个字符必须落在表内。
// 旧代码用 `& 31` 当索引，会算出 30/31 越界值 → 拼出 undefined 的小写字母。
const A32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ234567'

describe('NC 号后缀只在合法字符表内', () => {
  it('大量随机公钥的后缀绝不出现越界字符', () => {
    for (let i = 0; i < 300; i++) {
      const pub = Array.from({ length: 64 }, () =>
        Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join('')
      const num = makeNCNumber('小王', pub)
      const suffix = num.slice(-4)
      expect(suffix.length).toBe(4)
      for (const ch of suffix) expect(A32).toContain(ch)
    }
  })

  it('同一个公钥后缀稳定不变', () => {
    const pub = 'a1b2c3d4'.repeat(8)
    expect(makeNCNumber('小王', pub)).toBe(makeNCNumber('小王', pub))
  })
})
