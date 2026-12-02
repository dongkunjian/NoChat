import { describe, it, expect } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity } from '../core/crypto'
import { makeNCNumber } from '../core/nc-number'

// NC号：名字自己定 + 身份派生的后缀；后缀随身份固定、别人算不出来，抢不走也冒充不了。
describe('NC号', () => {
  it('同一身份的号稳定，不同身份后缀不同', async () => {
    const a = await deriveIdentity(randomSeed())
    const b = await deriveIdentity(randomSeed())
    expect(makeNCNumber('小王', a.edPubHex)).toBe(makeNCNumber('小王', a.edPubHex))
    expect(makeNCNumber('小王', a.edPubHex)).not.toBe(makeNCNumber('小王', b.edPubHex))
  })

  it('无连字符，后缀固定 4 位、格式合法', async () => {
    const id = await deriveIdentity(randomSeed())
    const n = makeNCNumber('xiaowang', id.edPubHex)
    expect(n).toMatch(/^XIAOWANG[A-Z2-7]{4}$/)
    expect(n).not.toContain('-')
  })

  it('名字长度被限制在 16 位以内', async () => {
    const id = await deriveIdentity(randomSeed())
    const n = makeNCNumber('abcdefghijklmnopqrstuvwxyz', id.edPubHex)
    expect(n.length).toBe(20) // 16 位名字 + 4 位后缀
  })
})
