import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  UPGRADE_PENDING_KEY, clearUpgradePending, readUpgradePending, resolveUpgradeDone, runUpgrade,
} from '../core/upgrade'

const store = new Map<string, string>()

beforeEach(() => {
  store.clear()
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  } as Storage)
})

afterEach(() => { vi.unstubAllGlobals() })

describe('应用内升级 · 只报真实阶段、只认真实版本', () => {
  it('没有升级标记 → 不显示完成态', () => {
    expect(readUpgradePending()).toBeNull()
    expect(resolveUpgradeDone('0.6.6')).toBeNull()
  })

  it('版本没变 → 不算完成，并清掉标记（绝不假装成功）', () => {
    store.set(UPGRADE_PENDING_KEY, JSON.stringify({ from: '0.6.6', target: '0.6.7' }))
    expect(resolveUpgradeDone('0.6.6')).toBeNull()
    expect(store.has(UPGRADE_PENDING_KEY)).toBe(false)
  })

  it('只升到一半（< 目标）→ 不显示完成，标记保留等下一次', () => {
    store.set(UPGRADE_PENDING_KEY, JSON.stringify({ from: '0.6.6', target: '0.6.8' }))
    expect(resolveUpgradeDone('0.6.7')).toBeNull()
    expect(store.has(UPGRADE_PENDING_KEY)).toBe(true)
  })

  it('版本真的变了且达到目标 → 返回新版本并清掉标记', () => {
    store.set(UPGRADE_PENDING_KEY, JSON.stringify({ from: '0.6.6', target: '0.6.7' }))
    expect(resolveUpgradeDone('0.6.7')).toBe('0.6.7')
    expect(store.has(UPGRADE_PENDING_KEY)).toBe(false)
  })

  it('不支持 SW → 明确失败 unsupported，不写完成标记', async () => {
    vi.stubGlobal('navigator', {})
    const r = await runUpgrade()
    expect(r).toEqual({ ok: false, reason: 'unsupported' })
    expect(store.has(UPGRADE_PENDING_KEY)).toBe(false)
  })

  it('SW 未注册 → no-registration，不假装更新', async () => {
    vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => null } })
    const r = await runUpgrade()
    expect(r).toEqual({ ok: false, reason: 'no-registration' })
    expect(store.has(UPGRADE_PENDING_KEY)).toBe(false)
  })

  it('reg.update() 抛错 → update-failed，且阶段回调停在 verifying 之前/处', async () => {
    const stages: string[] = []
    vi.stubGlobal('navigator', {
      serviceWorker: {
        getRegistration: async () => ({ update: async () => { throw new Error('net') } }),
      },
    })
    const r = await runUpgrade({ onStage: s => stages.push(s) })
    expect(r).toEqual({ ok: false, reason: 'update-failed' })
    expect(stages).toEqual(['downloading', 'verifying'])
    expect(store.has(UPGRADE_PENDING_KEY)).toBe(false)
  })
})
