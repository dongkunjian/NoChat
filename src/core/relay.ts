// 中继客户端：连接 Nostr 风格 WebSocket 中继，发布/订阅签名事件。
// 中继只看到密文与路由标签；本客户端负责验签、解密。中继可替换、可多开、断线重连。
import type { WireEvent, RelayConfig } from './types'
import { verifyEvent } from './events'

type Handler = (ev: WireEvent) => void

export class RelayClient {
  private sockets = new Map<string, WebSocket>()
  private handlers = new Set<Handler>()
  private myPub = ''
  private authors: string[] = []
  private relays: RelayConfig[] = []
  private since = 0

  configure(myPub: string, relays: RelayConfig[], authors: string[] = []) {
    this.myPub = myPub
    this.authors = authors
    this.relays = relays.filter(r => r.enabled)
    this.since = Math.floor(Date.now() / 1000) - 60 * 60 * 24 * 7
  }

  onEvent(h: Handler) { this.handlers.add(h); return () => this.handlers.delete(h) }

  connect() { for (const r of this.relays) this.connectOne(r) }

  private connectOne(r: RelayConfig) {
    if (this.sockets.has(r.url)) return
    try {
      const ws = new WebSocket(r.url)
      ws.onopen = () => {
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
        if (this.relays.some(x => x.url === r.url && x.enabled)) setTimeout(() => this.connectOne(r), 5000)
      }
      ws.onerror = () => { /* 单中继失败不影响其他 */ }
      this.sockets.set(r.url, ws)
    } catch { /* 中继不可达时跳过 */ }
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

  // 给 UI 用的连接状态：已连接 / 连接中 / 全部不可达
  getStatus(): 'connected' | 'connecting' | 'offline' {
    if (this.hasConnection()) return 'connected'
    for (const ws of this.sockets.values()) if (ws.readyState === WebSocket.CONNECTING) return 'connecting'
    return 'offline'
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
    for (const ws of this.sockets.values()) ws.close()
    this.sockets.clear()
  }
}

export const relay = new RelayClient()
