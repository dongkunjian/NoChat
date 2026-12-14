import { beforeEach, describe, expect, it } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity, sign } from '../core/crypto'
import { clearAll } from '../core/db'
import { verifyRelaySeed, type RelaySeedFile } from '../core/relay-seed'

async function makeSeed(): Promise<{ id: Awaited<ReturnType<typeof deriveIdentity>>; seed: RelaySeedFile }> {
  const id = await deriveIdentity(randomSeed())
  const body = { v: 1 as const, urls: ['wss://a.test', 'wss://b.test'], ts: Date.now() }
  const sig = await sign(id.edSeedHex, JSON.stringify([body.v, body.urls, body.ts]))
  return { id, seed: { ...body, sig } }
}

describe('P2 签名中继种子', () => {
  beforeEach(async () => { await clearAll() })

  it('合法签名通过，篡改 URL 失败', async () => {
    const { id, seed } = await makeSeed()
    expect(await verifyRelaySeed(seed, id.edPubHex)).toBe(true)
    expect(await verifyRelaySeed({ ...seed, urls: ['wss://evil.test'] }, id.edPubHex)).toBe(false)
    expect(await verifyRelaySeed({ ...seed, ts: seed.ts + 1 }, id.edPubHex)).toBe(false)
  })

  it('空公钥/空签名/非 wss 结构不通过', async () => {
    const { id, seed } = await makeSeed()
    expect(await verifyRelaySeed(seed, '')).toBe(false)
    expect(await verifyRelaySeed({ ...seed, sig: '' }, id.edPubHex)).toBe(false)
    expect(await verifyRelaySeed({ ...seed, v: 2 as any }, id.edPubHex)).toBe(false)
  })
})
