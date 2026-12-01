import { describe, it, expect } from 'vitest'
import { sign, verify, pubFromEdSeed, toHex } from '../core/crypto'

// 设备控制权的密码学保证（手机=主设备，PC/平板=副设备）：
// 主设备用一把独立「控制私钥」签撤销/授权；副设备只有控制公钥，验得过但签不出。
describe('设备控制权签名', () => {
  it('控制私钥签名可被控制公钥验证', async () => {
    const seed = toHex(new Uint8Array(32).map((_, i) => i))
    const pub = await pubFromEdSeed(seed)
    const claim = JSON.stringify(['identity', 'device-abc', 123])
    const sig = await sign(seed, claim)
    expect(await verify(pub, sig, claim)).toBe(true)
  })

  it('副设备伪造的撤销签名验不过（没有控制私钥）', async () => {
    const mainSeed = toHex(new Uint8Array(32).map((_, i) => i))
    const mainPub = await pubFromEdSeed(mainSeed)
    const fakeSeed = toHex(new Uint8Array(32).fill(9))
    const claim = JSON.stringify(['identity', 'main-device-id', 456])
    const forgedSig = await sign(fakeSeed, claim) // PC 用自己的乱密钥签
    expect(await verify(mainPub, forgedSig, claim)).toBe(false)
  })

  it('篡改目标设备后签名失效', async () => {
    const seed = toHex(new Uint8Array(32).map((_, i) => i + 1))
    const pub = await pubFromEdSeed(seed)
    const sig = await sign(seed, JSON.stringify(['identity', 'pc-1', 1]))
    const tampered = JSON.stringify(['identity', 'pc-2', 1])
    expect(await verify(pub, sig, tampered)).toBe(false)
  })
})
