import { describe, it, expect, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { canCreateIdentity } from '../core/device'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
const ANDROID = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36'
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15'
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36'

function setUA(ua: string, touchPoints = 0): void {
  vi.stubGlobal('navigator', { userAgent: ua, maxTouchPoints: touchPoints })
}

afterEach(() => { vi.unstubAllGlobals() })

describe('消费端硬闸 · 只有手机能新建身份（2026-12-15 全局审查整改）', () => {
  it('手机（iPhone / Android）可以创建身份', () => {
    setUA(IPHONE, 5); expect(canCreateIdentity()).toBe(true)
    setUA(ANDROID, 5); expect(canCreateIdentity()).toBe(true)
  })

  it('PC / 平板一律不允许创建身份，只能接入已有身份', () => {
    setUA(WINDOWS); expect(canCreateIdentity()).toBe(false)
    setUA(MAC); expect(canCreateIdentity()).toBe(false)
    setUA(LINUX); expect(canCreateIdentity()).toBe(false)
    setUA(IPAD, 5); expect(canCreateIdentity()).toBe(false)
  })

  it('身份入口 / 创建页都接了这个硬闸（不接受直连 URL 绕过）', () => {
    const entry = readFileSync('src/views/IdentityView.vue', 'utf8')
    const create = readFileSync('src/views/IdentityCreateView.vue', 'utf8')
    expect(entry).toMatch(/canCreateIdentity\(\)/)
    expect(create).toMatch(/canCreateIdentity\(\)/)
    expect(create).toMatch(/if \(allowed\) void ensureIdentity\(\)/)
  })
})
