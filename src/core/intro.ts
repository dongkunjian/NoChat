// 好友介绍（阶段 2）：介绍人 B 把被介绍人 A 的签名名片加密发给 C。
// 硬校验：B 必须同时认识 A 和 C；C 只接收自己好友发来的介绍；名片必须验签。
// 介绍卡不进聊天消息表，只存 kv 收件箱。
import { getContact, getIdentity, getKV, setKV } from './db'
import { decryptFrom, encryptFor } from './crypto'
import { buildSignedEvent } from './events'
import { parseCard } from './friend'
import { mySignedCard } from './friend-request'
import { EVENT_KIND } from './types'
import type { Profile, WireEvent } from './types'
import { relay } from './relay'

export const INTROS_KEY = 'intros'
export const INTRO_MAX_NOTE = 60
export const INTRO_INBOX_MAX = 50
const INTRO_HELLO_SENT_KEY = 'intro-hello-sent'

/** 收到的一张介绍卡（已验签）。by/target 都是签名名片，pub 是介绍人身份。 */
export interface Intro {
  id: string          // 事件 id，用于去重/移除
  by: Profile         // 介绍人名片
  target: Profile     // 被介绍人名片
  note: string
  ts: number
}

interface IntroPayload {
  v: '1'
  by: Profile
  target: Profile
  note?: string
  ts: number
}

function noteOf(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().slice(0, INTRO_MAX_NOTE) : ''
}

export async function listIntros(): Promise<Intro[]> {
  const raw = await getKV<unknown>(INTROS_KEY)
  if (!Array.isArray(raw)) return []
  return raw.filter((x): x is Intro => !!x && typeof x === 'object'
    && typeof (x as Intro).id === 'string'
    && !!(x as Intro).by?.pubkey && !!(x as Intro).target?.pubkey)
    .sort((a, b) => b.ts - a.ts)
}

async function saveIntros(list: Intro[]): Promise<void> {
  // 只保留最近 50 张，防收件箱无限增长。
  await setKV(INTROS_KEY, list.sort((a, b) => b.ts - a.ts).slice(0, INTRO_INBOX_MAX))
}

/** B 把 target(A) 介绍给 toPub(C)。成功返回 true；介绍人不认识任一方则返回 false。 */
export async function sendIntro(target: Profile, toPub: string, note = ''): Promise<boolean> {
  const id = await getIdentity()
  if (!id || !target?.pubkey || !target?.xpub || !toPub) return false
  if (target.pubkey === id.edPubHex || toPub === id.edPubHex) return false
  const to = await getContact(toPub)
  const targetContact = await getContact(target.pubkey)
  // 硬校验：介绍人必须同时认识双方。
  if (!to?.profile?.xpub || !targetContact) return false

  // 被介绍人的名片必须是本人签名，不能是本地随便拼的。
  let signedTarget: Profile
  try {
    signedTarget = await parseCard(JSON.stringify({ p: target, ts: Date.now() }))
  } catch { return false }
  if (signedTarget.pubkey !== target.pubkey) return false

  const payload: IntroPayload = {
    v: '1',
    by: await mySignedCard(),
    target: signedTarget,
    note: noteOf(note),
    ts: Date.now()
  }
  const content = await encryptFor(to.profile.xpub, JSON.stringify(payload))
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.INTRO,
    [['p', toPub], ['v', '1']], content)
  return relay.publish(ev)
}

/** C 收到介绍：只认自己通讯录里的人发来的卡；介绍人和被介绍人名片都要验签。 */
export async function receiveIntro(ev: WireEvent): Promise<boolean> {
  const id = await getIdentity()
  if (!id || ev.pub === id.edPubHex) return false
  if (!await getContact(ev.pub)) return false // 介绍人必须是我好友，否则丢弃
  try {
    const payload: IntroPayload = JSON.parse(await decryptFrom(id.xSeedHex, ev.content))
    if (payload?.v !== '1') return false
    const by = await parseCard(JSON.stringify({ p: payload.by, ts: ev.created_at * 1000 }))
    const target = await parseCard(JSON.stringify({ p: payload.target, ts: payload.ts }))
    if (by.pubkey !== ev.pub) return false // 介绍人身份必须等于签名者
    if (target.pubkey === id.edPubHex || target.pubkey === by.pubkey) return false
    const intro: Intro = { id: ev.id, by, target, note: noteOf(payload.note), ts: ev.created_at * 1000 }
    const old = await listIntros()
    if (old.some(x => x.id === intro.id)) return true // 幂等
    await saveIntros([intro, ...old])
    return true
  } catch { return false }
}

/** 从介绍收件箱移除一张（点「先不理」/ 忽略全部）。 */
export async function removeIntro(id: string): Promise<void> {
  await saveIntros((await listIntros()).filter(x => x.id !== id))
}

export async function clearIntros(): Promise<void> {
  await setKV(INTROS_KEY, [])
}

/** 给 UI 生成招呼预填文案用的介绍人名字。 */
export function introByLine(intro: Intro): string {
  return intro.by.displayName || intro.by.pubkey
}

/** 介绍招呼已发出：只记本地，防止重复点「打个招呼」。 */
export async function markIntroHelloSent(pub: string): Promise<void> {
  if (!pub) return
  const list = (await getKV<string[]>(INTRO_HELLO_SENT_KEY)) || []
  if (!list.includes(pub)) await setKV(INTRO_HELLO_SENT_KEY, [...list, pub])
}
export async function hasIntroHelloSent(pub: string): Promise<boolean> {
  const list = (await getKV<string[]>(INTRO_HELLO_SENT_KEY)) || []
  return list.includes(pub)
}
