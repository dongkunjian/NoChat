import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { RelayClient, ACK_TIMEOUT_MS, ackToMessageStatus, type AckResult } from '../core/relay'
import { EVENT_KIND, TAGS, PROTOCOL_VERSION } from '../core/types'
import type { WireEvent } from '../core/types'

// OK 回执四级规则（03 §2.6.1 C-10）。老板硬约束是「不静默失败」：
// 一律忽略 OK 就永远分不清「中继收下了」和「根本没发出去」。
// 铁律：「已发送」≠「已送达」—— OK true 只代表某个中继收下了，不代表对方收到。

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
  /** 模拟中继下发一帧 */
  push(frame: unknown) { this.onmessage?.({ data: JSON.stringify(frame) }) }
}

function makeEvent(id = 'ev1'): WireEvent {
  return {
    id, pub: 'me', created_at: 1, kind: EVENT_KIND.DM,
    tags: [[TAGS.recipient, 'you'], [TAGS.version, PROTOCOL_VERSION]],
    content: 'cipher', sig: 'sig'
  }
}

function connected(relayCount = 1) {
  const r = new RelayClient()
  r.configure('me', Array.from({ length: relayCount }, (_, i) => ({ url: `wss://r${i}`, enabled: true })))
  r.connect()
  FakeWS.instances.forEach(w => w.open())
  return r
}

describe('OK 回执四级规则（03 §2.6.1）', () => {
  beforeEach(() => {
    FakeWS.instances = []
    vi.useFakeTimers()
    ;(globalThis as any).WebSocket = FakeWS
  })
  afterEach(() => { vi.useRealTimers() })

  it('① OK false → failed（拒收原因带出去，不静默）', async () => {
    const r = connected()
    const ev = makeEvent()
    const p = r.publishWithAck(ev)
    FakeWS.instances[0].push(['OK', ev.id, false, 'blocked: rate limited'])
    const ack = await p
    expect(ack.status).toBe('failed')
    expect(ack.id).toBe(ev.id)
    expect(ack.relayUrl).toBe('wss://r0')
    expect(ack.message).toBe('blocked: rate limited')
    expect(r.pendingAckCount()).toBe(0)
  })

  it('② OK true → delivered（只代表中继收下了，不是对方已收到）', async () => {
    const r = connected()
    const ev = makeEvent()
    const p = r.publishWithAck(ev)
    FakeWS.instances[0].push(['OK', ev.id, true, ''])
    const ack = await p
    expect(ack.status).toBe('delivered')
    expect(ack.relayUrl).toBe('wss://r0')
    expect(r.pendingAckCount()).toBe(0)
  })

  it('③ 10 s 内没有 OK → unconfirmed（不判失败、也不谎报成功）', async () => {
    const r = connected()
    const ev = makeEvent()
    const p = r.publishWithAck(ev)
    vi.advanceTimersByTime(ACK_TIMEOUT_MS - 1)
    expect(r.pendingAckCount()).toBe(1) // 还差 1 ms，仍在等
    vi.advanceTimersByTime(1)
    const ack = await p
    expect(ack.status).toBe('unconfirmed')
    expect(ack.relayUrl).toBeUndefined()
    expect(ack.message).toContain('no OK')
    expect(r.pendingAckCount()).toBe(0)
  })

  it('④ 老中继根本不发 OK → 与 ③ 完全一致（天然兼容）', async () => {
    const r = connected()
    const ev = makeEvent()
    const p = r.publishWithAck(ev)
    // 中继只回 EVENT/EOSE，从不回 OK
    FakeWS.instances[0].push(['EOSE', 'nochat-sub'])
    FakeWS.instances[0].push(['NOTICE', 'hello'])
    vi.advanceTimersByTime(ACK_TIMEOUT_MS)
    expect((await p).status).toBe('unconfirmed')
  })

  it('没有任何在线中继 → 立即 failed（不干等 10 s）', async () => {
    const r = new RelayClient()
    r.configure('me', [{ url: 'wss://r0', enabled: true }])
    r.connect() // 未 open，readyState 仍是 CONNECTING
    const ack = await r.publishWithAck(makeEvent())
    expect(ack.status).toBe('failed')
    expect(ack.message).toBe('no relay online')
  })

  it('多中继：首个 OK true 即 delivered（最快有效回执胜出）', async () => {
    const r = connected(2)
    const ev = makeEvent()
    const p = r.publishWithAck(ev)
    FakeWS.instances[0].push(['OK', ev.id, true, ''])
    const ack = await p
    expect(ack.status).toBe('delivered')
    expect(r.pendingAckCount()).toBe(0)
    FakeWS.instances[1].push(['OK', ev.id, true, ''])
    expect(r.pendingAckCount()).toBe(0)
  })
  it('多中继：全部 OK false 才 failed（拒收原因带出）', async () => {
    const r = connected(2)
    const ev = makeEvent()
    const p = r.publishWithAck(ev)
    FakeWS.instances[0].push(['OK', ev.id, false, 'rejected'])
    expect(r.pendingAckCount()).toBe(1)
    FakeWS.instances[1].push(['OK', ev.id, false, 'blocked'])
    const ack = await p
    expect(ack.status).toBe('failed')
    expect(ack.message).toBe('blocked')
  })
  it('多中继部分回执 + 超时：首个 OK true 直接 delivered', async () => {
    const r = connected(2)
    const ev = makeEvent()
    const p = r.publishWithAck(ev)
    FakeWS.instances[0].push(['OK', ev.id, true, ''])
    expect((await p).status).toBe('delivered')
    vi.advanceTimersByTime(ACK_TIMEOUT_MS)
    expect(r.pendingAckCount()).toBe(0)
  })
  it('回执是别的 eventId → 忽略，不影响本次等待', async () => {
    const r = connected()
    const ev = makeEvent('mine')
    const p = r.publishWithAck(ev)
    FakeWS.instances[0].push(['OK', 'someone-else', true, ''])
    expect(r.pendingAckCount()).toBe(1)
    FakeWS.instances[0].push(['OK', ev.id, true, ''])
    expect((await p).status).toBe('delivered')
  })

  it('畸形 OK 帧不崩：缺 id / id 非字符串一律忽略', async () => {
    const r = connected()
    const ev = makeEvent()
    const p = r.publishWithAck(ev)
    FakeWS.instances[0].push(['OK'])               // 缺字段
    FakeWS.instances[0].push(['OK', 123, true])    // id 不是字符串
    FakeWS.instances[0].push(['OK', null, false])  // id 是 null
    expect(r.pendingAckCount()).toBe(1)
    FakeWS.instances[0].push(['OK', ev.id, true, ''])
    expect((await p).status).toBe('delivered')
  })

  it('同一 id 重复回执：第二次不再改判（幂等）', async () => {
    const r = connected(2)
    const ev = makeEvent()
    const p = r.publishWithAck(ev)
    FakeWS.instances[0].push(['OK', ev.id, true, ''])
    FakeWS.instances[1].push(['OK', ev.id, true, ''])
    expect((await p).status).toBe('delivered')
    // 已裁决后再来一条 false：不影响（pending 已清）
    FakeWS.instances[0].push(['OK', ev.id, false, 'late'])
    expect(r.pendingAckCount()).toBe(0)
  })

  it('disconnect 时未决回执一律裁决为 unconfirmed（不留悬挂 Promise）', async () => {
    const r = connected()
    const p = r.publishWithAck(makeEvent())
    expect(r.pendingAckCount()).toBe(1)
    r.disconnect()
    const ack = await p
    expect(ack.status).toBe('unconfirmed')
    expect(ack.message).toBe('disconnected')
    expect(r.pendingAckCount()).toBe(0)
  })

  it('自定义超时生效（测试/弱网调参）', async () => {
    const r = connected()
    const p = r.publishWithAck(makeEvent(), 3000)
    vi.advanceTimersByTime(2999)
    expect(r.pendingAckCount()).toBe(1)
    vi.advanceTimersByTime(1)
    expect((await p).status).toBe('unconfirmed')
  })
})

describe('回执 → 消息状态映射（UI 三态对齐 02 篇）', () => {
  const ack = (status: AckResult['status']): AckResult => ({ id: 'e', status })

  it('delivered → sent（已发送）', () => {
    expect(ackToMessageStatus(ack('delivered'))).toBe('sent')
  })

  it('failed → failed（可重试）', () => {
    expect(ackToMessageStatus(ack('failed'))).toBe('failed')
  })

  it('unconfirmed → sending（发送中…，绝不写 sent）', () => {
    expect(ackToMessageStatus(ack('unconfirmed'))).toBe('sending')
  })

  it('铁律：未确认绝不能被当成已发送', () => {
    expect(ackToMessageStatus(ack('unconfirmed'))).not.toBe('sent')
  })
})

describe('NOTICE / CLOSED 帧不静默吞', () => {
  beforeEach(() => {
    FakeWS.instances = []
    vi.useFakeTimers()
    ;(globalThis as any).WebSocket = FakeWS
  })
  afterEach(() => { vi.useRealTimers() })

  it('NOTICE 记进 lastNotice，但不改任何发送状态', () => {
    const r = connected()
    FakeWS.instances[0].push(['NOTICE', 'rate limited'])
    expect(r.lastNotice).toMatchObject({ url: 'wss://r0', message: 'rate limited' })
    expect(r.lastNotice!.ts).toBeGreaterThan(0)
  })

  it('CLOSED 记进 lastClosed（订阅被关必须让上层知道）', () => {
    const r = connected()
    FakeWS.instances[0].push(['CLOSED', 'nochat-sub', 'auth-required'])
    expect(r.lastClosed).toMatchObject({ url: 'wss://r0', subId: 'nochat-sub', message: 'auth-required' })
  })

  it('EOSE 与未知帧一律忽略，不抛错', () => {
    const r = connected()
    expect(() => {
      FakeWS.instances[0].push(['EOSE', 'nochat-sub'])
      FakeWS.instances[0].push(['WEIRD_FUTURE_FRAME', 1, 2, 3])
      FakeWS.instances[0].push(['OK'])
    }).not.toThrow()
    expect(r.lastNotice).toBeNull()
    expect(r.lastClosed).toBeNull()
  })
})
