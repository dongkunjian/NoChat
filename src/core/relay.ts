// 中继客户端：连接 Nostr 风格 WebSocket 中继，发布/订阅签名事件。
// 中继只看到密文与路由标签；本客户端负责验签、解密。中继可替换、可多开、断线重连。
//
// 抗封铁律（老板原始要求）：中继是「可替换的搬运工」，不是中心。
// - 并发连接全部启用的中继，任一活着就能收发；publish 向所有在线中继广播。
// - 每条连接独立记录健康度与退避，单条抖动不拖垮其他。
// - 没有「主中继」概念：任何一条断了，其余照常工作，这就是「人人都是服务器」。
import type { WireEvent, RelayConfig } from './types'
import { verifyEvent } from './events'

type Handler = (ev: WireEvent) => void

/** 单条中继连接的健康度（给 UI 展示「部分在线」用） */
export interface RelayHealth {
  url: string
  state: 'connected' | 'connecting' | 'offline'
  lastErrorTs: number
  reconnectCount: number
}

/** 连接状态汇总：全在线 / 部分在线 / 连接中 / 全断 */
export type RelayStatus = 'connected' | 'partial' | 'connecting' | 'offline'

// 指数退避：5s → 10s → 20s → 40s → 60s 封顶，避免抖动时反复重连刷屏
const BACKOFF_MS = [5000, 10000, 20000, 40000, 60000]

export class RelayClient {
  private sockets = new Map<string, WebSocket>()
  private handlers = new Set<Handler>()
  private myPub = ''
  private authors: string[] = []
  private relays: RelayConfig[] = []
  private since = 0
  private health = new Map<string, RelayHealth>()
  private backoff = new Map<string, number>()
  private reconnectTimers = new Map<string, ReturnType<typeof setTimeout>>()
  private disposed = false

  configure(myPub: string, relays: RelayConfig[], authors: string[] = []) {
    this.myPub = myPub
    this.authors = authors
    this.relays = relays.filter(r => r.enabled)
    this.since = Math.floor(Date.now() / 1000) - 60 * 60 * 24 * 7
  }

  onEvent(h: Handler) { this.handlers.add(h); return () => this.handlers.delete(h) }

  connect() {
    this.disposed = false
    for (const r of this.relays) this.connectOne(r)
  }

  private connectOne(r: RelayConfig) {
    if (this.sockets.has(r.url)) return
    // 登记健康度（首次为连接中）
    if (!this.health.has(r.url)) this.health.set(r.url, { url: r.url, state: 'connecting', lastErrorTs: 0, reconnectCount: 0 })
    else this.health.get(r.url)!.state = 'connecting'
    try {
      const ws = new WebSocket(r.url)
      ws.onopen = () => {
        const h = this.health.get(r.url)
        if (h) { h.state = 'connected'; h.lastErrorTs = 0 }
        this.backoff.set(r.url, 0) // 连上后重置退避
        const filters: any[] = [
          { '#p': [this.myPub], since: this.since },
          { kinds: [1002], since: this.since }
        ]
        if (this.authors.length) filters.push({ authors: this.authors, kinds: [1003], since: this.since })
        ws.send(JSON.stringify(['REQ', 'nochat-sub', ...filters]))
      }
      ws.onmessage = (m) => {
        try {
          const arr = JSON.parse(m.data)
          if (Array.isArray(arr) && arr[0] === 'EVENT' && arr[2]) this.accept(arr[2] as WireEvent)
        } catch { /* ignore malformed */ }
      }
      ws.onclose = () => {
        this.sockets.delete(r.url)
        const h = this.health.get(r.url)
        if (h) { h.state = 'offline'; h.lastErrorTs = Date.now() }
        if (this.disposed || !this.relays.some(x => x.url === r.url && x.enabled)) return
        // 指数退避重连
        const step = Math.min(this.backoff.get(r.url) || 0, BACKOFF_MS.length - 1)
        const delay = BACKOFF_MS[step]
        this.backoff.set(r.url, step + 1)
        if (h) h.reconnectCount++
        const timer = setTimeout(() => { this.reconnectTimers.delete(r.url); this.connectOne(r) }, delay)
        this.reconnectTimers.set(r.url, timer)
      }
      ws.onerror = () => {
        const h = this.health.get(r.url)
        if (h) h.lastErrorTs = Date.now()
        // 单中继失败不影响其他；onclose 会负责重连
      }
      this.sockets.set(r.url, ws)
    } catch {
      const h = this.health.get(r.url)
      if (h) { h.state = 'offline'; h.lastErrorTs = Date.now() }
    }
  }

  /** 中继切换入口：把 oldUrl 换成 newUrl（供 UI「转话站设置」调用）。 */
  switchRelay(oldUrl: string, newUrl: string) {
    const idx = this.relays.findIndex(r => r.url === oldUrl)
    if (idx >= 0) this.relays[idx] = { ...this.relays[idx], url: newUrl }
    else this.relays.push({ url: newUrl, enabled: true })
    this.health.delete(oldUrl)
    this.backoff.delete(oldUrl)
    const timer = this.reconnectTimers.get(oldUrl)
    if (timer) { clearTimeout(timer); this.reconnectTimers.delete(oldUrl) }
    const ws = this.sockets.get(oldUrl)
    if (ws) { this.sockets.delete(oldUrl); try { ws.close() } catch { /* ignore */ } }
    if (this.sockets.has(newUrl)) return
    this.connectOne({ url: newUrl, enabled: true })
  }

  /** 每条中继的健康度快照（复制，避免外部改内部状态）。 */
  getHealth(): RelayHealth[] {
    return Array.from(this.health.values()).map(h => ({
      url: h.url, state: this.wsState(h.url, h.state), lastErrorTs: h.lastErrorTs, reconnectCount: h.reconnectCount
    }))
  }

  private wsState(url: string, fallback: RelayHealth['state']): RelayHealth['state'] {
    const ws = this.sockets.get(url)
    if (!ws) return 'offline'
    if (ws.readyState === WebSocket.OPEN) return 'connected'
    if (ws.readyState === WebSocket.CONNECTING) return 'connecting'
    return fallback
  }

  // 按标签打开一个持续订阅（如新设备等待身份交接：#claim=sessionId）。
  // 与 queryOnce 不同：不自动超时关闭，调用方用 closeSubscription 主动关。
  openTaggedSubscription(tag: string, value: string, subId: string, sinceSec: number) {
    const req = JSON.stringify(['REQ', subId, { [`#${tag}`]: [value], since: sinceSec }])
    for (const ws of this.sockets.values()) if (ws.readyState === WebSocket.OPEN) ws.send(req)
  }

  closeSubscription(subId: string) {
    for (const ws of this.sockets.values()) if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(['CLOSE', subId]))
    }
  }

  hasConnection(): boolean {
    for (const ws of this.sockets.values()) if (ws.readyState === WebSocket.OPEN) return true
    return false
  }

  // 给 UI 用的连接状态：全在线 / 部分在线 / 连接中 / 全部不可达
  getStatus(): RelayStatus {
    const enabled = this.relays.filter(r => r.enabled).length
    let online = 0, connecting = 0
    for (const r of this.relays) {
      const ws = this.sockets.get(r.url)
      if (ws?.readyState === WebSocket.OPEN) online++
      else if (ws?.readyState === WebSocket.CONNECTING) connecting++
    }
    if (online >= enabled && enabled > 0) return 'connected'
    if (online > 0) return 'partial'
    if (connecting > 0) return 'connecting'
    return 'offline'
  }

  /** 在线数 / 启用总数，给 UI 显示「2/4 条中继在线」。 */
  getStatusCounts(): { online: number; total: number } {
    let online = 0
    for (const r of this.relays) if (this.sockets.get(r.url)?.readyState === WebSocket.OPEN) online++
    return { online, total: this.relays.filter(r => r.enabled).length }
  }

  // 等待任一中继连上，返回是否成功（默认最多 8 秒，给国内慢网络更宽裕的时间）
  async waitForConnection(timeoutMs = 8000): Promise<boolean> {
    const start = Date.now()
    while (Date.now() - start < timeoutMs) {
      if (this.hasConnection()) return true
      await new Promise(r => setTimeout(r, 200))
    }
    return false
  }

  // 请求历史备份：用一个很早的 since 重新发 REQ，只取发给我的事件（含 BACKUP）。
  requestBackfill(since: number) {
    const filters: any[] = [
      { '#p': [this.myPub], since },
      { kinds: [1002], since }
    ]
    if (this.authors.length) filters.push({ authors: this.authors, kinds: [1003], since })
    const req = JSON.stringify(['REQ', 'nochat-backfill', ...filters])
    for (const ws of this.sockets.values()) {
      if (ws.readyState === WebSocket.OPEN) ws.send(req)
    }
  }

  // 按标签一次性查询（如按 NC号找声明）。订阅一小段时间拿回结果后关闭该订阅。
  queryOnce(filters: any[], subId: string, onEvent: (ev: WireEvent) => void, ttlMs = 8000): () => void {
    const req = JSON.stringify(['REQ', subId, ...filters])
    for (const ws of this.sockets.values()) if (ws.readyState === WebSocket.OPEN) ws.send(req)
    const off = this.onEvent(ev => onEvent(ev))
    const timer = setTimeout(() => {
      for (const ws of this.sockets.values()) if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(['CLOSE', subId]))
      off()
    }, ttlMs)
    return () => { clearTimeout(timer); off(); for (const ws of this.sockets.values()) if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(['CLOSE', subId])) }
  }

  private async accept(ev: WireEvent) {
    if (!(await verifyEvent(ev))) return
    this.handlers.forEach(h => h(ev))
  }

  publish(ev: WireEvent): boolean {
    const msg = JSON.stringify(['EVENT', ev])
    let sent = false
    for (const ws of this.sockets.values()) {
      if (ws.readyState === WebSocket.OPEN) { ws.send(msg); sent = true }
    }
    return sent
  }

  disconnect() {
    this.disposed = true
    for (const timer of this.reconnectTimers.values()) clearTimeout(timer)
    this.reconnectTimers.clear()
    for (const ws of this.sockets.values()) ws.close()
    this.sockets.clear()
  }
}

export const relay = new RelayClient()
