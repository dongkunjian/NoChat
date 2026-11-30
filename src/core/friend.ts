// 加好友服务：面对面扫码 + 远程口令。核心是交换「签名名片」——名片含身份公钥+加密公钥，私钥签名防篡改。
import { getIdentity } from './db'
import { buildSignedEvent, profileCanonical } from './events'
import { sign, verify } from './crypto'
import type { Profile } from './types'

// 一张可交换的名片：公开信息 + 签名。二维码/口令里装的就是它。
export interface ContactCard {
  p: Profile     // 含 pubkey, xpub, 昵称等
  ts: number
}
export function cardPayload(c: ContactCard): string { return JSON.stringify(c) }

export async function makeMyCard(displayName: string): Promise<ContactCard> {
  const id = await getIdentity()
  if (!id) throw new Error('no identity')
  const profile: Profile = {
    pubkey: id.edPubHex, xpub: id.xPubHex,
    displayName, realName: '', avatar: '', bio: '',
    sig: '', updatedAt: Date.now()
  }
  profile.sig = await sign(id.edSeedHex, profileCanonical(profile))
  return { p: profile, ts: Date.now() }
}

// 解析对方名片，验签通过才算有效身份
export async function parseCard(json: string): Promise<Profile> {
  const card: ContactCard = JSON.parse(json)
  if (!card?.p?.pubkey || !card?.p?.xpub) throw new Error('invalid card')
  const ok = await verify(card.p.pubkey, card.p.sig, profileCanonical(card.p))
  if (!ok) throw new Error('card signature invalid — possible tampering')
  return card.p
}

// 动态码：当场生成 6 位数字，短时有效，一次性。用于远程电话确认防掉包。
export function makeDynamicCode(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000
  return String(n).padStart(6, '0')
}
