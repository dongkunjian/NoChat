import { describe, it, expect, beforeEach } from 'vitest'
import { webcrypto } from 'node:crypto'
import 'fake-indexeddb/auto'
import { randomSeed, bytesToPhrase, phraseToBytes } from '../core/mnemonic'
import { deriveIdentity, encryptFor, decryptFrom, sign } from '../core/crypto'
import { profileCanonical } from '../core/events'
import { buildSignedEvent, verifyEvent, dmTags, jsonToBody, bodyToJson } from '../core/events'
import { EVENT_KIND } from '../core/types'
import * as db from '../core/db'

describe('signed events', () => {
  it('builds a verifiable event and rejects tampering', async () => {
    const keys = await deriveIdentity(randomSeed())
    const ev = await buildSignedEvent(keys.edSeedHex, keys.edPubHex, EVENT_KIND.DM, dmTags('deadbeef'), 'cipher-text')
    expect(await verifyEvent(ev)).toBe(true)
    const tampered = { ...ev, content: 'evil' }
    expect(await verifyEvent(tampered)).toBe(false)
  })
})

describe('profile card integrity', () => {
  it('detects a modified display name (signature fails)', async () => {
    const keys = await deriveIdentity(randomSeed())
    const p: any = { pubkey: keys.edPubHex, xpub: keys.xPubHex, displayName: '小明', realName: '', avatar: '', bio: '', updatedAt: 1 }
    p.sig = await sign(keys.edSeedHex, profileCanonical(p))
    expect(profileCanonical(p)).toContain('小明')
    p.displayName = '冒充者'
    const { verify } = await import('../core/crypto')
    expect(await verify(keys.edPubHex, p.sig, profileCanonical(p))).toBe(false)
  })
})

describe('recovery scope', () => {
  it('exports identity + contacts + groups but never messages', async () => {
    const keys = await deriveIdentity(randomSeed())
    const identity = { ...keys, recoveryConfirmed: true, createdAt: Date.now() }
    await db.saveIdentity(identity)
    await db.putContact({ pubkey: 'abc', remark: '老王', addedAt: 1 })
    await db.putMessage({ id: 'm1', convId: 'abc', kind: 'dm', from: 'x', type: 'text', plaintext: '秘密', ciphertext: 'c', ts: 1, status: 'sent' })
    const data = await db.exportRecovery(identity)
    expect(data.identity.seedHex).toBe(keys.seedHex)
    expect(data.contacts.length).toBe(1)
    expect((data as any).messages).toBeUndefined()
  })

  it('phrase round trip restores identical identity keys', async () => {
    const seed = randomSeed()
    const phrase = bytesToPhrase(seed)
    const a = await deriveIdentity(phraseToBytes(phrase))
    const b = await deriveIdentity(seed)
    expect(a).toEqual(b)
  })
})
