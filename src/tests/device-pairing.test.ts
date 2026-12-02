import { describe, it, expect } from 'vitest'
import { randomSeed, bytesToPhrase } from '../core/mnemonic'
import { deriveIdentity } from '../core/crypto'
import { phraseFromSeedHex } from '../core/device-pairing'
import { pairingUrl } from '../core/config'

// 老板场景：PC 建号后，手机扫「添加设备」二维码进同一个号。
// core 侧保证：本机 seed 能反推出当初那 12 个恢复词，且配对链接里的词能还原完全相同的身份。
describe('添加设备二维码（老设备出示身份）', () => {
  it('本机 seed 反推出的恢复词 = 建号时的 12 词', () => {
    const seed = randomSeed()
    const original = bytesToPhrase(seed)
    const fromDevice = phraseFromSeedHex(Buffer.from(seed).toString('hex'))
    expect(fromDevice).toBe(original)
    expect(fromDevice.trim().split(/\s+/).length).toBe(12)
  })

  it('二维码 URL 里的恢复词能还原出同一身份（含控制公钥参数）', async () => {
    const seed = randomSeed()
    const oldDevice = await deriveIdentity(seed)
    const phrase = phraseFromSeedHex(oldDevice.seedHex)
    const controlPub = 'a'.repeat(64)
    const url = pairingUrl(phrase, controlPub, 'https://example.com/NoChat/')

    expect(url.startsWith('https://example.com/NoChat/#/pair?')).toBe(true)
    const hash = url.split('#/pair?')[1]
    const params = new URLSearchParams(hash)
    expect(params.get('p')).toBe(phrase)
    expect(params.get('k')).toBe(controlPub)

    // 新设备扫码：从 URL 取词 → 还原身份，必须和老设备逐字节相同
    const { phraseToBytes } = await import('../core/mnemonic')
    const newDevice = await deriveIdentity(phraseToBytes(params.get('p')!))
    expect(newDevice.edPubHex).toBe(oldDevice.edPubHex)
    expect(newDevice.xPubHex).toBe(oldDevice.xPubHex)
    expect(newDevice.seedHex).toBe(oldDevice.seedHex)
  })

  it('没有控制公钥时 URL 只带恢复词（副设备出示也能用）', () => {
    const phrase = 'ability about above absent absorb abstract absurd abuse access accident account accuse'
    const url = pairingUrl(phrase, '', 'https://x.cn/nc/')
    expect(url).toBe('https://x.cn/nc/#/pair?p=' + encodeURIComponent(phrase))
    expect(url).not.toContain('&k=')
  })
})
