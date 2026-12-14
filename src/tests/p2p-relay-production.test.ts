import { describe, expect, it } from 'vitest'
import {
  canStartP2PRelayDataChannel,
  evaluateP2PRelayReadiness,
  P2P_RELAY_HARD_WARNINGS,
  P2P_RELAY_THRESHOLDS
} from '../core/p2p-relay-production'

const okTest = { ok: true, reason: 'ok' as const, elapsedMs: 100 }
const validation = (over = {}) => ({ successRate: 0.7, aliveSec: 180, peers: 3, testedAt: Date.now(), ...over })

describe('RELAY-18 互助转话站生产就绪判定', () => {
  it('默认关：未开启', () => {
    expect(evaluateP2PRelayReadiness({ optIn: false, webRtc: true, dataChannel: true }).readiness).toBe('off')
  })
  it('浏览器不支持 DataChannel：unsupported', () => {
    expect(evaluateP2PRelayReadiness({ optIn: true, webRtc: true, dataChannel: false }).readiness).toBe('unsupported')
  })
  it('自检失败：blocked，不拿本机自检冒充跨网络', () => {
    const r = evaluateP2PRelayReadiness({ optIn: true, webRtc: true, dataChannel: true, selfTest: { ok: false, reason: 'timeout' } })
    expect(r.readiness).toBe('blocked')
    expect(r.reasons.join('')).toMatch(/本机自检/)
  })
  it('自检通过但无真机记录：self-ok', () => {
    expect(evaluateP2PRelayReadiness({ optIn: true, webRtc: true, dataChannel: true, selfTest: okTest }).readiness).toBe('self-ok')
  })
  it('成功率 <60% / 存活 <120s / 设备不足：blocked', () => {
    expect(evaluateP2PRelayReadiness({ optIn: true, webRtc: true, dataChannel: true, selfTest: okTest, validation: validation({ successRate: 0.59 }) }).readiness).toBe('blocked')
    expect(evaluateP2PRelayReadiness({ optIn: true, webRtc: true, dataChannel: true, selfTest: okTest, validation: validation({ aliveSec: 119 }) }).readiness).toBe('blocked')
    expect(evaluateP2PRelayReadiness({ optIn: true, webRtc: true, dataChannel: true, selfTest: okTest, validation: validation({ peers: 1 }) }).readiness).toBe('blocked')
  })
  it('数据通道启动闸门：默认关 / 仅自检 / 未达真机门槛都不启动', () => {
    expect(canStartP2PRelayDataChannel({ optIn: false, webRtc: true, dataChannel: true })).toBe(false)
    expect(canStartP2PRelayDataChannel({ optIn: true, webRtc: true, dataChannel: true, selfTest: okTest })).toBe(false)
    expect(canStartP2PRelayDataChannel({
      optIn: true, webRtc: true, dataChannel: true, selfTest: okTest,
      validation: validation({ successRate: 0.59 })
    })).toBe(false)
    expect(canStartP2PRelayDataChannel({
      optIn: true, webRtc: true, dataChannel: true, selfTest: okTest,
      validation: validation({ aliveSec: 119 })
    })).toBe(false)
    expect(canStartP2PRelayDataChannel({
      optIn: true, webRtc: true, dataChannel: true, selfTest: okTest, validation: validation()
    })).toBe(true)
  })

  it('全部达标：ready（阈值 60% / 120s）', () => {
    expect(P2P_RELAY_THRESHOLDS.successRate).toBe(0.6)
    expect(P2P_RELAY_THRESHOLDS.aliveSec).toBe(120)
    expect(evaluateP2PRelayReadiness({ optIn: true, webRtc: true, dataChannel: true, selfTest: okTest, validation: validation() }).readiness).toBe('ready')
  })
  it('硬伤文案必须包含后台断/关页下线/信令依赖中继/真机群测', () => {
    const all = P2P_RELAY_HARD_WARNINGS.join('|')
    expect(all).toMatch(/后台/)
    expect(all).toMatch(/关闭页面/)
    expect(all).toMatch(/信令/)
    expect(all).toMatch(/60%/)
  })
})
