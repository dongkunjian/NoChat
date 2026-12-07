// 身份服务：首次生成、身份码恢复、名片签名与发布。
import { randomSeed, bytesToPhrase, phraseToBytes } from './mnemonic'
import { deriveIdentity, sign, verify, type IdentityKeys } from './crypto'
import { getIdentity, saveIdentity, putProfile, type StoredIdentity } from './db'
import { buildSignedEvent, profileCanonical } from './events'
import type { Profile } from './types'
import { relay } from './relay'
import { EVENT_KIND } from './types'

export async function hasIdentity(): Promise<boolean> { return !!(await getIdentity()) }

export async function createIdentity(): Promise<{ id: StoredIdentity; phrase: string }> {
  const seed = randomSeed()
  const phrase = bytesToPhrase(seed)
  const keys = await deriveIdentity(seed)
  const id: StoredIdentity = { ...keys, recoveryConfirmed: false, createdAt: Date.now() }
  await saveIdentity(id)
  return { id, phrase }
}

export async function restoreFromPhrase(phrase: string): Promise<StoredIdentity> {
  const seed = phraseToBytes(phrase)
  const keys = await deriveIdentity(seed)
  const id: StoredIdentity = { ...keys, recoveryConfirmed: true, createdAt: Date.now() }
  await saveIdentity(id)
  return id
}

export async function myProfile(): Promise<Profile> {
  const id = await getIdentity()
  if (!id) throw new Error('no identity')
  return {
    pubkey: id.edPubHex, xpub: id.xPubHex,
    displayName: '', realName: '', avatar: '', bio: '',
    sig: '', updatedAt: 0
  }
}

export async function saveAndPublishProfile(p: {
  displayName: string; realName: string; avatar: string; bio: string
}): Promise<Profile> {
  const id = await getIdentity()
  if (!id) throw new Error('no identity')
  const profile: Profile = {
    pubkey: id.edPubHex, xpub: id.xPubHex,
    displayName: p.displayName, realName: p.realName,
    avatar: p.avatar, bio: p.bio,
    sig: '', updatedAt: Date.now()
  }
  profile.sig = await sign(id.edSeedHex, profileCanonical(profile))
  await putProfile(profile)
  // 发布到中继（content = 资料 JSON，签名在事件层再做一次）
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.PROFILE,
    [['v', '1']], JSON.stringify(profile))
  relay.publish(ev)
  return profile
}

export async function verifyProfile(p: Profile): Promise<boolean> {
  return verify(p.pubkey, p.sig, profileCanonical(p))
}
