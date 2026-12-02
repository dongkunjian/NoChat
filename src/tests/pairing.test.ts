import { describe, it, expect } from 'vitest'
import { randomSeed, bytesToPhrase } from '../core/mnemonic'
import { deriveIdentity, fromHex } from '../core/crypto'

// 跨设备配对：旧设备把 seedHex 编成 12 词装进二维码，新设备扫码后还原出完全相同的身份。
// 这是「手机/iPad 扫一下就用同一个号」的底层保证。
describe('跨设备配对身份还原', () => {
  it('seed → 恢复词 → 身份，与旧设备完全一致', async () => {
    const seed = randomSeed()
    const oldDevice = await deriveIdentity(seed)

    // 旧设备：把本地 seedHex 编成 12 词，放进配对二维码
    const fromStore = fromHex(oldDevice.seedHex)
    expect(fromStore).toEqual(seed)
    const phrase = bytesToPhrase(fromStore)
    expect(phrase.trim().split(/\s+/).length).toBe(12)

    // 新设备：扫码拿到这 12 词，还原身份
    const { phraseToBytes } = await import('../core/mnemonic')
    const newDevice = await deriveIdentity(phraseToBytes(phrase))
    expect(newDevice.edPubHex).toBe(oldDevice.edPubHex)
    expect(newDevice.xPubHex).toBe(oldDevice.xPubHex)
    expect(newDevice.xSeedHex).toBe(oldDevice.xSeedHex)
  })
})
