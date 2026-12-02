// 事件层：把消息封装成 Nostr 风格签名事件。中继只见密文与路由标签，看不到内容。
import { EVENT_KIND, PROTOCOL_VERSION, type WireEvent, type Profile } from './types'
import { sign, verify, toHex, fromHex } from './crypto'

export interface MessageBody {
  v: string
  type: 'text' | 'voice' | 'image' | 'emoji' | 'file' | 'group-key'
  text?: string
  media?: { mime: string; dataUrl: string; durationMs?: number; fileName?: string }
  clientId: string
  seq?: number        // 会话内递增序号，接收端据此防重放/乱序（老消息无此字段）
  groupId?: string   // group-key 分发的群 id
  key?: string       // group-key 分发的新群钥匙
  keyVersion?: number // 群钥匙版本号，递增防重放
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return toHex(buf)
}

export async function buildSignedEvent(
  edSeedHex: string,
  edPubHex: string,
  kind: number,
  tags: string[][],
  content: string
): Promise<WireEvent> {
  const created_at = Math.floor(Date.now() / 1000)
  const base = JSON.stringify([0, edPubHex, created_at, kind, tags, content])
  const id = await sha256Hex(base)
  const sig = await sign(edSeedHex, id)
  return { id, pub: edPubHex, created_at, kind, tags, content, sig }
}

export async function verifyEvent(ev: WireEvent): Promise<boolean> {
  const base = JSON.stringify([0, ev.pub, ev.created_at, ev.kind, ev.tags, ev.content])
  const id = await sha256Hex(base)
  if (id !== ev.id) return false
  return verify(ev.pub, ev.sig, ev.id)
}

// 路由标签
export function dmTags(toPub: string): string[][] {
  return [['p', toPub], ['v', PROTOCOL_VERSION]]
}
export function groupTags(groupId: string): string[][] {
  return [['g', groupId], ['v', PROTOCOL_VERSION]]
}

export function bodyToJson(body: MessageBody): string { return JSON.stringify(body) }
export function jsonToBody(s: string): MessageBody {
  const b = JSON.parse(s)
  if (b?.v !== PROTOCOL_VERSION) throw new Error('incompatible message version')
  return b
}

// 资料签名包：content = JSON(profile without sig)，sig 覆盖它
export function profileCanonical(p: Omit<Profile, 'sig'>): string {
  return JSON.stringify([p.pubkey, p.xpub, p.displayName, p.realName, p.avatar, p.bio, p.updatedAt])
}
