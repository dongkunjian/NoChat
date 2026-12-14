// GRP-18：群主可踢任何其他成员；普通成员仍只能踢自己邀请进来的人。
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity, makeGroupKey } from '../core/crypto'
import { clearAll, getGroup, putContact, putGroup, saveIdentity } from '../core/db'
import type { Group, IdentityKeys, Profile } from '../core/types'
import { relay } from '../core/relay'
import { kickFromGroup } from '../core/chat'

async function useIdentity(id: IdentityKeys) { await saveIdentity({ ...id, recoveryConfirmed: true, createdAt: Date.now() }) }
function card(id: IdentityKeys, name: string): Profile {
  return { pubkey: id.edPubHex, xpub: id.xPubHex, displayName: name, realName: '', avatar: '', bio: '', sig: '', updatedAt: 1 }
}

describe('GRP-18 群主可踢任何成员', () => {
  let A: IdentityKeys; let B: IdentityKeys; let C: IdentityKeys; let gid: string; let group: Group
  beforeEach(async () => {
    await clearAll(); vi.restoreAllMocks()
    vi.spyOn(relay, 'publish').mockReturnValue(true)
    A = await deriveIdentity(randomSeed()); B = await deriveIdentity(randomSeed()); C = await deriveIdentity(randomSeed())
    gid = 'g-kick'
    // A 是群主（members[0]），B 是 A 拉的，C 是 B 拉的
    group = { id: gid, key: makeGroupKey(), keyVersion: 1, createdAt: 1, members: [
      { pubkey: A.edPubHex, invitedBy: A.edPubHex },
      { pubkey: B.edPubHex, invitedBy: A.edPubHex },
      { pubkey: C.edPubHex, invitedBy: B.edPubHex },
    ] }
    await putGroup(group)
    await putContact({ pubkey: B.edPubHex, remark: '', profile: card(B, '乙'), addedAt: 1 })
    await putContact({ pubkey: C.edPubHex, remark: '', profile: card(C, '丙'), addedAt: 1 })
  })
  afterEach(() => vi.restoreAllMocks())

  it('群主可以踢掉不是自己邀请的成员', async () => {
    await useIdentity(A)
    expect(await kickFromGroup(gid, C.edPubHex)).toBe(true)
    const g = await getGroup(gid)
    expect(g?.members.map(m => m.pubkey)).toEqual([A.edPubHex, B.edPubHex])
    expect(g?.keyVersion).toBe(2)
  })

  it('普通成员仍只能踢自己邀请的人；不能踢群主/自己', async () => {
    await useIdentity(B)
    expect(await kickFromGroup(gid, A.edPubHex)).toBe(false) // 群主不能被普通成员踢
    expect(await kickFromGroup(gid, B.edPubHex)).toBe(false) // 不能踢自己
    expect(await kickFromGroup(gid, C.edPubHex)).toBe(true)  // 自己拉的可以踢
  })
})
