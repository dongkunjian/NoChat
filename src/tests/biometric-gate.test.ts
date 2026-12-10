import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// 刷脸死锁回归测试。
// Bug：WebAuthn 的 allowCredentials 不限制 transports 时，浏览器启用跨设备验证（hybrid），
// 弹出「用手机摄像头刷脸」；但手机上没有这个本机凭证 → 永远卡死。
// 修复：显式 transports: ['internal']，只用本机平台验证器。
describe('刷脸门禁：只用本机验证器，不弹手机摄像头', () => {
  const store = new Map<string, string>()
  const lsMock = {
    getItem: (k: string) => store.has(k) ? store.get(k)! : null,
    setItem: (k: string, v: string) => { store.set(k, v) },
    removeItem: (k: string) => { store.delete(k) },
    clear: () => store.clear()
  }
  beforeEach(() => {
    vi.resetModules()
    store.clear()
    vi.stubGlobal('localStorage', lsMock)
    vi.stubGlobal('location', { hostname: 'localhost' })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('unlockWithBiometric 必须把凭证钉死在 internal，禁止 hybrid 跨设备验证', async () => {
    let captured: any = null
    const getMock = vi.fn(async (opts: any) => { captured = opts; return {} as any })
    vi.stubGlobal('navigator', {
      credentials: { get: getMock }
    })
    localStorage.setItem('biometric-credential', 'AQIDBA')
    const bio = await import('../core/biometric')
    const ok = await bio.unlockWithBiometric()
    expect(ok).toBe(true)
    expect(getMock).toHaveBeenCalledOnce()
    const cred = captured.publicKey.allowCredentials[0]
    expect(cred.transports).toContain('internal')
    expect(cred.transports).not.toContain('hybrid')
    expect(captured.publicKey.userVerification).toBe('required')
    localStorage.removeItem('biometric-credential')
  })

  it('没有本机凭证时 unlockWithBiometric 返回 false（UI 会引导身份码）', async () => {
    localStorage.removeItem('biometric-credential')
    const getMock = vi.fn(async () => ({}) as any)
    vi.stubGlobal('navigator', { credentials: { get: getMock } })
    const bio = await import('../core/biometric')
    expect(await bio.unlockWithBiometric()).toBe(false)
    expect(getMock).not.toHaveBeenCalled()
  })
})
