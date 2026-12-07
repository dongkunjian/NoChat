import { describe, it, expect } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity, encryptFor, decryptFrom } from '../core/crypto'

// 文件传输助手：发给自己的消息/文件/图片，用「自己的加密公钥」加密。
// 中继只见密文；只有持同一身份的另一台设备能解开——别的设备/别人解不开。
describe('文件传输助手加密', () => {
  it('自己能解开发给自己的内容', async () => {
    const me = await deriveIdentity(randomSeed())
    const payload = JSON.stringify({ type: 'file', media: { mime: 'application/pdf', dataUrl: 'data:application/pdf;base64,...', fileName: '合同.pdf' } })
    const cipher = await encryptFor(me.xPubHex, payload)
    expect(cipher).not.toContain('合同')
    const plain = await decryptFrom(me.xSeedHex, cipher)
    expect(JSON.parse(plain).media.fileName).toBe('合同.pdf')
  })

  it('别人（不同身份）解不开我的笔记', async () => {
    const me = await deriveIdentity(randomSeed())
    const other = await deriveIdentity(randomSeed())
    const cipher = await encryptFor(me.xPubHex, '私人笔记')
    await expect(decryptFrom(other.xSeedHex, cipher)).rejects.toThrow()
  })

  it('同一身份码恢复出的设备能解开（跨设备同步）', async () => {
    const seed = randomSeed()
    const phone = await deriveIdentity(seed)
    const pc = await deriveIdentity(seed) // 同身份码 = 同身份
    const cipher = await encryptFor(phone.xPubHex, '跨设备同步的文字')
    expect(await decryptFrom(pc.xSeedHex, cipher)).toBe('跨设备同步的文字')
  })
})
