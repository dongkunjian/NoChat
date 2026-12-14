// P2 首启动态拉取签名种子（三渠道 fallback）。
//
// 渠道：① 同源 /relay-seed.json ② jsDelivr 镜像 ③ 已连中继的 NIP-65 kind 10002 中继公告（仅认内置种子作者）
// 种子必须 Ed25519 签名；公钥内置（构建期 VITE_RELAY_SEED_PUBKEY 或本文件常量），验签失败即丢弃。
// 诚实边界：加密/验签防篡改与静态抓包，防不了运行时 Network 面板看到 WebSocket 地址。
import { getKV, setKV } from './db'
import { sha256Hex, verify } from './crypto'
import { relay } from './relay'
import { verifyEvent } from './events'
import { EVENT_KIND } from './types'
import type { WireEvent } from './types'
import { addRelay, loadRelayVault } from './relay-vault'

/** 内置种子签名公钥（hex，32B）。Lead 生成密钥后在此填入；空 = 动态种子未启用。 */
export const RELAY_SEED_PUBKEY = 'c5897ac90c0d5850b26bd486f6ff8c999411bcded537097aba9be0ac9a5b07ca'

export interface RelaySeedFile {
  v: 1
  urls: string[]
  ts: number
  sig: string
}

const APPLIED_KEY = 'relay-seed-applied'
const JSDELIVR_URL = 'https://cdn.jsdelivr.net/gh/mynochat/NoChat@gh-pages/relay-seed.json'

function seedCanonical(seed: Pick<RelaySeedFile, 'v' | 'urls' | 'ts'>): string {
  return JSON.stringify([seed.v, seed.urls, seed.ts])
}

/** 校验种子签名；pubkey 为空或签名不符返回 false。 */
export async function verifyRelaySeed(seed: RelaySeedFile, pubkey = RELAY_SEED_PUBKEY): Promise<boolean> {
  if (!pubkey || !seed || seed.v !== 1 || !Array.isArray(seed.urls) || typeof seed.ts !== 'number' || !seed.sig) return false
  try { return await verify(pubkey, seed.sig, seedCanonical(seed)) } catch { return false }
}

function validUrls(list: unknown): string[] {
  if (!Array.isArray(list)) return []
  const out: string[] = []
  for (const u of list) {
    if (typeof u !== 'string') continue
    const s = u.trim()
    if (!/^wss:\/\/[^\s]+$/i.test(s)) continue
    if (!out.includes(s)) out.push(s)
  }
  return out.slice(0, 200)
}

async function fetchJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url, { cache: 'no-store' })
    if (!res.ok) return null
    return await res.json()
  } catch { return null }
}

/** 渠道 ③：已连中继上，由内置种子作者签名的 NIP-65 kind 10002 中继公告。 */
async function fetchFromNip65(): Promise<string[] | null> {
  if (!RELAY_SEED_PUBKEY) return null
  return new Promise(resolve => {
    let done = false
    const finish = (v: string[] | null) => { if (!done) { done = true; resolve(v) } }
    const off = relay.queryOnce(
      [{ kinds: [10002], authors: [RELAY_SEED_PUBKEY], limit: 1 }],
      'relay-seed-nip65',
      (ev: WireEvent) => {
        if (ev.kind !== EVENT_KIND.PROFILE + 0 && ev.kind !== 10002) return
        void (async () => {
          if (!(await verifyEvent(ev))) return
          if (ev.pub !== RELAY_SEED_PUBKEY) return
          const urls = validUrls(ev.tags.filter(t => t[0] === 'r').map(t => t[1]))
          finish(urls.length ? urls : null)
        })()
      },
      3000
    )
    setTimeout(() => { off(); finish(null) }, 3500)
  })
}

export type SeedBootstrapResult =
  | { ok: true; source: 'origin' | 'jsdelivr' | 'nip65'; added: number; total: number }
  | { ok: false; reason: 'not-configured' | 'no-source' | 'invalid' }

/** 首启动态拉取并合并种子；幂等（同 ts+urls 只应用一次）。 */
export async function bootstrapRelaySeed(): Promise<SeedBootstrapResult> {
  if (!RELAY_SEED_PUBKEY) return { ok: false, reason: 'not-configured' }

  let urls: string[] = []
  let source: 'origin' | 'jsdelivr' | 'nip65' = 'origin'

  const originSeed = await fetchJson('./relay-seed.json') as RelaySeedFile | null
  if (originSeed && await verifyRelaySeed(originSeed)) {
    urls = validUrls(originSeed.urls)
  }
  if (!urls.length) {
    const mirror = await fetchJson(JSDELIVR_URL) as RelaySeedFile | null
    if (mirror && await verifyRelaySeed(mirror)) { urls = validUrls(mirror.urls); source = 'jsdelivr' }
  }
  if (!urls.length) {
    const nip = await fetchFromNip65()
    if (nip) { urls = nip; source = 'nip65' }
  }
  if (!urls.length) return { ok: false, reason: 'no-source' }

  const fingerprint = (await sha256Hex(urls.join('|'))).slice(0, 32)
  if (await getKV<string>(APPLIED_KEY) === fingerprint) {
    const total = (await loadRelayVault()).filter(r => r.enabled).length
    return { ok: true, source, added: 0, total }
  }

  let added = 0
  for (const u of urls) if (await addRelay(u)) added++
  await setKV(APPLIED_KEY, fingerprint)
  const total = (await loadRelayVault()).filter(r => r.enabled).length
  return { ok: true, source, added, total }
}
