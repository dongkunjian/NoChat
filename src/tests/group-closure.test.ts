import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { webcrypto } from 'node:crypto'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity, encryptSym, sha256Hex, makeGroupKey } from '../core/crypto'
import * as db from '../core/db'
import { createGroup, kickFromGroup, renameGroup, setGroupAnnouncement } from '../core/chat'
import { EVENT_KIND, TAGS, firstTag, type Group, type IdentityKeys, type WireEvent } from '../core/types'
import { buildSignedEvent, groupJoinRequestTags } from '../core/events'
import { relay } from '../core/relay'
import {
  createGroupInvite, decideGroupJoin, dismissGroup, getGroupNick, getGroupRoles,
  listPendingGroupJoins, parseGroupInviteCode, receiveGroupDismiss, receiveGroupJoinDecide,
  receiveGroupJoinRequest, receiveGroupMeta, receiveGroupNick, requestGroupJoin, setGroupNick,
  updateGroupMeta
} from '../core/group'

async function useIdentity(id: IdentityKeys) {
  await db.saveIdentity({ ...id, recoveryConfirmed: true, createdAt: Date.now() })
}

describe('群能力闭环：解散 / 元数据 / 群昵称 / 扫码入群 / 踢人权限', () => {
  let A: IdentityKeys; let B: IdentityKeys; let C: IdentityKeys; let D: IdentityKeys
  let published: WireEvent[]

  beforeEach(async () => {
    Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
    await db.clearAll()
    vi.restoreAllMocks()
    published = []
    vi.spyOn(relay, 'publish').mockImplementation((ev: any) => { published.push(ev as WireEvent); return true })
    A = await deriveIdentity(randomSeed())
    B = await deriveIdentity(randomSeed())
    C = await deriveIdentity(randomSeed())
    D = await deriveIdentity(randomSeed())
    await useIdentity(A)
  })

  afterEach(() => { vi.restoreAllMocks() })

  async function groupWith(members: IdentityKeys[], key = makeGroupKey()): Promise<string> {
    const gid = 'g-' + Math.random().toString(36).slice(2, 10)
    const g: any = {
      id: gid, name: '测试群', announcement: '', key, keyVersion: 1,
      owner: A.edPubHex, admins: [],
      members: members.map(m => ({ pubkey: m.edPubHex, invitedBy: A.edPubHex })),
      createdAt: Date.now(), metaRev: 0
    }
    await db.putGroup(g)
    return gid
  }

  it('解散群聊：只有群主能解散；1042 广播后本机与成员端都删群和消息，重放幂等', async () => {
    const gid = await groupWith([A, B])
    await db.putMessage({ id: 'm1', convId: gid, kind: 'group', from: A.edPubHex, type: 'text', plaintext: 'hi', ciphertext: 'c', ts: 1, status: 'sent' })

    // 普通成员不能解散
    await useIdentity(B)
    await expect(dismissGroup(gid)).rejects.toThrow('只有群主')

    await useIdentity(A)
    const r = await dismissGroup(gid)
    expect(r.dismissed).toBe(true)
    expect(r.published).toBe(true)
    const ev = published.find(e => e.kind === EVENT_KIND.GROUP_DISMISS)!
    expect(ev).toBeTruthy()
    expect(firstTag(ev.tags, TAGS.group)).toBe(gid)
    expect(firstTag(ev.tags, TAGS.recipient)).toBe(B.edPubHex)
    expect(await db.getGroup(gid)).toBeUndefined()
    expect((await db.listMessages(gid)).length).toBe(0)

    // 成员端收到 1042：删本机群与消息；重复投递返回 false
    await useIdentity(B)
    await db.putGroup({ id: gid, name: '测试群', key: makeGroupKey(), keyVersion: 1, createdAt: 1, members: [
      { pubkey: A.edPubHex, invitedBy: A.edPubHex }, { pubkey: B.edPubHex, invitedBy: A.edPubHex }
    ] } as any)
    await db.putMessage({ id: 'm2', convId: gid, kind: 'group', from: A.edPubHex, type: 'text', plaintext: 'hi', ciphertext: 'c', ts: 1, status: 'sent' })
    expect(await receiveGroupDismiss(ev)).toBe(true)
    expect(await db.getGroup(gid)).toBeUndefined()
    expect((await db.listMessages(gid)).length).toBe(0)
    expect(await receiveGroupDismiss(ev)).toBe(false)

    // 伪造：非群主签名的 1042 不生效
    const gid2 = await groupWith([A, B])
    await useIdentity(B)
    const forged = await buildSignedEvent(B.edSeedHex, B.edPubHex, EVENT_KIND.GROUP_DISMISS,
      [[TAGS.group, gid2], [TAGS.recipient, B.edPubHex], [TAGS.version, '1']],
      JSON.stringify({ g: gid2, rev: 1, by: B.edPubHex, ts: Date.now() }))
    expect(await receiveGroupDismiss(forged)).toBe(false)
    expect(await db.getGroup(gid2)).toBeTruthy()
  })

  it('群名/公告走 GROUP_META(1043) 广播，接收端校验成员与权限并按 rev 合并', async () => {
    const gid = await groupWith([A, B])
    const r1 = await updateGroupMeta(gid, { name: '产品讨论群', announcement: '周五交稿' })
    expect(r1.rev).toBe(1)
    const ev1 = published.find(e => e.kind === EVENT_KIND.GROUP_META)!
    expect(firstTag(ev1.tags, TAGS.group)).toBe(gid)
    expect(firstTag(ev1.tags, TAGS.role)).toBe('1')
    expect(JSON.parse(ev1.content)).toMatchObject({ g: gid, rev: 1, name: '产品讨论群', announcement: '周五交稿', by: A.edPubHex })

    // 普通成员不能改
    await useIdentity(B)
    await expect(updateGroupMeta(gid, { name: '篡改' })).rejects.toThrow('只有群主或管理员')

    // 成员收到后按 rev 合并；重放忽略
    await db.putGroup({ id: gid, name: '测试群', announcement: '', key: makeGroupKey(), keyVersion: 1, createdAt: 1, members: [
      { pubkey: A.edPubHex, invitedBy: A.edPubHex }, { pubkey: B.edPubHex, invitedBy: A.edPubHex }
    ] } as any)
    expect(await receiveGroupMeta(ev1)).toBe(true)
    expect((await db.getGroup(gid) as any).name).toBe('产品讨论群')
    expect((await db.getGroup(gid) as any).announcement).toBe('周五交稿')
    expect(await receiveGroupMeta(ev1)).toBe(false)

    // 更高 rev 生效，旧 rev 迟到被拒（切回群主端：模拟群主本地已到 rev 1）
    const bGroupSnapshot = (await db.getGroup(gid)) as any
    await useIdentity(A)
    const ga = (await db.getGroup(gid)) as any
    await db.putGroup({ ...ga, owner: A.edPubHex, metaRev: 1, metaCreatedAtSec: ev1.created_at })
    published = []
    const r2 = await updateGroupMeta(gid, { announcement: '改到周六' })
    expect(r2.rev).toBe(2)
    const ev2 = published.find(e => e.kind === EVENT_KIND.GROUP_META)!
    await db.putGroup(bGroupSnapshot) // 模拟成员 B 的本地仍是 rev 1
    await useIdentity(B)
    expect(await receiveGroupMeta(ev2)).toBe(true)
    expect((await db.getGroup(gid) as any).announcement).toBe('改到周六')
    expect(await receiveGroupMeta(ev1)).toBe(false)
    expect((await db.getGroup(gid) as any).announcement).toBe('改到周六')
  })

  it('renameGroup / setGroupAnnouncement 不再只改本机，会发 1043', async () => {
    const gid = await groupWith([A, B])
    await renameGroup(gid, '新群名')
    await setGroupAnnouncement(gid, '新公告')
    const metas = published.filter(e => e.kind === EVENT_KIND.GROUP_META)
    expect(metas.length).toBeGreaterThanOrEqual(2)
    expect(JSON.parse(metas[0].content).name).toBe('新群名')
    expect(JSON.parse(metas[1].content).announcement).toBe('新公告')
  })

  it('群昵称走 GROUP_NICK(1044) 群钥加密广播；非成员伪造拒绝，重放幂等', async () => {
    const gid = await groupWith([A, B])
    const r = await setGroupNick(gid, '阿肯')
    expect(r.nick).toBe('阿肯')
    const ev = published.find(e => e.kind === EVENT_KIND.GROUP_NICK)!
    expect(ev).toBeTruthy()
    expect(ev.content.includes('阿肯')).toBe(false) // 群钥加密，不在明文中
    expect(await getGroupNick(gid, A.edPubHex)).toBe('阿肯')

    // 成员收到：写入 Member.groupNick；重放忽略
    await useIdentity(B)
    const g = (await db.getGroup(gid)) as any
    await db.putGroup({ ...g, key: g.key, members: g.members.map((m: any) => ({ pubkey: m.pubkey, invitedBy: m.invitedBy })) })
    expect(await receiveGroupNick(ev)).toBe(true)
    expect(await getGroupNick(gid, A.edPubHex)).toBe('阿肯')
    expect(await receiveGroupNick(ev)).toBe(false)

    // 非成员签名（即使能用群钥加密）不能改群昵称
    const key = (await db.getGroup(gid) as any).key
    const forgedBody = await encryptSym(key, JSON.stringify({ g: gid, from: C.edPubHex, nick: '冒充', ts: Date.now() }))
    const forged = await buildSignedEvent(C.edSeedHex, C.edPubHex, EVENT_KIND.GROUP_NICK,
      [[TAGS.group, gid], [TAGS.recipient, B.edPubHex], [TAGS.version, '1']], forgedBody)
    expect(await receiveGroupNick(forged)).toBe(false)
    expect(await getGroupNick(gid, C.edPubHex)).toBe('')
  })

  it('群二维码不含部署域名，可解析；过期/篡改 token 被拒', async () => {
    const gid = await groupWith([A, B])
    const inv = await createGroupInvite(gid)
    expect(inv.code.startsWith('nochat://group-join?')).toBe(true)
    expect(inv.code.includes('http://')).toBe(false)
    expect(inv.code.includes('https://')).toBe(false)
    expect(inv.code.split('?')[0]).toBe('nochat://group-join')
    const parsed = parseGroupInviteCode(inv.code)
    expect(parsed).toMatchObject({ gid, token: inv.token, expiresAtSec: inv.expiresAtSec, owner: A.edPubHex })

    const expired = await createGroupInvite(gid, -5000)
    expect(parseGroupInviteCode(expired.code)).toBeNull()

    // 过期申请：即使事件签名/标签都对也拒绝
    const oldExp = Math.floor(Date.now() / 1000) - 10
    const token = (await sha256Hex(`${(await db.getGroup(gid) as any).key}|${gid}|${oldExp}`)).slice(0, 32)
    await useIdentity(B)
    const ev = await buildSignedEvent(B.edSeedHex, B.edPubHex, EVENT_KIND.GROUP_JOIN_REQUEST,
      groupJoinRequestTags(gid, A.edPubHex),
      JSON.stringify({ g: gid, from: B.edPubHex, xpub: B.xPubHex, token, exp: oldExp, name: '乙', ts: Date.now() }))
    await useIdentity(A)
    expect(await receiveGroupJoinRequest(ev)).toBe(false)

    // 篡改 token（有效期未来但 token 不匹配）也拒绝
    const future = Math.floor(Date.now() / 1000) + 3600
    const bad = await buildSignedEvent(B.edSeedHex, B.edPubHex, EVENT_KIND.GROUP_JOIN_REQUEST,
      groupJoinRequestTags(gid, A.edPubHex),
      JSON.stringify({ g: gid, from: B.edPubHex, xpub: B.xPubHex, token: '0'.repeat(32), exp: future, name: '乙', ts: Date.now() }))
    expect(await receiveGroupJoinRequest(bad)).toBe(false)
  })

  it('扫码入群闭环：1040 待审 → 批准 1041 带群钥 → 申请人入群；拒绝不建群', async () => {
    const gid = await groupWith([A])
    const inv = await createGroupInvite(gid)
    const parsed = parseGroupInviteCode(inv.code)!

    // 申请人 B 扫码提交 1040
    await useIdentity(B)
    const req = await requestGroupJoin(parsed)
    expect(req.status).toBe('sent')
    const reqEv = published.find(e => e.kind === EVENT_KIND.GROUP_JOIN_REQUEST)!
    expect(reqEv).toBeTruthy()
    expect(firstTag(reqEv.tags, TAGS.recipient)).toBe(A.edPubHex)
    expect(firstTag(reqEv.tags, TAGS.group)).toBe(gid)
    expect(reqEv.content.includes('"token"')).toBe(false) // 已加密给审批人

    // 群主收到并进入待审；重复投递幂等
    await useIdentity(A)
    expect(await receiveGroupJoinRequest(reqEv)).toBe(true)
    expect(await receiveGroupJoinRequest(reqEv)).toBe(false)
    const pending = await listPendingGroupJoins(gid)
    expect(pending.map(p => p.from)).toEqual([B.edPubHex])

    // 群主批准：本地加成员 + 发 1041（加密给申请人）
    published = []
    const dec = await decideGroupJoin(gid, B.edPubHex, true)
    expect(dec.approved).toBe(true)
    expect((await db.getGroup(gid))!.members.some(m => m.pubkey === B.edPubHex)).toBe(true)
    expect(await listPendingGroupJoins(gid)).toEqual([])
    const decEv = published.find(e => e.kind === EVENT_KIND.GROUP_JOIN_DECIDE)!
    expect(decEv).toBeTruthy()
    expect(firstTag(decEv.tags, TAGS.recipient)).toBe(B.edPubHex)

    // 申请人收到 1041：建群记录，拿到群钥；重复投递幂等
    // （同一测试库切身份，先清掉群主端的群记录，模拟申请人设备上尚无该群）
    await db.delGroup(gid)
    await useIdentity(B)
    expect(await receiveGroupJoinDecide(decEv)).toBe(true)
    const joined = await db.getGroup(gid)
    expect(joined?.key).toBeTruthy()
    expect(joined?.members.some(m => m.pubkey === B.edPubHex)).toBe(true)
    expect(await receiveGroupJoinDecide(decEv)).toBe(false)

    // 拒绝分支：不建群
    const gid2 = await groupWith([A])
    await useIdentity(A)
    published = []
    const inv2 = await createGroupInvite(gid2)
    await useIdentity(C)
    await requestGroupJoin(parseGroupInviteCode(inv2.code)!)
    const req2 = published.find(e => e.kind === EVENT_KIND.GROUP_JOIN_REQUEST)!
    await useIdentity(A)
    expect(await receiveGroupJoinRequest(req2)).toBe(true)
    published = []
    const rej = await decideGroupJoin(gid2, C.edPubHex, false)
    expect(rej.approved).toBe(false)
    const rejEv = published.find(e => e.kind === EVENT_KIND.GROUP_JOIN_DECIDE)!
    await db.delGroup(gid2) // 模拟申请人 C 设备上尚无该群
    await useIdentity(C)
    expect(await receiveGroupJoinDecide(rejEv)).toBe(true)
    expect(await db.getGroup(gid2)).toBeUndefined()
  })

  it('踢人越权：普通成员不能踢群主/管理员，即使 invitedBy 是自己', async () => {
    const gid = 'g-kick-admin'
    await db.putGroup({
      id: gid, key: makeGroupKey(), keyVersion: 1, createdAt: 1,
      owner: A.edPubHex, admins: [C.edPubHex],
      members: [
        { pubkey: A.edPubHex, invitedBy: A.edPubHex },
        { pubkey: B.edPubHex, invitedBy: A.edPubHex },
        { pubkey: C.edPubHex, invitedBy: B.edPubHex },
        { pubkey: D.edPubHex, invitedBy: B.edPubHex }
      ]
    } as any)
    await useIdentity(B)
    expect(await kickFromGroup(gid, C.edPubHex)).toBe(false) // 管理员，即使 invitedBy=B
    expect(await kickFromGroup(gid, A.edPubHex)).toBe(false) // 群主
    expect(await kickFromGroup(gid, D.edPubHex)).toBe(true)  // 自己拉的普通成员可以踢
    expect((await db.getGroup(gid))!.members.some(m => m.pubkey === D.edPubHex)).toBe(false)
  })
})
