import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// 扫码落地的「安装状态判断」逻辑：
// 已装（standalone / navigator.standalone）→ 显示「已装到桌面」；
// 未装但有 beforeinstallprompt → 显示一键安装；
// 都没有 → 显示手动安装引导。
// install.ts 的 getInstallState 是这套判断的核心，这里用不同「设备角色」的 window 模拟验证。
function loadInstallFresh(win: any) {
  vi.resetModules()
  vi.stubGlobal('window', win)
  return import('../core/install')
}

describe('扫码落地 · 安装状态判断（多设备角色）', () => {
  beforeEach(() => { vi.restoreAllMocks() })
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('角色：已安装 PWA 的用户（standalone）→ isInstalled=true', async () => {
    const m = await loadInstallFresh({
      addEventListener: vi.fn(),
      matchMedia: (q: string) => ({ matches: q === '(display-mode: standalone)' }),
      navigator: {}
    })
    expect(m.getInstallState().installed).toBe(true)
  })

  it('角色：iOS 已添加到主屏（navigator.standalone）→ isInstalled=true', async () => {
    const m = await loadInstallFresh({
      addEventListener: vi.fn(),
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: true }
    })
    expect(m.getInstallState().installed).toBe(true)
  })

  it('角色：浏览器里首次扫码的未安装用户 → isInstalled=false，无 prompt', async () => {
    const m = await loadInstallFresh({
      addEventListener: vi.fn(),
      matchMedia: () => ({ matches: false }),
      navigator: {}
    })
    const s = m.getInstallState()
    expect(s.installed).toBe(false)
    expect(s.prompt).toBe(null)
  })

  it('角色：浏览器支持一键安装（beforeinstallprompt 来了）→ prompt 可用', async () => {
    let captured: ((e: any) => void) | null = null
    const m = await loadInstallFresh({
      addEventListener: (ev: string, fn: any) => { if (ev === 'beforeinstallprompt') captured = fn },
      matchMedia: () => ({ matches: false }),
      navigator: {}
    })
    m.startInstallWatch()
    const fakePrompt = { prompt: vi.fn().mockResolvedValue(undefined), userChoice: Promise.resolve({ outcome: 'accepted' }) }
    captured!({ preventDefault: vi.fn(), ...fakePrompt } as any)
    expect(m.getInstallState().prompt).not.toBe(null)
    const outcome = await m.doInstall()
    expect(outcome).toBe('accepted')
  })
})
