// 群角色（群主 / 管理员）本地真源 + GROUP_META(1043) 同步。
// 规格：docs/dev-spec/03-协议与数据模型.md §5.1/§5.2/§5.5/§5.6。
// 角色字段随 Group 记录存 IndexedDB（db.ts 的 groups store），绝不写 localStorage。
// ⚠ 本模块不修改 types.ts / db.ts（其它任务并行修改）：用本地扩展接口 + 结构兼容写入，
//   老群缺字段时按 §5.6 迁移：owner = members[0].pubkey，admins = []，metaRev = 0。
import { EVENT_KIND, PROTOCOL_VERSION, TAGS, firstTag, type Group, type Member, type WireEvent } from './types'
import { getGroup, putGroup, getIdentity } from './db'
import { buildSignedEvent } from './events'
import { relay } from './relay'
import { syncGroupPut } from './sync'

type RoleValue = 'owner' | 'admin' | 'member'
interface RoleMember extends Member { role?: RoleValue; joinedAt?: number; groupNick?: string }
interface GroupWithRoles extends Group {
  owner?: string
  admins?: string[]
  joinPolicy?: 'confirm' | 'open'
  metaRev?: number
  /** 本地记录上一条 GROUP_META 的 created_at（秒），只用于同 rev 冲突裁决（§5.6）。 */
  metaCreatedAtSec?: number
}

export interface GroupRoles {
  groupId: string
  owner: string
  admins: string[]
  rev: number
  /** 我在本群的角色文案（画布术语：群主 / 管理员 / 成员） */
  myRoleLabel: '群主' | '管理员' | '成员'
  isOwner: boolean
  isAdmin: boolean
}

export interface GroupRoleChange {
  groupId: string
  rev: number
  owner: string
  admins: string[]
  /** 已把事件写进至少一条在线转话站；false = 本机已落库但转话站没连上（不谎报成功） */
  published: boolean
}

export interface GroupMetaBody {
  g: string
  rev: number
  owner: string
  admins: string[]
  joinPolicy: 'confirm' | 'open'
  name: string
  announcement: string
  by: string
  ts: number
}

const MAX_ADMINS = 5

/** 群成员角色 → 画布中文文案（术语铁律：群主 / 管理员，不造别的叫法）。 */
export function roleLabel(role: RoleValue): '群主' | '管理员' | '成员' {
  return role === 'owner' ? '群主' : role === 'admin' ? '管理员' : '成员'
}

function memberPubs(g: GroupWithRoles): string[] {
  return (g.members || []).map(m => m.pubkey)
}

/** 从 IndexedDB 的 Group 记录推导角色；老群按 §5.6 迁移（不写库，写入发生在变更时）。 */
function derive(g: GroupWithRoles) {
  const members = (g.members || []) as RoleMember[]
  const pubs = members.map(m => m.pubkey)
  const owner = g.owner && pubs.includes(g.owner)
    ? g.owner
    : members.find(m => m.role === 'owner')?.pubkey || pubs[0] || ''
  const admins = Array.from(new Set([
    ...(g.admins || []),
    ...members.filter(m => m.role === 'admin').map(m => m.pubkey)
  ])).filter(p => p && p !== owner && pubs.includes(p)).slice(0, MAX_ADMINS)
  return { owner, admins, rev: g.metaRev || 0 }
}

/** 读群角色（唯一读入口）；myPub 省略时取本机身份。 */
export async function getGroupRoles(groupId: string, myPub?: string): Promise<GroupRoles> {
  const g = await getGroup(groupId) as GroupWithRoles | undefined
  if (!g) throw new Error('群不存在')
  const { owner, admins, rev } = derive(g)
  const pub = myPub || (await getIdentity())?.edPubHex || ''
  const role: RoleValue = pub && pub === owner ? 'owner' : (pub && admins.includes(pub) ? 'admin' : 'member')
  return {
    groupId, owner, admins, rev,
    myRoleLabel: roleLabel(role),
    isOwner: role === 'owner',
    isAdmin: role === 'admin'
  }
}

export async function isGroupOwner(groupId: string, pub: string): Promise<boolean> {
  return (await getGroupRoles(groupId, pub)).isOwner
}

export async function isGroupAdmin(groupId: string, pub: string): Promise<boolean> {
  const r = await getGroupRoles(groupId, pub)
  return r.isOwner || r.isAdmin
}

/** 把角色写回 Group 记录（IndexedDB），并同步给本机其他端（op:'group' put）。 */
async function persistRoles(g: GroupWithRoles, owner: string, admins: string[], rev: number, createdAtSec?: number) {
  const members: RoleMember[] = ((g.members || []) as RoleMember[]).map(m => {
    const next: RoleMember = { ...m }
    if (m.pubkey === owner) next.role = 'owner'
    else if (admins.includes(m.pubkey)) next.role = 'admin'
    else next.role = 'member'
    return next
  })
  const updated: GroupWithRoles = {
    ...g, owner, admins, metaRev: rev, members,
    metaCreatedAtSec: createdAtSec ?? g.metaCreatedAtSec,
    joinPolicy: g.joinPolicy || 'confirm'
  }
  await putGroup(updated)
  syncGroupPut(updated)
  return updated
}

/** GROUP_META 标签：g=群 id、v=协议版本、r=rev（03 §5.6；r 是群元数据版本域）。 */
function metaTags(groupId: string, rev: number): string[][] {
  return [[TAGS.group, groupId], [TAGS.version, PROTOCOL_VERSION], [TAGS.role, String(rev)]]
}

async function publishMeta(body: GroupMetaBody): Promise<{ event: WireEvent; published: boolean }> {
  const id = await getIdentity()
  if (!id) throw new Error('没有身份')
  const event = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.GROUP_META,
    metaTags(body.g, body.rev), JSON.stringify(body))
  // 与 chat.ts 一致：走 relay 现有 API。离线时本机变更仍有效，只是不谎报「已同步」。
  const published = relay.publish(event)
  return { event, published }
}

/** 变更入口：仅群主本人可发起；所有写操作先落 IndexedDB，再构造并发布 GROUP_META。 */
async function changeRoles(groupId: string, mutate: (cur: { owner: string; admins: string[]; rev: number }, myPub: string) => { owner: string; admins: string[] }): Promise<GroupRoleChange> {
  const id = await getIdentity()
  if (!id) throw new Error('没有身份')
  const g = await getGroup(groupId) as GroupWithRoles | undefined
  if (!g) throw new Error('群不存在')
  const cur = derive(g)
  if (!cur.owner || cur.owner !== id.edPubHex) throw new Error('只有群主能调整群角色')
  const next = mutate(cur, id.edPubHex)
  if (!next.owner || !memberPubs(g).includes(next.owner)) throw new Error('新群主必须是群成员')
  const admins = Array.from(new Set(next.admins)).filter(p => p && p !== next.owner && memberPubs(g).includes(p)).slice(0, MAX_ADMINS)
  const rev = cur.rev + 1
  const body: GroupMetaBody = {
    g: groupId, rev, owner: next.owner, admins,
    joinPolicy: g.joinPolicy || 'confirm',
    name: typeof g.name === 'string' ? g.name : '群聊',
    announcement: typeof g.announcement === 'string' ? g.announcement : '',
    by: id.edPubHex, ts: Date.now()
  }
  const { event, published } = await publishMeta(body)
  await persistRoles(g, body.owner, body.admins, rev, event.created_at)
  return { groupId, rev, owner: body.owner, admins: body.admins, published }
}

/** 转让群主：仅当前群主，目标必须是群成员；不删任何聊天记录。 */
export async function transferOwner(groupId: string, newOwner: string): Promise<GroupRoleChange> {
  return changeRoles(groupId, (cur, myPub) => {
    if (!newOwner || newOwner === cur.owner) throw new Error('不能转让给自己')
    return { owner: newOwner, admins: cur.admins.filter(p => p !== newOwner) }
  })
}

/** 设置 / 撤销管理员：仅群主；管理员上限 5 人（03 §5.1）。 */
export async function setGroupAdmin(groupId: string, pub: string, enabled: boolean): Promise<GroupRoleChange> {
  return changeRoles(groupId, (cur, myPub) => {
    if (!pub || pub === myPub) throw new Error('不能把群主设为管理员')
    const admins = enabled ? [...cur.admins, pub] : cur.admins.filter(p => p !== pub)
    if (enabled && admins.length > MAX_ADMINS) throw new Error('管理员最多 5 人')
    return { owner: cur.owner, admins }
  })
}

/** 接收 GROUP_META：验签由 relay.accept 完成；这里做业务校验 + LWW 落库。返回是否改变了本地角色。 */
export async function receiveGroupMeta(ev: WireEvent): Promise<boolean> {
  if (ev.kind !== EVENT_KIND.GROUP_META) return false
  const gid = firstTag(ev.tags, TAGS.group)
  if (!gid) return false
  const revTag = firstTag(ev.tags, TAGS.role)
  let body: GroupMetaBody
  try { body = JSON.parse(ev.content) as GroupMetaBody } catch { return false }
  if (!body || body.g !== gid || !Number.isInteger(body.rev) || body.rev <= 0) return false
  if (revTag !== undefined && Number(revTag) !== body.rev) return false
  if (!body.by || body.by !== ev.pub) return false
  if (typeof body.owner !== 'string') return false
  const admins = Array.isArray(body.admins) ? body.admins.filter((p): p is string => typeof p === 'string') : []
  const g = await getGroup(gid) as GroupWithRoles | undefined
  if (!g) return false
  const cur = derive(g)
  // 合法性：发布者必须是当前群主或管理员（03 §5.6）。
  if (body.by !== cur.owner && !cur.admins.includes(body.by)) return false
  if (!memberPubs(g).includes(body.owner)) return false
  // 冲突：rev 大者赢；rev 相同取 created_at 早者（同事件重复投递 created_at 相等 → 忽略）。
  if (body.rev < cur.rev) return false
  if (body.rev === cur.rev && !(typeof g.metaCreatedAtSec === 'number' && ev.created_at < g.metaCreatedAtSec)) return false
  const cleanAdmins = admins.filter(p => p !== body.owner && memberPubs(g).includes(p)).slice(0, MAX_ADMINS)
  const next: GroupWithRoles = {
    ...g,
    name: typeof body.name === 'string' ? body.name : (g.name || '群聊'),
    announcement: typeof body.announcement === 'string' ? body.announcement : (g.announcement || ''),
    joinPolicy: body.joinPolicy === 'open' ? 'open' : (body.joinPolicy === 'confirm' ? 'confirm' : (g.joinPolicy || 'confirm'))
  }
  await persistRoles(next, body.owner, cleanAdmins, body.rev, ev.created_at)
  return true
}

/** 主动补拉群角色元数据（在线才查；离线时只读本地 db，绝不假装同步成功）。 */
export async function fetchGroupMeta(groupId: string, ttlMs = 8000): Promise<GroupRoles | null> {
  if (!relay.hasConnection()) return null
  const events: WireEvent[] = []
  const subId = `group-meta-${groupId}-${Date.now()}`
  const close = relay.queryOnce(
    [{ kinds: [EVENT_KIND.GROUP_META], [`#${TAGS.group}`]: [groupId], since: 0 }],
    subId,
    ev => { if (ev.kind === EVENT_KIND.GROUP_META && firstTag(ev.tags, TAGS.group) === groupId) events.push(ev) },
    ttlMs
  )
  await new Promise(r => setTimeout(r, ttlMs))
  close()
  const revOf = (ev: WireEvent) => { try { return (JSON.parse(ev.content) as GroupMetaBody).rev || 0 } catch { return 0 } }
  events.sort((a, b) => revOf(b) - revOf(a) || a.created_at - b.created_at)
  for (const ev of events) await receiveGroupMeta(ev)
  return getGroupRoles(groupId)
}
