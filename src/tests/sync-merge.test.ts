import { describe, it, expect, beforeEach } from 'vitest'
import { webcrypto } from 'node:crypto'
import 'fake-indexeddb/auto'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity, fromHex } from '../core/crypto'
import * as db from '../core/db'
import * as sync from '../core/sync'
import { relay } from '../core/relay'
import type { Contact, Group, DeviceInfo, SyncSnapshot, WireEvent } from '../core/types'

// ============================================================
// 同步包合并规则（方案 §3.2.5）：rev 大者赢、删除优先、成员/中继取并集、
// 群钥匙按 keyVersion 防重放、快照逐条合并。单库单例，用 deviceId 模拟对端。
// ============================================================

if (!globalThis.crypto) (globalThis as any).crypto = webcrypto

/** 对端设备标识（所有同步包都由「另一台设备」发来） */
const PEER = 'dev-B'

function fakeRelay() {
  ;(relay as any).publish = () => true
  ;(relay as any).hasConnection = () => true
}

async function me(seedHex?: string) {
  const id = await deriveIdentity(seedHex ? fromHex(seedHex) : randomSeed())
  await db.saveIdentity({ ...id, recoveryConfirmed: true, createdAt: Date.now() })
  await db.saveDeviceId('dev-A')
  sync.resetDeviceIdCache()
  return id
}

function contact(pubkey: string, remark = '', addedAt = 1000): Contact {
  return { pubkey, remark, addedAt }
}

function group(id: string, rev = 1): Group {
  return { id, name: '群' + id, announcement: '', key: 'k', keyVersion: rev, members: [], createdAt: 1000 }
}

function device(id: string, rev = 1): DeviceInfo {
  return { id, type: 'desktop', name: '设备' + id, ts: 1000, status: 'active', rev }
}

describe('同步包合并', () => {
  beforeEach(async () => {
    await db.clearAll()
    sync._resetSyncQueue()
    sync.resetDeviceIdCache()
    fakeRelay()
  })

  // ---------- 联系人 ----------

  it('contact put：本地没有时按 rev 采纳并记录水位', async () => {
    await me()
    const c = contact('PUB1', '老王')
    const ok = await sync.mergeContact({ op: 'contact', act: 'put', entry: c, rev: 500, device: PEER })
    expect(ok).toBe(true)
    expect((await db.getContact('PUB1'))?.remark).toBe('老王')
    expect(await db.getSyncRev('contact:PUB1')).toBe(500)
  })

  it('contact put：stale rev 被拒绝，不污染本地', async () => {
    await me()
    // 先以 rev 500 写入
    await sync.mergeContact({ op: 'contact', act: 'put', entry: contact('PUB2', 'a'), rev: 500, device: PEER })
    // 再来一条 rev 更小的，必须忽略
    const ok = await sync.mergeContact({ op: 'contact', act: 'put', entry: contact('PUB2', 'b'), rev: 400, device: PEER })
    expect(ok).toBe(false)
    expect((await db.getContact('PUB2'))?.remark).toBe('a')
    expect(await db.getSyncRev('contact:PUB2')).toBe(500)
  })

  it('contact put：本地已有时 remark 按 rev 大者赢，相等不覆盖', async () => {
    await me()
    await db.putContact(contact('PUB3', '旧', 1000))
    await db.setSyncRev('contact:PUB3', 100)
    // 新 rev → 覆盖 remark
    expect(await sync.mergeContact({ op: 'contact', act: 'put', entry: contact('PUB3', '新'), rev: 200, device: PEER })).toBe(true)
    expect((await db.getContact('PUB3'))?.remark).toBe('新')
    // 相等 rev → 不覆盖（稳定）
    expect(await sync.mergeContact({ op: 'contact', act: 'put', entry: contact('PUB3', '又'), rev: 200, device: PEER })).toBe(false)
    expect((await db.getContact('PUB3'))?.remark).toBe('新')
  })

  it('contact profile：updatedAt 大者赢，旧资料不能覆盖新资料', async () => {
    await me()
    await db.putContact({ ...contact('PUB4', '', 1000), profile: { pubkey: 'PUB4', xpub: 'x', displayName: '新', realName: '', avatar: '', bio: '', sig: '', updatedAt: 900 } })
    await db.setSyncRev('contact:PUB4', 100)
    const stale = { pubkey: 'PUB4', xpub: 'x', displayName: '旧', realName: '', avatar: '', bio: '', sig: '', updatedAt: 100 }
    // rev 大但资料更旧 → profile 不覆盖
    const ok = await sync.mergeContact({ op: 'contact', act: 'put', entry: { ...contact('PUB4', '', 1000), profile: stale }, rev: 500, device: PEER })
    expect(ok).toBe(false)
    expect((await db.getContact('PUB4'))?.profile?.displayName).toBe('新')
  })

  it('contact del：删除优先，stale 删除被拒', async () => {
    await me()
    await db.putContact(contact('PUB5', 'x', 1000))
    await db.setSyncRev('contact:PUB5', 100)
    // 删除的 rev 必须比添加的 addedAt 新，否则视为「删在加之前」忽略
    expect(await sync.mergeContact({ op: 'contact', act: 'del', pubkey: 'PUB5', rev: 1500, device: PEER })).toBe(true)
    expect(await db.getContact('PUB5')).toBeUndefined()
    // 再把 rev 更小的删除发回来 → 拒绝（已被更高水位挡住）
    await db.putContact(contact('PUB6', 'y', 1000))
    await db.setSyncRev('contact:PUB6', 900)
    expect(await sync.mergeContact({ op: 'contact', act: 'del', pubkey: 'PUB6', rev: 800, device: PEER })).toBe(false)
    expect(await db.getContact('PUB6')).toBeTruthy()
  })

  it('contact del：删除后更高的 put 能加回来', async () => {
    await me()
    await db.putContact(contact('PUB7', 'x', 1000))
    await db.setSyncRev('contact:PUB7', 100)
    await sync.mergeContact({ op: 'contact', act: 'del', pubkey: 'PUB7', rev: 1500, device: PEER })
    const ok = await sync.mergeContact({ op: 'contact', act: 'put', entry: contact('PUB7', 'x'), rev: 2000, device: PEER })
    expect(ok).toBe(true)
    expect(await db.getContact('PUB7')).toBeTruthy()
  })

  // ---------- 群 ----------

  it('group put：name/announcement 按 rev；成员取并集；keyVersion 防重放', async () => {
    await me()
    const g = group('G1', 1)
    g.members = [{ pubkey: 'M1', invitedBy: 'me' }]
    await sync.mergeGroup({ op: 'group', act: 'put', entry: g, rev: 500, device: PEER })
    let local = await db.getGroup('G1')
    expect(local?.name).toBe('群G1')

    // 新群信息：改名 + 加成员 + 换钥匙
    const next: Group = { ...g, name: '新名', announcement: '公告', members: [{ pubkey: 'M2', invitedBy: 'me' }], key: 'k2', keyVersion: 2 }
    expect(await sync.mergeGroup({ op: 'group', act: 'put', entry: next, rev: 600, device: PEER })).toBe(true)
    local = await db.getGroup('G1')
    expect(local?.name).toBe('新名')
    expect(local?.announcement).toBe('公告')
    expect(local?.members.map(m => m.pubkey).sort()).toEqual(['M1', 'M2'])
    expect(local?.key).toBe('k2')

    // 旧钥匙重放（keyVersion 更小）→ 不覆盖（name/成员都不变，只有 key 旧）
    expect(await sync.mergeGroup({ op: 'group', act: 'put', entry: { ...next, key: 'k0', keyVersion: 1 }, rev: 700, device: PEER })).toBe(false)
    expect((await db.getGroup('G1'))?.key).toBe('k2')
  })

  it('group del：删除群并清掉该会话消息', async () => {
    await me()
    await db.putGroup(group('G2', 1))
    await db.putMessage({ id: 'm1', convId: 'G2', kind: 'group', from: 'me', to: 'G2', type: 'text', plaintext: 'hi', ciphertext: 'c', ts: 1, status: 'sent' })
    await db.setSyncRev('group:G2', 100)
    expect(await sync.mergeGroup({ op: 'group', act: 'del', id: 'G2', rev: 500, device: PEER })).toBe(true)
    expect(await db.getGroup('G2')).toBeUndefined()
    expect(await db.listMessages('G2')).toHaveLength(0)
  })

  // ---------- 设置 ----------

  it('setting msgBackupEnabled：rev 大者赢，stale 忽略', async () => {
    await me()
    // 备份恒开：老设备发来的「关闭」包仍可推进水位，但本地读取恒为 true
    expect(await sync.mergeSetting({ op: 'setting', key: 'msgBackupEnabled', value: false, rev: 500, device: PEER })).toBe(true)
    expect(await db.getMsgBackupEnabled()).toBe(true)
    // 更旧 rev 被拒（连水位都不推进）
    expect(await sync.mergeSetting({ op: 'setting', key: 'msgBackupEnabled', value: false, rev: 100, device: PEER })).toBe(false)
    expect(await db.getMsgBackupEnabled()).toBe(true)
  })

  it('setting relays：取并集，enabled 差异能改', async () => {
    await me()
    // 2026-12-14 转话站改加密库（relay-vault）：地址只接受 ws/wss，测试数据随实现改口径
    await db.putRelay({ url: 'wss://a.test', enabled: true })
    expect(await sync.mergeSetting({ op: 'setting', key: 'relays', value: [{ url: 'wss://b.test', enabled: true }, { url: 'wss://c.test', enabled: false }], rev: 500, device: PEER })).toBe(true)
    // me() 建身份时会预置默认中继池；只校验本用例的 .test 测试项并集
    const urls = (await db.listRelays()).map(r => r.url).filter(u => u.endsWith('.test')).sort()
    expect(urls).toEqual(['wss://a.test', 'wss://b.test', 'wss://c.test'])
    const c = (await db.listRelays()).find(r => r.url === 'wss://c.test')!
    expect(c.enabled).toBe(false)
    // 相同集合 → 无变化
    expect(await sync.mergeSetting({ op: 'setting', key: 'relays', value: [{ url: 'wss://a.test', enabled: true }, { url: 'wss://b.test', enabled: true }, { url: 'wss://c.test', enabled: false }], rev: 600, device: PEER })).toBe(false)
  })

  it('setting theme：非法值被拒，合法值写入本机偏好', async () => {
    await me()
    // node 无 localStorage → 注入内存实现，方便验证
    const store: Record<string, string> = {}
    ;(globalThis as any).localStorage = {
      getItem: (k: string) => (k in store ? store[k] : null),
      setItem: (k: string, v: string) => { store[k] = String(v) },
      removeItem: (k: string) => { delete store[k] },
      clear: () => { for (const k in store) delete store[k] }
    }
    expect(await sync.mergeSetting({ op: 'setting', key: 'theme', value: 'neon', rev: 500, device: PEER })).toBe(false)
    expect(store['nochat-theme']).toBeUndefined()
    expect(await sync.mergeSetting({ op: 'setting', key: 'theme', value: 'dark', rev: 600, device: PEER })).toBe(true)
    expect(store['nochat-theme']).toBe('dark')
    ;(globalThis as any).localStorage = undefined
  })

  // ---------- 设备清单 ----------

  it('device：rev 大者赢；移出状态不被旧数据复活', async () => {
    await me()
    await sync.mergeDevice({ op: 'device', entry: device('D1', 10), rev: 100, device: PEER })
    expect(await sync.mergeDevice({ op: 'device', entry: device('D1', 10), rev: 50, device: PEER })).toBe(false)
    expect((await db.listDevices()).find(d => d.id === 'D1')?.name).toBe('设备D1')

    // 更高 rev 把它移出
    expect(await sync.mergeDevice({ op: 'device', entry: { ...device('D1', 10), status: 'removed' }, rev: 200, device: PEER })).toBe(true)
    expect((await db.listDevices()).find(d => d.id === 'D1')?.status).toBe('removed')
    // 旧的 active 包不能复活它
    expect(await sync.mergeDevice({ op: 'device', entry: device('D1', 10), rev: 150, device: PEER })).toBe(false)
    expect((await db.listDevices()).find(d => d.id === 'D1')?.status).toBe('removed')
  })

  // ---------- 快照 ----------

  it('snapshot：本机为空时整体采纳，且跳过对端设备条目自身', async () => {
    await me()
    const snap: SyncSnapshot = {
      op: 'snapshot',
      contacts: [contact('C1', '甲', 1), contact('C2', '乙', 2)],
      groups: [group('G1', 1)],
      settings: { msgBackupEnabled: true },
      devices: [device('D1', 1)],
      rev: 900,
      device: PEER
    }
    expect(await sync.applySnapshot(snap)).toBe(true)
    expect((await db.listContacts()).map(c => c.pubkey).sort()).toEqual(['C1', 'C2'])
    expect(await db.getGroup('G1')).toBeTruthy()
    expect(await db.getMsgBackupEnabled()).toBe(true)
    // 对端设备入清单
    expect((await db.listDevices()).find(d => d.id === 'D1')).toBeTruthy()
    // 水位记录，避免重复拉
    expect(await db.getSyncRev('contact:C1')).toBe(900)
  })

  it('snapshot：本机已有数据时逐条合并，stale 快照不改动本地', async () => {
    await me()
    await db.putContact(contact('C1', '旧', 1000))
    await db.setSyncRev('contact:C1', 5000)
    const snap: SyncSnapshot = {
      op: 'snapshot',
      contacts: [contact('C1', '试图覆盖', 1)],
      groups: [],
      settings: {},
      devices: [],
      rev: 100,
      device: PEER
    }
    expect(await sync.applySnapshot(snap)).toBe(false)
    expect((await db.getContact('C1'))?.remark).toBe('旧')
  })

  it('receiveSyncPacket：自己发的包直接丢弃（防回声）', async () => {
    await me()
    const local = await sync.myDeviceId()
    expect(await sync.receiveSyncPacket({ op: 'contact', act: 'put', entry: contact('C9'), rev: 9999, device: local })).toBe(false)
    expect(await db.getContact('C9')).toBeUndefined()
  })

  it('buildSnapshot：带出通讯录/群/设置/设备清单与最大水位', async () => {
    await me()
    await db.putContact(contact('C1', '甲', 1))
    await db.setSyncRev('contact:C1', 700)
    await db.putRelay({ url: 'https://x', enabled: true })
    await db.saveDevices([device('D1', 1)])
    const snap = await sync.buildSnapshot()
    expect(snap.op).toBe('snapshot')
    expect(snap.device).toBe('dev-A')
    expect(snap.contacts.map(c => c.pubkey)).toContain('C1')
    expect(snap.rev).toBe(700)
    expect(snap.devices.find(d => d.id === 'D1')).toBeTruthy()
  })
})
