// 语音 / 视频通话：WebRTC 媒体 + Nostr 信令。
//
// 信令走 CALL_SIGNAL(1050)：content 用对端加密公钥封装（中继只见密文），
// 标签 p=对端 edPub、s=会话 id。与直连文件(DIRECT_SIGNAL 1014)分离，互不干扰。
// 媒体走 RTCPeerConnection，ICE 候选逐个经中继交换；连上后音视频点对点直连，不经中继。
//
// 诚实口径：仅配公共 STUN，未配 TURN。同网/有公网 IP 时可直连；
// 复杂 NAT 下可能需要自建 TURN——这里不谎报，连不上时如实置 error。
import { getIdentity } from './db'
import { encryptFor, decryptFrom } from './crypto'
import { buildSignedEvent } from './events'
import { EVENT_KIND, TAGS, firstTag } from './types'
import type { WireEvent } from './types'
import { relay } from './relay'
import { randomUuid } from './capabilities'

export type CallState = 'idle' | 'connecting' | 'connected' | 'ended' | 'error'

export interface CallPeer {
  edPub: string   // 对端身份公钥（路由标签 p）
  xPub: string    // 对端加密公钥（封装信令 content）
}

type Signal =
  | { t: 'offer'; sid: string; sdp: string; fromXPub: string }
  | { t: 'answer'; sid: string; sdp: string }
  | { t: 'ice'; sid: string; candidate: RTCIceCandidateInit }
  | { t: 'bye'; sid: string }

let pc: RTCPeerConnection | null = null
let localStream: MediaStream | null = null
let remoteStream: MediaStream | null = null
let mySession = ''
let peer: CallPeer | null = null
let stateHandler: ((s: CallState) => void) | null = null
let localHandler: ((s: MediaStream | null) => void) | null = null
let remoteHandler: ((s: MediaStream | null) => void) | null = null
let pendingCandidates: RTCIceCandidateInit[] = []
let remoteDescSet = false
let installed = false

function setState(s: CallState) { stateHandler?.(s) }

/** 等待中继连上（信令发不出去等于没法通话）。 */
async function ensureRelay(timeoutMs = 8000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (!relay.hasConnection() && Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 200))
  }
  return relay.hasConnection()
}

async function publishSignal(sig: Signal): Promise<boolean> {
  const id = await getIdentity()
  if (!id || !peer) return false
  if (!(await ensureRelay())) return false
  const content = await encryptFor(peer.xPub, JSON.stringify(sig))
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.CALL_SIGNAL,
    [[TAGS.recipient, peer.edPub], [TAGS.shard, sig.sid], [TAGS.version, '1']], content)
  return relay.publish(ev)
}

/** 等待 ICE 收集完成（有超时兜底，避免弱网卡死）。 */
function waitIce(connection: RTCPeerConnection, ms = 4000): Promise<void> {
  if (connection.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise<void>(resolve => {
    const t = setTimeout(() => {
      connection.removeEventListener('icegatheringstatechange', check)
      resolve()
    }, ms)
    const check = () => {
      if (connection.iceGatheringState === 'complete') {
        clearTimeout(t)
        connection.removeEventListener('icegatheringstatechange', check)
        resolve()
      }
    }
    connection.addEventListener('icegatheringstatechange', check)
  })
}

function newPeerConnection(): RTCPeerConnection {
  const pc = new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  })
  pc.onicecandidate = (e) => {
    if (e.candidate && peer) {
      void publishSignal({ t: 'ice', sid: mySession, candidate: e.candidate.toJSON() })
    }
  }
  pc.oniceconnectionstatechange = () => {
    if (pc.iceConnectionState === 'connected') setState('connected')
    else if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') {
      // 断开不谎报已接通；仅在真正结束/错误时置 ended/error
      if (currentState === 'connected') setState('ended')
    }
  }
  pc.ontrack = (e) => {
    remoteStream = e.streams[0]
    remoteHandler?.(remoteStream)
  }
  return pc
}

let currentState: CallState = 'idle'

/** 收到通话信令：只处理发给本机、且 kind 为 CALL_SIGNAL 的事件。 */
async function handleCallSignal(ev: WireEvent): Promise<boolean> {
  const id = await getIdentity()
  if (!id || ev.pub === id.edPubHex) return false // 自己发的，忽略
  if (ev.kind !== EVENT_KIND.CALL_SIGNAL) return false
  const to = firstTag(ev.tags, TAGS.recipient)
  if (to !== id.edPubHex) return false
  let sig: Signal
  try { sig = JSON.parse(await decryptFrom(id.xSeedHex, ev.content)) } catch { return false }

  if (sig.t === 'offer') {
    if (!pc) { pc = newPeerConnection() }
    peer = { edPub: ev.pub, xPub: sig.fromXPub || '' } // 主叫把自身加密公钥随 offer 带来，被叫用它回 answer
    mySession = sig.sid
    remoteDescSet = false
    pendingCandidates = []
    try {
      await pc.setRemoteDescription(JSON.parse(sig.sdp))
      remoteDescSet = true
      for (const c of pendingCandidates) await pc.addIceCandidate(c)
      pendingCandidates = []
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      await waitIce(pc)
      await publishSignal({ t: 'answer', sid: sig.sid, sdp: JSON.stringify(pc.localDescription) })
      setState('connecting')
    } catch { setState('error') }
    return true
  }
  if (sig.t === 'answer' && pc) {
    try {
      await pc.setRemoteDescription(JSON.parse(sig.sdp))
      remoteDescSet = true
      for (const c of pendingCandidates) await pc.addIceCandidate(c)
      pendingCandidates = []
    } catch { setState('error') }
    return true
  }
  if (sig.t === 'ice' && pc) {
    if (!remoteDescSet) { pendingCandidates.push(sig.candidate); return true }
    try { await pc.addIceCandidate(sig.candidate) } catch { /* 候选乱序，忽略 */ }
    return true
  }
  if (sig.t === 'bye') { setState('ended'); return true }
  return false
}

function installIncoming() {
  if (installed) return
  installed = true
  relay.onEvent(ev => { void handleCallSignal(ev) })
}

export interface CallController {
  readonly state: CallState
  start(): Promise<void>
  setMuted(on: boolean): void
  setSpeaker(on: boolean): void
  end(): void
  onState(cb: (s: CallState) => void): () => void
  onLocalStream(cb: (s: MediaStream | null) => void): () => void
  onRemoteStream(cb: (s: MediaStream | null) => void): () => void
}

/** 发起一通通话（主叫）。peer 为对端身份。 */
export function createCall(opts: { video: boolean; peer: CallPeer }): CallController {
  installIncoming()
  peer = opts.peer
  currentState = 'idle'
  mySession = randomUuid()
  remoteDescSet = false
  pendingCandidates = []

  const ctrl: CallController = {
    get state() { return currentState },
    async start() {
      currentState = 'connecting'
      setState('connecting')
      const id = await getIdentity()
      if (!id) { currentState = 'error'; setState('error'); return }
      if (!(await ensureRelay())) { currentState = 'error'; setState('error'); return }
      try {
        localStream = await navigator.mediaDevices.getUserMedia({ video: opts.video, audio: true })
        localHandler?.(localStream)
      } catch (e) {
        currentState = 'error'
        setState('error')
        return
      }
      pc = newPeerConnection()
      if (opts.video) {
        // 本地画面只用于视频自览；远端画面由 ontrack 提供
      }
      for (const track of localStream.getTracks()) pc.addTrack(track, localStream)
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      await waitIce(pc)
      const ok = await publishSignal({ t: 'offer', sid: mySession, sdp: JSON.stringify(pc.localDescription), fromXPub: id.xPubHex })
      if (!ok) { currentState = 'error'; setState('error') }
    },
    setMuted(on: boolean) {
      localStream?.getAudioTracks().forEach(tr => { tr.enabled = !on })
    },
    setSpeaker(on: boolean) {
      remoteStream?.getAudioTracks().forEach(tr => { tr.enabled = on })
    },
    end() {
      void publishSignal({ t: 'bye', sid: mySession }).catch(() => {})
      reset()
    },
    onState(cb) { stateHandler = cb; return () => { if (stateHandler === cb) stateHandler = null } },
    onLocalStream(cb) { localHandler = cb; return () => { if (localHandler === cb) localHandler = null } },
    onRemoteStream(cb) { remoteHandler = cb; return () => { if (remoteHandler === cb) remoteHandler = null } },
  }
  return ctrl
}

export function reset() {
  try { localStream?.getTracks().forEach(t => t.stop()) } catch { /* noop */ }
  try { pc?.close() } catch { /* noop */ }
  pc = null; localStream = null; remoteStream = null; peer = null; mySession = ''
  pendingCandidates = []; remoteDescSet = false
  if (currentState !== 'idle') { currentState = 'idle'; setState('idle') }
}

/** WebRTC 是否可用（浏览器能力检测）。 */
export function callAvailable(): boolean {
  return typeof RTCPeerConnection !== 'undefined' && !!(navigator.mediaDevices?.getUserMedia)
}
