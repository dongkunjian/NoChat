import { describe, it, expect, beforeEach, vi } from 'vitest'
import { PRIVACY_PREF_KEY, PRIVACY_DEFAULTS, readPrivacyPrefs, writePrivacyPrefs } from '../core/privacy-prefs'

const store = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
} as Storage)

describe('隐私偏好 · 真实可切换并持久化', () => {
  beforeEach(() => store.clear())

  it('默认全开（与设计稿「默认已经很保守」一致）', () => {
    expect(readPrivacyPrefs()).toEqual(PRIVACY_DEFAULTS)
    expect(PRIVACY_DEFAULTS.byNC).toBe(true)
    expect(PRIVACY_DEFAULTS.byQR).toBe(true)
    expect(PRIVACY_DEFAULTS.inPlaza).toBe(true)
    expect(PRIVACY_DEFAULTS.preview).toBe(true)
    expect(PRIVACY_DEFAULTS.readReceipt).toBe(true)
    expect(PRIVACY_DEFAULTS.offlineMsg).toBe(true)
  })

  it('写入后读回一致（关掉已读回执 / 预览会真的生效）', () => {
    writePrivacyPrefs({ ...PRIVACY_DEFAULTS, readReceipt: false, preview: false })
    const p = readPrivacyPrefs()
    expect(p.readReceipt).toBe(false)
    expect(p.preview).toBe(false)
    expect(p.byNC).toBe(true)
  })

  it('兼容旧版存储字段 searchableByNC（平滑迁移）', () => {
    localStorage.setItem(PRIVACY_PREF_KEY, JSON.stringify({ searchableByNC: false, showOnline: true }))
    const p = readPrivacyPrefs()
    expect(p.byNC).toBe(false)
    expect(p.byQR).toBe(true)
  })

  it('坏数据不炸，回落默认值', () => {
    localStorage.setItem(PRIVACY_PREF_KEY, '{not json')
    expect(readPrivacyPrefs()).toEqual(PRIVACY_DEFAULTS)
  })
})
