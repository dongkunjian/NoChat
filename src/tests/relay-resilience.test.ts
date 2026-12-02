import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { RelayClient } from '../core/relay'
import type { WireEvent } from '../core/types'

// 中继容灾：多中继并发、部分在线状态、指数退避、切换入口。
// 老板原始要求「没有中心、人人都是服务器」——任一条中继断了，其余照常工作。
class FakeWS {
  static OPEN = 1; static CONNECTING = 0; static CLOSED = 3
  static instances: FakeWS[] = []
  url: string
  readyState = FakeWS.CONNECTING
  onopen: (() => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  onmessage: ((m: { data: string }) => void) | null = null
  sent: string[] = []
  constructor(url: string) { this.url = url; FakeWS.instances.push(this) }
  send(msg: string) { this.sent.push(msg) }
  close() { this.readyState = FakeWS.CLOSED; this.onclose?.() }
  open() { this.readyState = FakeWS.OPEN; this.onopen?.() }
}

describe('中继容灾', () => {
  beforeEach(() => {
    FakeWS.instances = []
    vi.useFakeTimers()
    ;(globalThis as any).WebSocket = FakeWS
  })
  afterEach(() => { vi.useRealTimers() })

  it('并发连接所有启用的中继，未启用的一概不连', () => {
    const r = new RelayClient()
    r.configure('me', [
      { url: 'wss://a', enabled: true },
      { url: 'wss://b', enabled: true },
      { url: 'wss://c', enabled: false }
    ])
    r.connect()
    expect(FakeWS.instances.map(w => w.url)).toEqual(['wss://a', 'wss://b'])
  })

  it('getStatus 反映全在线 / 部分在线 / 全断', () => {
    const r = new RelayClient()
    r.configure('me', [{ url: 'wss://a', enabled: true }, { url: 'wss://b', enabled: true }])
    r.connect()
    expect(r.getStatus()).toBe('connecting')
    FakeWS.instances[0].open()
    expect(r.getStatus()).toBe('partial')
    expect(r.getStatusCounts()).toEqual({ online: 1, total: 2 })
    FakeWS.instances[1].open()
    expect(r.getStatus()).toBe('connected')
    FakeWS.instances[1].close()
    expect(r.getStatus()).toBe('partial') // 关键：一条断了仍算部分在线，不是全断
  })

  it('publish 广播到所有在线中继，断线的不影响', () => {
    const r = new RelayClient()
    r.configure('me', [{ url: 'wss://a', enabled: true }, { url: 'wss://b', enabled: true }])
    r.connect()
    FakeWS.instances[0].open() // 只有 a 在线
    const ev = { id: 'x', pub: 'me', created_at: 1, kind: 1001, tags: [], content: 'cipher', sig: 's' } as WireEvent
    expect(r.publish(ev)).toBe(true)
    const eventsOf = (w: FakeWS) => w.sent.filter(s => s.startsWith('["EVENT"')).length
    expect(eventsOf(FakeWS.instances[0])).toBe(1) // a 收到 1 条消息
    expect(eventsOf(FakeWS.instances[1])).toBe(0) // b 不在线，没收到
  })

  it('中继连不上时指数退避重连（5s→10s→20s），连上后重置', () => {
    const r = new RelayClient()
    r.configure('me', [{ url: 'wss://a', enabled: true }])
    r.connect()
    // 第一次连接直接失败（onerror + onclose，从未 open）→ 5s 后重连
    FakeWS.instances[0].onerror?.()
    FakeWS.instances[0].close()
    expect(r.getHealth()[0].reconnectCount).toBe(1)
    vi.advanceTimersByTime(4999)
    expect(FakeWS.instances.length).toBe(1)
    vi.advanceTimersByTime(1)
    expect(FakeWS.instances.length).toBe(2) // 5s 后重连
    // 第二次仍连不上 → 退避升级到 10s
    FakeWS.instances[1].onerror?.()
    FakeWS.instances[1].close()
    expect(r.getHealth()[0].reconnectCount).toBe(2)
    vi.advanceTimersByTime(9999)
    expect(FakeWS.instances.length).toBe(2)
    vi.advanceTimersByTime(1)
    expect(FakeWS.instances.length).toBe(3) // 10s 后重连
    // 这次连上 → 退避重置，后续断开又从 5s 开始
    FakeWS.instances[2].open()
    FakeWS.instances[2].close()
    vi.advanceTimersByTime(4999)
    expect(FakeWS.instances.length).toBe(3)
    vi.advanceTimersByTime(1)
    expect(FakeWS.instances.length).toBe(4) // 重置后 5s 重连
  })

  it('disconnect 后不再重连（退出时清干净）', () => {
    const r = new RelayClient()
    r.configure('me', [{ url: 'wss://a', enabled: true }])
    r.connect()
    const ws = FakeWS.instances[0]
    ws.open(); ws.close()
    r.disconnect()
    vi.advanceTimersByTime(60000)
    expect(FakeWS.instances.length).toBe(1) // 没有新连接
  })

  it('switchRelay 断旧连新，清掉旧的健康度', () => {
    const r = new RelayClient()
    r.configure('me', [{ url: 'wss://old', enabled: true }])
    r.connect()
    FakeWS.instances[0].open()
    r.switchRelay('wss://old', 'wss://new')
    expect(FakeWS.instances.map(w => w.url)).toContain('wss://new')
    expect(r.getHealth().some(h => h.url === 'wss://old')).toBe(false)
    expect(r.getHealth().some(h => h.url === 'wss://new')).toBe(true)
  })
})
