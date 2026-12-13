// Regression: app must work with BigInt undefined (iOS 12/13 Safari simulation).
// Deleting globalThis.BigInt must not break identity derivation, signing, ECDH, or group keys.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { webcrypto } from 'node:crypto'

if (!globalThis.crypto) (globalThis as any).crypto = webcrypto
if (!(globalThis as any).btoa) (globalThis as any).btoa = (s: string) => Buffer.from(s, 'binary').toString('base64')
if (!(globalThis as any).atob) (globalThis as any).atob = (s: string) => Buffer.from(s, 'base64').toString('binary')

const SEED = new Uint8Array(12).fill(7)
const ED_PUB = 'fce7c69af0baec6633c41e93c43eaec9bb8743816aae3606441c34ee46d7e385'
const X_PUB = '9f8b7b4fafe924d3013acf4472fcbde003dd8474d4561bb2cb606947773fc56d'
const ED_SEED = 'a2255a5b8e6eea030d45306ba2b5edd0bda1f87160ea5ed991c09b254e130e8e'
const X_SEED = '6252f2aab746c81dadb8bb09fe3f498c2a8bbe4a1519d7d74f1e467b53309ff3'
const ED_SIG = 'ab064b62b42b7785c25aa84e6d62927899ff61550d7f54084aeb12085e7e168ccd6516218d84b57d852b2c32bd33def243792a7fc049b72bb500ac9430e97904'

const realBigInt = (globalThis as any).BigInt

describe('no BigInt environment (iOS 12/13 simulation)', function () {
  beforeAll(function () {
      try {
            Object.defineProperty(globalThis, 'BigInt', { value: undefined, configurable: true, writable: true })
                } catch (e) {}
                  })
                  
  afterAll(function () {
      try { Object.defineProperty(globalThis, 'BigInt', { value: realBigInt, configurable: true, writable: true }) } catch (e) {}
        })
        
  it('BigInt is actually unavailable (precondition)', function () {
      expect(typeof (globalThis as any).BigInt).toBe('undefined')
        })
        
  it('crypto module loads and identity derivation matches baseline bytes', async function () {
      const { deriveIdentity } = await import('../core/crypto')
          const k = await deriveIdentity(SEED)
              expect(k.seedHex).toBe('07'.repeat(12))
                  expect(k.edSeedHex).toBe(ED_SEED)
                      expect(k.xSeedHex).toBe(X_SEED)
                          expect(k.edPubHex).toBe(ED_PUB)
                              expect(k.xPubHex).toBe(X_PUB)
                                })
                                
  it('Ed25519 signature matches baseline bytes', async function () {
      const { sign, verify } = await import('../core/crypto')
          const sig = await sign(ED_SEED, 'hello nochat')
              expect(sig).toBe(ED_SIG)
                  expect(await verify(ED_PUB, sig, 'hello nochat')).toBe(true)
                      expect(await verify(ED_PUB, sig, 'hello nochat!')).toBe(false)
                        })
                        
  it('X25519 ECDH + AES-GCM roundtrip works', async function () {
      const { encryptFor, decryptFrom } = await import('../core/crypto')
          const msg = 'no-bigint-ecdh-ok'
              const env = await encryptFor(X_PUB, msg)
                  expect(await decryptFrom(X_SEED, env)).toBe(msg)
                    })
                    
  it('group symmetric key roundtrip works', async function () {
      const { makeGroupKey, encryptSym, decryptSym } = await import('../core/crypto')
          const key = makeGroupKey()
              expect(await decryptSym(key, await encryptSym(key, 'group-ok'))).toBe('group-ok')
                })
                
  it('identity derivation is deterministic (HKDF)', async function () {
      const { deriveIdentity } = await import('../core/crypto')
          const a = await deriveIdentity(SEED)
              const b = await deriveIdentity(SEED)
                  expect(a.edSeedHex).toBe(b.edSeedHex)
                      expect(a.xSeedHex).toBe(b.xSeedHex)
                        })
                        })
                        