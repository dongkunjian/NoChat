// 共同好友（阶段 1）：只在线上传输逐好友 HMAC 指纹，通讯录明文不出本机。
// 指纹口径：HMAC-SHA256(sharedKey, nonce + ':' + pubkey) 前 8 字节 → 16 字符小写 hex。
import { deriveSharedKey, toHex } from './crypto'
import { getIdentity, getKV, listContacts, listRequests, setKV } from './db'
import type { Contact } from './types'

const FINGERPRINT_CHARS = 16
const MAX_FRIENDS = 500
const DIGEST_MAX_CHARS = MAX_FRIENDS * FINGERPRINT_CHARS
const enc = new TextEncoder()

async function hmacKey(xSeedHex: string, peerXPubHex: string): Promise<CryptoKey> {
  const shared = await deriveSharedKey(xSeedHex, peerXPubHex)
  return crypto.subtle.importKey('raw', shared as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
}

/** 通讯录按 pubkey 字典序排序后取前 500，保证双方截断集合一致。 */
async function localPubkeys(): Promise<string[]> {
  const contacts = await listContacts()
  const seen = new Set<string>()
  return contacts
    .map(c => String(c.pubkey || '').trim())
    .filter(p => p && !seen.has(p.toLowerCase()) && !!seen.add(p.toLowerCase()))
    .sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0)
    .slice(0, MAX_FRIENDS)
}

async function fingerprint(key: CryptoKey, nonce: string, pubkey: string): Promise<string> {
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(`${nonce}:${pubkey.toLowerCase()}`))
  return toHex(new Uint8Array(mac).slice(0, 8))
}

/** 生成我的通讯录指纹串：每个好友 16 字符 hex，按 pubkey 字典序拼接。 */
export async function buildDigest(
  xSeedHex: string,
  peerXPubHex: string,
  nonce: string
): Promise<string> {
  const key = await hmacKey(xSeedHex, peerXPubHex)
  const pubs = await localPubkeys()
  let digest = ''
  for (const pub of pubs) digest += await fingerprint(key, nonce, pub)
  return digest
}

function validDigest(digest: string): boolean {
  return typeof digest === 'string'
    && digest.length > 0
    && digest.length <= DIGEST_MAX_CHARS
    && digest.length % FINGERPRINT_CHARS === 0
    && /^[0-9a-fA-F]+$/.test(digest)
}

async function peerEdPub(peerXPubHex: string, contacts: Contact[]): Promise<string> {
  const xpub = String(peerXPubHex || '').toLowerCase()
  if (!xpub) return ''
  const hit = contacts.find(c => String(c.profile?.xpub || '').toLowerCase() === xpub)
  if (hit?.pubkey) return hit.pubkey
  try {
    const req = (await listRequests()).find(r => String(r.card?.xpub || '').toLowerCase() === xpub)
    return req?.pub || req?.card?.pubkey || ''
  } catch { return '' }
}

/** 本地比对：返回共同好友的 edPub 列表；任何异常/脏数据都按「没有共同好友」处理。 */
export async function matchDigest(
  xSeedHex: string,
  peerXPubHex: string,
  digest: string,
  nonce: string
): Promise<string[]> {
  try {
    if (!validDigest(digest)) return []
    const key = await hmacKey(xSeedHex, peerXPubHex)
    const contacts = await listContacts()
    const sorted = Array.from(new Map(
      contacts.map(c => [String(c.pubkey || '').toLowerCase(), c] as const)
    ).entries())
      .filter(([pub]) => !!pub)
      .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .slice(0, MAX_FRIENDS)

    let selfPub = ''
    try { selfPub = String((await getIdentity())?.edPubHex || '').toLowerCase() } catch { selfPub = '' }
    const otherPub = String(await peerEdPub(peerXPubHex, contacts) || '').toLowerCase()
    const excluded = new Set([selfPub, otherPub].filter(Boolean))

    const byFingerprint = new Map<string, string>()
    for (const [pub] of sorted) {
      if (excluded.has(pub)) continue
      const fp = await fingerprint(key, nonce, pub)
      if (!byFingerprint.has(fp)) byFingerprint.set(fp, pub)
    }

    const result: string[] = []
    const seen = new Set<string>()
    const normalized = digest.toLowerCase()
    for (let i = 0; i < normalized.length; i += FINGERPRINT_CHARS) {
      const pub = byFingerprint.get(normalized.slice(i, i + FINGERPRINT_CHARS))
      if (pub && !seen.has(pub)) { seen.add(pub); result.push(pub) }
    }
    return result
  } catch { return [] }
}

/** 16 随机字节 → 32 字符 hex。 */
export function newNonce(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(16)))
}

/** kv: mutual:<peerEdPub> = string[]；只存 pubkey。 */
export async function saveMutualPubkeys(peerPub: string, pubs: string[]): Promise<void> {
  if (!peerPub) return
  const seen = new Set<string>()
  const cleaned = (Array.isArray(pubs) ? pubs : [])
    .filter((p): p is string => typeof p === 'string' && !!p.trim())
    .map(p => p.trim())
    .filter(p => !seen.has(p) && !!seen.add(p))
  await setKV(`mutual:${peerPub}`, cleaned)
}

export async function loadMutualPubkeys(peerPub: string): Promise<string[]> {
  try {
    if (!peerPub) return []
    const raw = await getKV<unknown>(`mutual:${peerPub}`)
    if (!Array.isArray(raw)) return []
    const seen = new Set<string>()
    return raw.filter((p): p is string => typeof p === 'string' && !!p.trim())
      .map(p => p.trim())
      .filter(p => !seen.has(p) && !!seen.add(p))
  } catch { return [] }
}

export async function clearMutualPubkeys(peerPub: string): Promise<void> {
  try { if (peerPub) await setKV(`mutual:${peerPub}`, []) } catch { /* 清理失败不影响主流程 */ }
}

/** 一次性 nonce：已用过返回 false，否则标记并返回 true。异常按失败处理，避免重放。 */
export async function consumeNonce(nonce: string): Promise<boolean> {
  try {
    if (typeof nonce !== 'string' || !nonce) return false
    const key = `mutual-nonce:${nonce}`
    if (await getKV(key) !== undefined) return false
    await setKV(key, 1)
    return true
  } catch { return false }
}