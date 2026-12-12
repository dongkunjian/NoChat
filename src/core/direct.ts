// 同一 WiFi 直连（浏览器版 LocalSend）。
// 原理：LocalSend 是原生 App，能开本机端口 + UDP 广播发现；浏览器 PWA 不能开入站端口，
// 所以改用 WebRTC DataChannel：信令（SDP）借已有中继交换，且加密给「自己」——只有你的设备能解；
// 一旦连接建立，文件走设备间点对点直连，不经中继、不限大小。同一 WiFi 下 ICE 优先选 host 候选=本地直连。
// 安全：信令内容用自己身份的加密公钥封装，中继只见密文；DataChannel 本身 DTLS 加密。
import { getIdentity, getDeviceId } from './db'
import { encryptFor, decryptFrom } from './crypto'
import { buildSignedEvent } from './events'
import { EVENT_KIND } from './types'
import type { WireEvent } from './types'
import { relay } from './relay'
import { randomUuid } from './capabilities'

const CHUNK = 16 * 1024

type Signal =
  | { t: 'offer' | 'answer'; sid: string; from: string; to: string; sdp: string }
  | { t: 'bye'; sid: string; from: string; to: string }

export interface DirectFile { name: string; mime: string; size: number }

let pc: RTCPeerConnection | null = null
let dc: RTCDataChannel | null = null
let mySession = ''
let incoming: { meta: DirectFile; chunks: ArrayBuffer[]; got: number } | null = null
let fileHandler: ((blob: Blob, meta: DirectFile) => void) | null = null
let stateHandler: ((s: 'idle' | 'connecting' | 'connected' | 'done' | 'error') => void) | null = null

export function onDirectFile(h: (blob: Blob, meta: DirectFile) => void) { fileHandler = h }
export function onDirectState(h: (s: 'idle' | 'connecting' | 'connected' | 'done' | 'error') => void) { stateHandler = h }
function state(s: 'idle' | 'connecting' | 'connected' | 'done' | 'error') { stateHandler?.(s) }

function rtc(): RTCPeerConnection {
  if (pc) return pc
  // 不配 STUN：只用 host 候选，保证同一 WiFi 本地直连；不同网络间不会误连公网中转。
  pc = new RTCPeerConnection({ iceServers: [] })
  return pc
}

async function waitIce(connection: RTCPeerConnection): Promise<void> {
  if (connection.iceGatheringState === 'complete') return
  await new Promise<void>(resolve => {
    const t = setTimeout(() => { connection.removeEventListener('icegatheringstatechange', check); resolve() }, 4000)
    const check = () => {
      if (connection.iceGatheringState === 'complete') { clearTimeout(t); connection.removeEventListener('icegatheringstatechange', check); resolve() }
    }
    connection.addEventListener('icegatheringstatechange', check)
  })
}

async function publishSignal(sig: Signal): Promise<boolean> {
  const id = await getIdentity()
  if (!id) return false
  for (let i = 0; i < 15 && !relay.hasConnection(); i++) await new Promise(r => setTimeout(r, 200))
  const content = await encryptFor(id.xPubHex, JSON.stringify(sig)) // 加密给自己：只有我的设备解的开
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.DIRECT_SIGNAL,
    [['p', id.edPubHex], ['d', sig.to], ['s', sig.sid], ['v', '1']], content)
  return relay.publish(ev)
}

function bindDataChannel(channel: RTCDataChannel) {
  dc = channel
  channel.binaryType = 'arraybuffer'
  channel.onopen = () => state('connected')
  channel.onclose = () => { state('done'); reset() }
  channel.onerror = () => state('error')
  channel.onmessage = (e) => {
    const data: any = (e as MessageEvent).data
    if (typeof data === 'string') {
      const meta = JSON.parse(data) as DirectFile & { eof?: boolean }
      if (meta.eof) {
        if (incoming && incoming.got === incoming.meta.size) {
          const blob = new Blob(incoming.chunks as BlobPart[], { type: incoming.meta.mime })
          fileHandler?.(blob, incoming.meta)
        }
        incoming = null
        state('done')
      } else {
        incoming = { meta: { name: meta.name, mime: meta.mime, size: meta.size }, chunks: [], got: 0 }
      }
    } else if (incoming) {
      const buf = data as ArrayBuffer
      incoming.chunks.push(buf)
      incoming.got += buf.byteLength
    }
  }
}

// 发起直连发送：先把 offer 发给目标设备，连上后通过 DataChannel 分块传文件。
export async function directSend(file: Blob & { name?: string }, toDeviceId: string): Promise<void> {
  const id = await getIdentity()
  const from = await getDeviceId()
  if (!id || !from) throw new Error('no identity')
  const connection = rtc()
  mySession = randomUuid()
  state('connecting')

  const channel = connection.createDataChannel('nochat-file', { ordered: true })
  bindDataChannel(channel)

  const offer = await connection.createOffer()
  await connection.setLocalDescription(offer)
  await waitIce(connection)
  const ok = await publishSignal({ t: 'offer', sid: mySession, from, to: toDeviceId, sdp: JSON.stringify(connection.localDescription) })
  if (!ok) throw new Error('中继没连上，发不出连接邀请')

  // 等 DataChannel 打开后发文件（收到 answer 后浏览器会触发 onopen）
  channel.onopen = async () => {
    state('connected')
    const meta: DirectFile = { name: file.name || 'file', mime: file.type || 'application/octet-stream', size: file.size }
    channel.send(JSON.stringify(meta))
    // 低版本 iOS 兼容：Blob.arrayBuffer() 是 iOS 14+ 才有，iOS 13 及以下用 FileReader（全版本可用）
    const buf = await new Promise<ArrayBuffer>((resolve, reject) => {
      const fr = new FileReader()
      fr.onload = () => resolve(fr.result as ArrayBuffer)
      fr.onerror = () => reject(fr.error || new Error('read file failed'))
      fr.readAsArrayBuffer(file)
    })
    for (let off = 0; off < buf.byteLength; off += CHUNK) {
      // 简单流控：缓冲过大就等 drains
      while (channel.bufferedAmount > 2 * 1024 * 1024) await new Promise(r => setTimeout(r, 20))
      channel.send(buf.slice(off, Math.min(off + CHUNK, buf.byteLength)))
    }
    channel.send(JSON.stringify({ eof: true }))
  }
}

// 收到直连信令：offer -> 回 answer；answer -> 完成连接。只处理发给本机的。
export async function handleDirectSignal(ev: WireEvent): Promise<boolean> {
  const id = await getIdentity()
  const myId = await getDeviceId()
  if (!id || !myId || ev.pub !== id.edPubHex) return false
  let sig: Signal
  try { sig = JSON.parse(await decryptFrom(id.xSeedHex, ev.content)) } catch { return false }
  if (sig.to !== myId) return false // 不是发给我这台设备的，忽略

  if (sig.t === 'offer') {
    const connection = rtc()
    await connection.setRemoteDescription(JSON.parse(sig.sdp))
    connection.ondatachannel = (e) => bindDataChannel(e.channel)
    const answer = await connection.createAnswer()
    await connection.setLocalDescription(answer)
    await waitIce(connection)
    await publishSignal({ t: 'answer', sid: sig.sid, from: myId, to: sig.from, sdp: JSON.stringify(connection.localDescription) })
    return true
  }
  if (sig.t === 'answer' && sig.sid === mySession && pc) {
    await pc.setRemoteDescription(JSON.parse(sig.sdp))
    return true
  }
  if (sig.t === 'bye') { reset(); return true }
  return false
}

export function reset() {
  try { dc?.close() } catch { /* noop */ }
  try { pc?.close() } catch { /* noop */ }
  dc = null; pc = null; incoming = null; mySession = ''
  state('idle')
}

// WebRTC 是否可用（浏览器能力检测）
export function directAvailable(): boolean {
  return typeof RTCPeerConnection !== 'undefined'
}
