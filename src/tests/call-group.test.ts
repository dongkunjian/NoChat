import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearAll, saveIdentity, type StoredIdentity } from '../core/db'
import { deriveIdentity, encryptFor } from '../core/crypto'
import { randomSeed } from '../core/mnemonic'
import { buildSignedEvent } from '../core/events'
import { EVENT_KIND, TAGS } from '../core/types'
import { relay } from '../core/relay'
import {
  GroupRoster, GroupSignalDedupe, GroupCallEngine,
  MAX_GROUP_SIZE, GROUP_MEMBER_TIMEOUT_MS, GROUP_SIGNAL_VERSION,
  groupSessionId, encodeGroupSignal, decodeGroupSignal, buildGroupSignalTags,
  groupSignalDedupeKey, handleGroupSignalEvent, getPendingGroupInvite,
  clearPendingGroupInvite,
  type GroupSignalPayload, type GroupSignaler
} from '../core/call-group'

const SELF = 'f'.repeat(64)
const ENGINE_SELF = '0'.repeat(64)
const P1 = 'a'.repeat(64)
const P2 = 'b'.repeat(64)
const P3 = 'c'.repeat(64)
const P4 = 'd'.repeat(64)
const XPUB = '1'.repeat(64)

function signalPayload(over: Partial<GroupSignalPayload> = {}): GroupSignalPayload {
  return {
    v: '1',
    groupId: 'group-1',
    from: P1,
    fromXPub: XPUB,
    to: SELF,
    kind: 'join',
    sid: groupSessionId('group-1'),
    video: false,
    name: '张三',
    ts: 1000,
    ...over
  }
}

class FakePc {
  signalingState: RTCSignalingState = 'stable'
  iceGatheringState: RTCIceGatheringState = 'complete'
  connectionState: RTCPeerConnectionState = 'new'
  iceConnectionState: RTCIceConnectionState = 'new'
  localDescription: RTCSessionDescription | null = null
  remoteDescription: RTCSessionDescription | null = null
  onicecandidate: ((ev: RTCPeerConnectionIceEvent) => void) | null = null
  ontrack: ((ev: RTCTrackEvent) => void) | null = null
  onconnectionstatechange: ((ev: Event) => void) | null = null
  oniceconnectionstatechange: ((ev: Event) => void) | null = null
  addTrack = vi.fn()
  close = vi.fn()
  addEventListener = vi.fn()
  removeEventListener = vi.fn()
  addIceCandidate = vi.fn(async () => undefined)
  async createOffer(): Promise<RTCSessionDescriptionInit> { return { type: 'offer', sdp: 'offer-sdp' } }
  async createAnswer(): Promise<RTCSessionDescriptionInit> { return { type: 'answer', sdp: 'answer-sdp' } }
  async setLocalDescription(desc: RTCSessionDescriptionInit): Promise<void> {
    this.localDescription = desc as RTCSessionDescription
  }
  async setRemoteDescription(desc: RTCSessionDescriptionInit): Promise<void> {
    this.remoteDescription = desc as RTCSessionDescription
  }
}

function fakeStream() {
  const track = { kind: 'audio', enabled: true, stop: vi.fn() }
  const stream = {
    getTracks: () => [track],
    getAudioTracks: () => [track]
  } as unknown as MediaStream
  return { stream, track }
}

async function makeIdentity(): Promise<StoredIdentity> {
  const keys = await deriveIdentity(randomSeed())
  return { ...keys, recoveryConfirmed: true, createdAt: Date.now() }
}

describe('多人通话 mesh · 信令编解码', () => {
  afterEach(() => vi.restoreAllMocks())

  it('offer/answer/ice/leave 都能 JSON 往返且字段不丢', () => {
    const offer = signalPayload({ kind: 'offer', sdp: 'v=0-offer' })
    const decoded = decodeGroupSignal(encodeGroupSignal(offer))
    expect(decoded).toMatchObject({
      v: GROUP_SIGNAL_VERSION,
      groupId: 'group-1', from: P1, to: SELF, kind: 'offer',
      sid: groupSessionId('group-1'), sdp: 'v=0-offer'
    })
    expect(decoded?.fromXPub).toBe(XPUB)

    const ice = signalPayload({
      kind: 'ice',
      candidate: { candidate: 'candidate:1 1 udp 1 1.2.3.4 5000 typ host', sdpMid: '0', sdpMLineIndex: 0 }
    })
    expect(decodeGroupSignal(encodeGroupSignal(ice))?.candidate?.candidate).toContain('candidate:1')

    const leave = signalPayload({ kind: 'leave' })
    expect(decodeGroupSignal(encodeGroupSignal(leave))?.kind).toBe('leave')
  })

  it('缺字段/未知 kind/offer 缺 sdp/ice 缺 candidate 一律拒绝', () => {
    expect(decodeGroupSignal('')).toBeNull()
    expect(decodeGroupSignal('{}')).toBeNull()
    expect(decodeGroupSignal(JSON.stringify({ ...signalPayload(), v: '2' }))).toBeNull()
    expect(decodeGroupSignal(JSON.stringify({ ...signalPayload(), kind: 'hack' }))).toBeNull()
    expect(decodeGroupSignal(JSON.stringify({ ...signalPayload(), kind: 'offer' }))).toBeNull()
    expect(decodeGroupSignal(JSON.stringify({ ...signalPayload(), kind: 'ice' }))).toBeNull()
    expect(decodeGroupSignal(JSON.stringify({ ...signalPayload(), ts: 'now' }))).toBeNull()
  })

  it('标签保留 p/s，并新增 g=groupId', () => {
    const p = signalPayload({ kind: 'offer', sdp: 'sdp' })
    expect(buildGroupSignalTags(p)).toEqual([
      [TAGS.recipient, SELF],
      [TAGS.shard, groupSessionId('group-1')],
      [TAGS.version, '1'],
      [TAGS.group, 'group-1']
    ])
  })

  it('去重键区分 ICE candidate，同一条 join 重复会被识别', () => {
    const join = signalPayload({ to: ENGINE_SELF })
    const d = new GroupSignalDedupe(4)
    expect(d.isDuplicate(join)).toBe(false)
    expect(d.isDuplicate({ ...join })).toBe(true)
    expect(d.size).toBe(1)

    const ice1 = signalPayload({ kind: 'ice', candidate: { candidate: 'c1', sdpMid: '0', sdpMLineIndex: 0 } })
    const ice2 = signalPayload({ kind: 'ice', candidate: { candidate: 'c2', sdpMid: '0', sdpMLineIndex: 0 } })
    expect(groupSignalDedupeKey(ice1)).not.toBe(groupSignalDedupeKey(ice2))
    expect(d.isDuplicate(ice1)).toBe(false)
    expect(d.isDuplicate(ice2)).toBe(false)
  })
})

describe('多人通话 mesh · 成员表（纯逻辑）', () => {
  it('最多 4 人（含自己），重复加入只更新不膨胀', () => {
    const roster = new GroupRoster(SELF, MAX_GROUP_SIZE)
    expect(roster.maxRemotes).toBe(3)
    expect(roster.add({ edPub: P1, xPub: XPUB, name: '甲' })).toMatchObject({ ok: true, added: true })
    expect(roster.add({ edPub: P2 }).added).toBe(true)
    expect(roster.add({ edPub: P3 }).added).toBe(true)
    expect(roster.add({ edPub: P4 })).toMatchObject({ ok: false, added: false, reason: 'full' })
    expect(roster.size).toBe(3)

    const again = roster.add({ edPub: P1, name: '甲（改名）' })
    expect(again).toMatchObject({ ok: true, added: false, reason: 'duplicate' })
    expect(roster.size).toBe(3)
    expect(roster.get(P1)?.name).toBe('甲（改名）')
  })

  it('自己、非法公钥、重复成员都不会占位', () => {
    const roster = new GroupRoster(SELF)
    expect(roster.add({ edPub: SELF })).toMatchObject({ ok: false, reason: 'self' })
    expect(roster.add({ edPub: 'not-a-pubkey' })).toMatchObject({ ok: false, reason: 'invalid' })
    expect(roster.size).toBe(0)
  })

  it('成员超时清理：边界前保留，超过 30 秒移除', () => {
    const roster = new GroupRoster(SELF)
    roster.add({ edPub: P1 }, 1_000)
    expect(roster.sweep(1_000 + GROUP_MEMBER_TIMEOUT_MS)).toEqual([])
    expect(roster.sweep(1_000 + GROUP_MEMBER_TIMEOUT_MS + 1)).toEqual([P1])
    expect(roster.size).toBe(0)
  })

  it('离开清理只删目标，不影响其他成员', () => {
    const roster = new GroupRoster(SELF)
    roster.add({ edPub: P1 })
    roster.add({ edPub: P2 })
    expect(roster.remove(P1)).toBe(true)
    expect(roster.remove(P1)).toBe(false)
    expect(roster.list().map(m => m.edPub)).toEqual([P2])
  })
})

describe('多人通话 mesh · 引擎（mock 信令，不打网络）', () => {
  let sent: { to: string; payload: GroupSignalPayload }[] = []
  let sentSignal: GroupSignaler

  beforeEach(() => {
    sent = []
    sentSignal = async (to, payload) => {
      sent.push({ to: to.edPub, payload })
      return true
    }
  })

  function engine(createPeer = () => new FakePc() as unknown as RTCPeerConnection) {
    return new GroupCallEngine({
      selfEdPub: ENGINE_SELF,
      selfXPub: XPUB,
      groupId: 'group-1',
      video: false,
      signal: sentSignal,
      createPeer
    })
  }

  it('每个远端一条 RTCPeerConnection，超出 4 人的成员被拒绝', async () => {
    const factory = vi.fn(() => new FakePc() as unknown as RTCPeerConnection)
    const e = engine(factory)
    const { stream } = fakeStream()
    await e.start([{ edPub: P1, xPub: XPUB }, { edPub: P2, xPub: XPUB }, { edPub: P3, xPub: XPUB }, { edPub: P4, xPub: XPUB }], stream)
    await new Promise(r => setTimeout(r, 0))

    expect(e.getParticipants()).toHaveLength(3)
    expect(factory).toHaveBeenCalledTimes(3)
    expect(e.getPeerConnection(P1)).toBeTruthy()
    expect(e.getPeerConnection(P2)).toBeTruthy()
    expect(e.getPeerConnection(P3)).toBeTruthy()
    expect(e.getPeerConnection(P4)).toBeUndefined()
    expect(sent.filter(s => s.payload.kind === 'join')).toHaveLength(3)
    expect(sent.filter(s => s.payload.kind === 'offer')).toHaveLength(3)
  })

  it('已有本地 offer 时，迟到成员会收到重发的 SDP（不重复 createOffer）', async () => {
    const pc = new FakePc()
    pc.signalingState = 'have-local-offer'
    pc.localDescription = { type: 'offer', sdp: 'cached-offer-sdp' } as RTCSessionDescription
    const createOffer = vi.spyOn(pc, 'createOffer')
    const e = engine(() => pc as unknown as RTCPeerConnection)
    await e.start([{ edPub: P1, xPub: XPUB }], null)
    await new Promise(r => setTimeout(r, 0))

    const offers = sent.filter(s => s.payload.kind === 'offer')
    expect(offers).toHaveLength(1)
    expect(offers[0].payload.sdp).toContain('cached-offer-sdp')
    expect(createOffer).not.toHaveBeenCalled()
  })

  it('重复 join 被去重，不会新增成员', async () => {
    const e = engine()
    await e.start([], null)
    const join = signalPayload({ to: ENGINE_SELF })
    expect(await e.handleSignal(join)).toBe(true)
    expect(e.getParticipants()).toHaveLength(1)
    const count = sent.length
    expect(await e.handleSignal({ ...join })).toBe(true)
    expect(e.getParticipants()).toHaveLength(1)
    expect(sent.length).toBe(count)
  })

  it('收到 leave 后关闭连接并清空成员', async () => {
    const e = engine()
    await e.start([{ edPub: P1, xPub: XPUB }], null)
    const pc = e.getPeerConnection(P1)
    expect(pc).toBeTruthy()
    expect(await e.handleSignal(signalPayload({ kind: 'leave', to: ENGINE_SELF }))).toBe(true)
    expect(e.getParticipants()).toHaveLength(0)
    expect(e.getPeerConnection(P1)).toBeUndefined()
    expect((pc as unknown as FakePc).close).toHaveBeenCalled()
  })

  it('本地挂断给所有成员发 leave 并清空本地/远端流', async () => {
    const e = engine()
    const { stream } = fakeStream()
    await e.start([{ edPub: P1, xPub: XPUB }, { edPub: P2, xPub: XPUB }], stream)
    expect(e.getParticipants()).toHaveLength(2)
    e.leave()
    expect(e.getParticipants()).toHaveLength(0)
    expect(e.getRemoteStreams().size).toBe(0)
    expect(e.getLocalStream()).toBeNull()
    expect(sent.filter(s => s.payload.kind === 'leave')).toHaveLength(2)
    expect(e.getState()).toBe('ended')
  })

  it('超时扫描会关闭超时成员的连接', async () => {
    let now = 1_000
    const e = new GroupCallEngine({
      selfEdPub: ENGINE_SELF, selfXPub: XPUB, groupId: 'group-1', video: false,
      signal: sentSignal, createPeer: () => new FakePc() as unknown as RTCPeerConnection,
      now: () => now
    })
    await e.start([{ edPub: P1, xPub: XPUB }], null)
    const pc = e.getPeerConnection(P1)
    now += GROUP_MEMBER_TIMEOUT_MS + 1
    expect(e.sweep()).toEqual([P1])
    expect(e.getParticipants()).toHaveLength(0)
    expect((pc as unknown as FakePc).close).toHaveBeenCalled()
  })
})

describe('多人通话 mesh · 1050 事件接线', () => {
  beforeEach(async () => {
    await clearAll()
    clearPendingGroupInvite()
  })
  afterEach(() => vi.restoreAllMocks())

  it('加密 join 事件带 g 标签时进入群来电待处理，不自动接听', async () => {
    const self = await makeIdentity()
    // 用固定 xpub 不现实（需与私钥匹配），这里改用真实身份公钥来做解密。
    await saveIdentity(self)
    const sender = await makeIdentity()
    const publishSpy = vi.spyOn(relay, 'publish').mockReturnValue(true)
    const payload = signalPayload({ to: self.edPubHex, fromXPub: sender.xPubHex, from: sender.edPubHex })
    const content = await encryptFor(self.xPubHex, encodeGroupSignal(payload))
    const tags = buildGroupSignalTags(payload)
    const ev = await buildSignedEvent(sender.edSeedHex, sender.edPubHex, EVENT_KIND.CALL_SIGNAL, tags, content)

    expect(await handleGroupSignalEvent(ev)).toBe(true)
    expect(getPendingGroupInvite()).toMatchObject({
      groupId: 'group-1',
      fromPub: sender.edPubHex,
      fromXPub: sender.xPubHex,
      sid: groupSessionId('group-1')
    })
    expect(publishSpy).not.toHaveBeenCalled()
  })

  it('没有 g 标签的 CALL_SIGNAL 留给 1:1，群模块不处理', async () => {
    const self = await makeIdentity()
    await saveIdentity(self)
    const sender = await makeIdentity()
    const payload = signalPayload({ to: self.edPubHex, fromXPub: sender.xPubHex, from: sender.edPubHex })
    const content = await encryptFor(self.xPubHex, encodeGroupSignal(payload))
    const tags = buildGroupSignalTags(payload).filter(t => t[0] !== TAGS.group)
    const ev = await buildSignedEvent(sender.edSeedHex, sender.edPubHex, EVENT_KIND.CALL_SIGNAL, tags, content)
    expect(await handleGroupSignalEvent(ev)).toBe(false)
    expect(getPendingGroupInvite()).toBeNull()
  })
})
