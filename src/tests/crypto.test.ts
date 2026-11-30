import { describe, it, expect } from 'vitest'
import { randomSeed, bytesToPhrase, phraseToBytes } from '../core/mnemonic'
import { deriveIdentity, sign, verify, encryptFor, decryptFrom, encryptSym, decryptSym, makeGroupKey } from '../core/crypto'

describe('mnemonic recovery code', () => {
  it('round-trips seed <-> phrase', () => {
    const seed = randomSeed()
    const phrase = bytesToPhrase(seed)
    expect(phrase.split(' ').length).toBe(12)
    expect(Array.from(phraseToBytes(phrase))).toEqual(Array.from(seed))
  })
})

describe('identity & signing', () => {
  it('derives deterministic identity from seed', async () => {
    const seed = randomSeed()
    const a = await deriveIdentity(seed)
    const b = await deriveIdentity(seed)
    expect(a.edPubHex).toBe(b.edPubHex)
    expect(a.xPubHex).toBe(b.xPubHex)
  })

  it('sign and verify', async () => {
    const id = await deriveIdentity(randomSeed())
    const msg = 'hello nocthat'
    const sig = await sign(id.edSeedHex, msg)
    expect(await verify(id.edPubHex, sig, msg)).toBe(true)
    expect(await verify(id.edPubHex, sig, msg + '!')).toBe(false)
  })
})

describe('end-to-end encryption', () => {
  it('A encrypts for B, only B decrypts', async () => {
    const a = await deriveIdentity(randomSeed())
    const b = await deriveIdentity(randomSeed())
    const cipher = await encryptFor(b.xPubHex, '电话号码 13800138000')
    expect(cipher).not.toContain('电话')
    const plain = await decryptFrom(b.xSeedHex, cipher)
    expect(plain).toBe('电话号码 13800138000')
    // A cannot decrypt with own secret
    await expect(decryptFrom(a.xSeedHex, cipher)).rejects.toThrow()
  })
})

describe('group symmetric encryption', () => {
  it('round-trips with group key', async () => {
    const key = makeGroupKey()
    const c = await encryptSym(key, '群消息')
    expect(await decryptSym(key, c)).toBe('群消息')
    const other = makeGroupKey()
    await expect(decryptSym(other, c)).rejects.toThrow()
  })
})
