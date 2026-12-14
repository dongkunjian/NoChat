// RELAY-18 互助转话站生产化前置：只做「可诊断 + 可解释 + 默认关」，不谎称已生产可用。
// 真机跨网络打洞成功率必须 ≥60% 且存活 ≥120s，才允许进入 ready。
import { getKV, setKV } from './db'
import { isP2PRelayEnabled, runP2PRelayPoC, type P2PRelayPoCResult } from './p2p-relay-poc'

export const P2P_RELAY_VALIDATION_KEY = 'p2p-relay-validation'
export const P2P_RELAY_LAST_TEST_KEY = 'p2p-relay-last-test'

export const P2P_RELAY_THRESHOLDS = {
  successRate: 0.6,
  aliveSec: 120,
} as const

export const P2P_RELAY_HARD_WARNINGS = [
  '手机切后台 30 秒–2 分钟，连接会断',
  '关闭页面即下线，不能当常在线服务器',
  '打洞信令仍依赖现有转话站',
  '必须先完成真机群测（≥60% 成功率、单次存活 ≥120 秒）',
] as const

export interface P2PValidation {
  successRate: number
  aliveSec: number
  peers: number
  testedAt: number
}

export interface P2PRelayEvidence {
  optIn: boolean
  webRtc: boolean
  dataChannel: boolean
  selfTest?: P2PRelayPoCResult
  validation?: P2PValidation
}

export type P2PRelayReadiness = 'off' | 'unsupported' | 'self-ok' | 'blocked' | 'ready'

export interface P2PRelayStatus {
  readiness: P2PRelayReadiness
  label: string
  reasons: string[]
  /** 只有 readiness=ready 才允许启动承载真实流量的数据通道。 */
  dataChannelAllowed: boolean
  selfTest?: P2PRelayPoCResult
  validation?: P2PValidation
}

/** 纯函数：生产就绪判定（可单测）。 */
export function evaluateP2PRelayReadiness(e: P2PRelayEvidence): { readiness: P2PRelayReadiness; reasons: string[] } {
  if (!e.optIn) return { readiness: 'off', reasons: ['未开启（默认关闭）'] }
  if (!e.webRtc || !e.dataChannel) return { readiness: 'unsupported', reasons: ['当前浏览器不支持 WebRTC DataChannel'] }
  if (!e.selfTest || !e.selfTest.ok) {
    return { readiness: 'blocked', reasons: ['本机自检未通过；本机自检也不代表跨网络成功率'] }
  }
  if (!e.validation) {
    return { readiness: 'self-ok', reasons: ['本机自检通过，但尚未完成真机跨网络群测'] }
  }
  const reasons: string[] = []
  if (e.validation.successRate < P2P_RELAY_THRESHOLDS.successRate) reasons.push(`真机打洞成功率不足 60%（记录 ${Math.round(e.validation.successRate * 100)}%）`)
  if (e.validation.aliveSec < P2P_RELAY_THRESHOLDS.aliveSec) reasons.push(`单次存活不足 120 秒（记录 ${Math.round(e.validation.aliveSec)} 秒）`)
  if (e.validation.peers < 2) reasons.push('真机验证至少需要 2 台设备')
  if (reasons.length) return { readiness: 'blocked', reasons }
  return { readiness: 'ready', reasons: ['真机条件已满足；仍需持续抽测'] }
}

/** 纯函数启动闸门：默认关、自检通过但未真机达标、阈值不足一律 false。 */
export function canStartP2PRelayDataChannel(e: P2PRelayEvidence): boolean {
  return evaluateP2PRelayReadiness(e).readiness === 'ready'
}

function supportsWebRtc(): boolean {
  return typeof RTCPeerConnection !== 'undefined' && typeof RTCDataChannel !== 'undefined'
}

export async function getP2PRelayValidation(): Promise<P2PValidation | undefined> {
  return getKV<P2PValidation>(P2P_RELAY_VALIDATION_KEY)
}

export async function recordP2PRelayValidation(v: P2PValidation): Promise<void> {
  await setKV(P2P_RELAY_VALIDATION_KEY, v)
}

export async function getLastP2PRelaySelfTest(): Promise<P2PRelayPoCResult | undefined> {
  return getKV<P2PRelayPoCResult>(P2P_RELAY_LAST_TEST_KEY)
}

/** 运行本机自检并落库；自检只证明「本机浏览器/网络能建 DataChannel」。 */
export async function runP2PRelaySelfTest(timeoutMs = 8000): Promise<P2PRelayPoCResult> {
  const r = await runP2PRelayPoC(timeoutMs)
  await setKV(P2P_RELAY_LAST_TEST_KEY, r)
  return r
}

export async function getP2PRelayStatus(): Promise<P2PRelayStatus> {
  const [optIn, selfTest, validation] = await Promise.all([
    isP2PRelayEnabled(), getLastP2PRelaySelfTest(), getP2PRelayValidation(),
  ])
  const verdict = evaluateP2PRelayReadiness({
    optIn, webRtc: supportsWebRtc(), dataChannel: supportsWebRtc(), selfTest, validation,
  })
  const labels: Record<P2PRelayReadiness, string> = {
    off: '未开启（实验）',
    unsupported: '当前浏览器不支持',
    'self-ok': '自检通过 · 待真机群测',
    blocked: '未达生产条件',
    ready: '生产条件已满足',
  }
  return {
    readiness: verdict.readiness,
    label: labels[verdict.readiness],
    reasons: verdict.reasons,
    dataChannelAllowed: verdict.readiness === 'ready',
    selfTest,
    validation
  }
}
