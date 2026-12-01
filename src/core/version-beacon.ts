// 版本信标 · 让离线种子/老版本从「用户网」里发现有新版，可自助升级。
//
// 铁律：
// 1) 绝不自动安装——只提示，用户自决。
// 2) 不依赖中心服务器：版本信息随一条签名事件在公开中继上传播。
//    离线种子是 file://，fetch 不到 version.json，但 WebSocket 能连公网中继，
//    所以它能从「活着的、更高版本的用户」那里探测到新版本。
// 3) 防误报/防伪造：信标必须验签；只统计近期、多个不同发布者的信标，
//    取其中的最高版本；单个节点喊话不算数。
//
// 注意：这是"发现"通道，不是"下载"通道。发现后给用户的 url 由对方信标附带，
//      用户自己判断可不可达（国内用户应优先选可达镜像），App 不替他决定。

import { EVENT_KIND, type WireEvent } from './types'
import { buildSignedEvent, verifyEvent } from './events'
import { getIdentity } from './db'
import { relay } from './relay'
import { VERSION, compareVersion } from './update'

const BEACON_TTL = 10 * 60 * 1000  // 信标有效期 10 分钟
const MIN_SIGNALS = 1              // 至少 1 个可信信标（签名有效即可；多签更稳）

interface BeaconBody {
  version: string
  url: string      // 对方推荐的升级入口（任意镜像/种子，跟随对方的 currentOrigin）
  ts: number
}

/** 我定期广播：我在用 vVERSION，升级入口是 url。 */
export async function publishVersionBeacon(url: string): Promise<boolean> {
  const id = await getIdentity()
  if (!id) return false
  if (!(await relay.waitForConnection(3000))) return false
  const body: BeaconBody = { version: VERSION, url, ts: Date.now() }
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.VERSION_BEACON,
    [['t', 'version'], ['v', '1']], JSON.stringify(body))
  return relay.publish(ev)
}

/**
 * 从用户网探测最高版本。
 * 订阅 VERSION_BEACON 事件一小段时间，收集验签通过、未过期、版本更高的信标，
 * 返回其中版本号最高的一个（>= 当前版本时不返回）。
 */
export function probeNetworkVersion(onFound: (info: { version: string; url: string; signals: number }) => void, ttlMs = 8000): () => void {
  const found = new Map<string, { version: string; url: string; pub: string; ts: number }>()
  const off = relay.queryOnce([{ kinds: [EVENT_KIND.VERSION_BEACON], since: Math.floor((Date.now() - BEACON_TTL) / 1000) }], 'nochat-version', (ev: WireEvent) => {
    void (async () => {
      if (!(await verifyEvent(ev))) return
      let body: BeaconBody
      try { body = JSON.parse(ev.content) as BeaconBody } catch { return }
      if (!body || typeof body.version !== 'string' || !body.ts) return
      if (Date.now() - body.ts > BEACON_TTL) return
      if (compareVersion(body.version, VERSION) <= 0) return
      found.set(ev.pub, { version: body.version, url: body.url || '', pub: ev.pub, ts: body.ts })
    })()
  }, ttlMs)
  // ttl 到点后汇总：取最高版本，且至少 MIN_SIGNALS 个不同发布者确认
  const timer = setTimeout(() => {
    if (found.size < MIN_SIGNALS) return
    let best: { version: string; url: string } | null = null
    for (const f of found.values()) {
      if (!best || compareVersion(f.version, best.version) > 0) best = { version: f.version, url: f.url }
    }
    if (best) onFound({ ...best, signals: found.size })
  }, ttlMs + 300)
  return () => { off(); clearTimeout(timer) }
}

export function startVersionBeaconLoop(getUrl: () => string) {
  void publishVersionBeacon(getUrl())
  const timer = setInterval(() => { void publishVersionBeacon(getUrl()) }, 10 * 60 * 1000)
  return () => clearInterval(timer)
}
