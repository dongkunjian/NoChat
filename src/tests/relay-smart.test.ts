import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  RelayClient,
  PROBE_INTERVAL_MS,
  PROBE_TIMEOUT_MS,
  CIRCUIT_BACKOFF_MS
} from '../core/relay'
import type { WireEvent } from '../core/types'

// ===== mock 区（全部是假数据） =====
// 下面的 FakeWS、事件、URL、延迟都是 mock：不连真实中继、不签名、不加密。
// 所有 send/ok 只是在内存里模拟 WebSocket 帧，供 P0 健康评分/熔断逻辑自测。
class MockWS {
  static OPEN = 1; static CONNECTING = 0; static CLOSED = 3
  static instances: MockWS[] = []
  static sendLog: { url: string; payload: string }[] = []
  /** mock 延迟表：URL → 模拟探测 RTT(ms)；未设置则不自动回 EOSE。 */
  static probeDelay = new Map<string, number>()
  url: string
  readyState = MockWS.CONNECTING
  onopen: (() => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  onmessage: ((m: { data: string }) => void) | null = null
  sent: string[] = []
  constructor(url: string) { this.url = url; MockWS.instances.push(this) }
  send(msg: string) {
    this.sent.push(msg)
    MockWS.sendLog.push({ url: this.url, payload: msg })
    try {
      const arr = JSON.parse(msg)
      if (Array.isArray(arr) && arr[0] === 'REQ' && typeof arr[1] === 'string' && arr[1].startsWith('nochat-probe-')) {
        const delay = MockWS.probeDelay.get(this.url)
        if (delay !== undefined) {
          setTimeout(() => {
            if (this.readyState === MockWS.OPEN) {
              this.onmessage?.({ data: JSON.stringify(['EOSE', arr[1]]) })
            }
          }, delay)
        }
      }
    } catch { /* mock 帧解析失败忽略 */ }
  }
  close() { this.readyState = MockWS.CLOSED; this.onclose?.() }
  open() { this.readyState = MockWS.OPEN; this.onopen?.() }
  /** mock 中继回执：直接把 OK 帧交给客户端，不经过网络。 */
  ok(id: string, accepted: boolean, message = '') {
    this.onmessage?.({ data: JSON.stringify(['OK', id, accepted, message]) })
  }
}

const mockConfig = (urls: string[]) => urls.map(url => ({ url, enabled: true }))
const makeMockEvent = (id: string): WireEvent => ({
  id,
  pub: 'mock-pub',
  created_at: 1,
  kind: 1001,
  tags: [],
  content: 'mock-cipher',
  sig: 'mock-sig'
} as WireEvent)
const healthOf = (r: RelayClient, url: string) => r.getHealth().find(h => h.url === url)!
const eventOrder = () => MockWS.sendLog
  .filter(x => x.payload.startsWith('["EVENT"'))
  .map(x => x.url)

describe('中继智能路由（P0，全部使用 mock 数据）', () => {
  beforeEach(() => {
    MockWS.instances = []
    MockWS.sendLog = []
    MockWS.probeDelay.clear()
    vi.useFakeTimers()
    ;(globalThis as any).WebSocket = MockWS
  })
  afterEach(() => { vi.useRealTimers() })

  it('mock 多中继：主动探测 RTT 后按就近最快并发广播', () => {
    const r = new RelayClient()
    r.configure('mock-pub', mockConfig(['wss://slow', 'wss://fast', 'wss://unknown']))
    for (const ws of MockWS.instances) ws.open()
    MockWS.probeDelay.set('wss://slow', 90)
    MockWS.probeDelay.set('wss://fast', 10)

    vi.advanceTimersByTime(PROBE_INTERVAL_MS + 100)
    expect(healthOf(r, 'wss://fast').latencyMs).toBe(10)
    expect(healthOf(r, 'wss://slow').latencyMs).toBe(90)
    expect(healthOf(r, 'wss://fast').score!).toBeGreaterThanOrEqual(healthOf(r, 'wss://slow').score!)

    MockWS.sendLog = []
    expect(r.publish(makeMockEvent('mock-order'))).toBe(true)
    // 三条在线 mock 中继都并发收到；低延迟的排在前面。
    expect(eventOrder()).toEqual(['wss://fast', 'wss://slow', 'wss://unknown'])
    r.disconnect()
  })

  it('mock 坏中继先拒收：首个 OK true 立即 delivered，不阻塞好中继', async () => {
    const r = new RelayClient()
    r.configure('mock-pub', mockConfig(['wss://bad', 'wss://good']))
    for (const ws of MockWS.instances) ws.open()
    const [bad, good] = MockWS.instances

    const p = r.publishWithAck(makeMockEvent('mock-reject'), 5000)
    let settled = false
    p.then(() => { settled = true })

    bad.ok('mock-reject', false, 'mock reject')
    await Promise.resolve()
    expect(settled).toBe(false)

    good.ok('mock-reject', true, 'mock accepted')
    const result = await p
    expect(result).toMatchObject({ id: 'mock-reject', status: 'delivered', relayUrl: 'wss://good' })
    expect(healthOf(r, 'wss://good').latencyMs).toBeGreaterThanOrEqual(0)
    expect(healthOf(r, 'wss://bad').score!).toBeLessThan(100)
    r.disconnect()
  })

  it('mock 延迟 ACK：慢中继晚到回执被忽略，快中继先裁决', async () => {
    const r = new RelayClient()
    r.configure('mock-pub', mockConfig(['wss://slow', 'wss://fast']))
    for (const ws of MockWS.instances) ws.open()
    const [slow, fast] = MockWS.instances

    const p = r.publishWithAck(makeMockEvent('mock-late'), 5000)
    fast.ok('mock-late', true, 'mock fast ack')
    const result = await p
    expect(result).toMatchObject({ status: 'delivered', relayUrl: 'wss://fast' })
    expect(r.pendingAckCount()).toBe(0)

    // 慢中继 1 s 后才回 OK：已裁决的 Promise 不受影响。
    vi.advanceTimersByTime(1000)
    slow.ok('mock-late', true, 'mock late ack')
    expect(r.pendingAckCount()).toBe(0)
    r.disconnect()
  })

  it('mock 坏中继熔断退避后恢复：期间跳过发布，恢复后重新参与', () => {
    const r = new RelayClient()
    r.configure('mock-pub', mockConfig(['wss://bad', 'wss://good']))
    for (const ws of MockWS.instances) ws.open()
    const bad = MockWS.instances.find(w => w.url === 'wss://bad')!
    MockWS.probeDelay.set('wss://good', 5)
    // mock bad 中继故意不回 EOSE：每轮探测超时记一次失败，连续三次后熔断。
    for (let i = 0; i < 3; i++) vi.advanceTimersByTime(PROBE_INTERVAL_MS + PROBE_TIMEOUT_MS)

    expect(healthOf(r, 'wss://bad').circuit).toBe('open')
    expect(healthOf(r, 'wss://bad').circuitOpenUntil).toBeGreaterThan(Date.now())

    MockWS.sendLog = []
    expect(r.publish(makeMockEvent('mock-breaker'))).toBe(true)
    expect(eventOrder()).toBeTruthy()
    expect(eventOrder()).not.toContain('wss://bad') // 熔断中，坏中继不接收
    expect(eventOrder()).toContain('wss://good')    // 任一健康中继在线即可收发

    // 退避到期 + 下一轮探测：mock bad 此刻恢复响应，熔断闭合。
    vi.advanceTimersByTime(CIRCUIT_BACKOFF_MS[0] + 1000)
    MockWS.probeDelay.set('wss://bad', 5)
    vi.advanceTimersByTime(PROBE_INTERVAL_MS + 100)
    expect(healthOf(r, 'wss://bad').circuit).toBe('closed')

    MockWS.sendLog = []
    expect(r.publish(makeMockEvent('mock-recovered'))).toBe(true)
    expect(eventOrder()).toContain('wss://bad')
    r.disconnect()
  })
})
