import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { RelayClient, ACK_TIMEOUT_MS, CIRCUIT_BACKOFF_MS, PROBE_INTERVAL_MS } from '../core/relay'
import type { WireEvent } from '../core/types'

// RELAY-14：失败/超时的转话站必须隔离（冷却/禁用），选路不再重试；
// 只有主动探测成功（half-open → closed）才放回业务发布。
class MockWS {
  static OPEN = 1; static CONNECTING = 0; static CLOSED = 3
  static instances: MockWS[] = []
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
    try {
      const arr = JSON.parse(msg)
      if (Array.isArray(arr) && arr[0] === 'REQ' && typeof arr[1] === 'string' && arr[1].startsWith('nochat-probe-')) {
        const delay = MockWS.probeDelay.get(this.url)
        if (delay !== undefined) {
          setTimeout(() => {
            if (this.readyState === MockWS.OPEN) this.onmessage?.({ data: JSON.stringify(['EOSE', arr[1]]) })
          }, delay)
        }
      }
    } catch { /* mock 帧解析失败忽略 */ }
  }
  close() { this.readyState = MockWS.CLOSED; this.onclose?.() }
  open() { this.readyState = MockWS.OPEN; this.onopen?.() }
  /** 只统计业务 EVENT，不把 REQ/CLOSE 探测帧算进去。 */
  eventCount() { return this.sent.filter(s => s.startsWith('["EVENT"')).length }
}

const makeEvent = (id: string): WireEvent => ({
  id, pub: 'mock-pub', created_at: 1, kind: 1001, tags: [], content: 'mock-cipher', sig: 'mock-sig'
} as WireEvent)

const oneRelay = () => {
  const r = new RelayClient()
  r.configure('mock-pub', [{ url: 'wss://bad', enabled: true }])
  MockWS.instances.forEach(w => w.open())
  return r
}

describe('RELAY-14 失败转话站隔离与恢复探测', () => {
  beforeEach(() => {
    MockWS.instances = []
    MockWS.probeDelay.clear()
    vi.useFakeTimers()
    ;(globalThis as any).WebSocket = MockWS
  })
  afterEach(() => { vi.useRealTimers() })

  it('连续发布超时：转话站被隔离，选路完全跳过，不再 enabled 重试', async () => {
    const r = oneRelay()
    const ws = MockWS.instances[0]

    for (let i = 0; i < 3; i++) {
      const p = r.publishWithAck(makeEvent(`timeout-${i}`))
      vi.advanceTimersByTime(ACK_TIMEOUT_MS)
      expect((await p).status).toBe('unconfirmed')
    }

    const health = r.getHealth()[0]
    expect(health.circuit).toBe('open')
    expect(health.quarantined).toBe(true)
    expect(health.quarantineUntil).toBeGreaterThan(Date.now())

    const sentBefore = ws.eventCount()
    expect(r.publish(makeEvent('must-not-send'))).toBe(false)
    expect(ws.eventCount()).toBe(sentBefore)

    const ack = await r.publishWithAck(makeEvent('must-not-send-2'))
    expect(ack.status).toBe('failed')
    expect(ack.message).toBe('all relays quarantined')
    expect(ws.eventCount()).toBe(sentBefore)
    r.disconnect()
  })

  it('隔离后重连成功也不立即放回：握手只转 half-open，仍需探测 EOSE', () => {
    const r = oneRelay()
    const first = MockWS.instances[0]
    for (let i = 0; i < 3; i++) vi.advanceTimersByTime(PROBE_INTERVAL_MS + 1000)
    expect(r.getHealth()[0]).toMatchObject({ circuit: 'open', quarantined: true })

    // 断线后重连成功：冷却期内仍保持隔离，握手成功不等于恢复。
    first.close()
    vi.advanceTimersByTime(5000)
    expect(MockWS.instances).toHaveLength(2)
    const second = MockWS.instances[1]
    second.open()
    expect(r.getHealth()[0]).toMatchObject({ circuit: 'open', quarantined: true })
    expect(r.publish(makeEvent('reconnect-not-enough'))).toBe(false)
    expect(second.eventCount()).toBe(0)

    MockWS.probeDelay.set('wss://bad', 5)
    vi.advanceTimersByTime(PROBE_INTERVAL_MS + 10)
    expect(r.getHealth()[0]).toMatchObject({ circuit: 'closed', quarantined: false })
    expect(r.publish(makeEvent('after-probe'))).toBe(true)
    expect(second.eventCount()).toBe(1)
    r.disconnect()
  })

  it('冷却到期只转 half-open：探测成功前仍不发布，EOSE 成功后才放回', () => {
    const r = oneRelay()
    const ws = MockWS.instances[0]

    // 探测超时连续 3 次 → 隔离（假时钟下比 ACK 超时更快覆盖同一条 recordFailure 路径）。
    for (let i = 0; i < 3; i++) vi.advanceTimersByTime(PROBE_INTERVAL_MS + 1000)
    expect(r.getHealth()[0]).toMatchObject({ circuit: 'open', quarantined: true })

    // 冷却到期后只进入 half-open：业务发布仍被跳过。
    vi.advanceTimersByTime(CIRCUIT_BACKOFF_MS[0])
    expect(r.publish(makeEvent('half-open-blocked'))).toBe(false)
    expect(ws.eventCount()).toBe(0)
    expect(r.getHealth()[0]).toMatchObject({ circuit: 'half-open', quarantined: true })

    // 下一轮主动探测成功 → 熔断闭合，业务发布恢复。
    MockWS.probeDelay.set('wss://bad', 5)
    vi.advanceTimersByTime(PROBE_INTERVAL_MS + 10)
    expect(r.getHealth()[0]).toMatchObject({ circuit: 'closed', quarantined: false })
    expect(r.publish(makeEvent('recovered'))).toBe(true)
    expect(ws.eventCount()).toBe(1)
    r.disconnect()
  })
})
