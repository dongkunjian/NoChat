// @vitest-environment jsdom
// 2026-12-15：签名改用 secp256k1（@noble/curves，需要 BigInt）才能被公网 Nostr 中继接受。
// 于是 iOS 12/13（无 BigInt）从"跑得动但投不出去"变成"不支持"——
// 但必须**体面地**不支持：启动守卫要能识别出缺 BigInt、给出升级提示页，而不是白屏。
// 这个文件从原来的"零 BigInt 基线"改成"缺 BigInt 时必须被守卫拦下"。
import { describe, it, expect, beforeAll, afterAll } from 'vitest'

const realBigInt = (globalThis as any).BigInt

describe('无 BigInt 环境（iOS 12/13 模拟）：守卫必须拦下并给升级提示', function () {
  beforeAll(function () {
    try { Object.defineProperty(globalThis, 'BigInt', { value: undefined, configurable: true, writable: true }) } catch (e) {}
  })
  afterAll(function () {
    try { Object.defineProperty(globalThis, 'BigInt', { value: realBigInt, configurable: true, writable: true }) } catch (e) {}
  })

  it('BigInt 确实不可用（前置条件）', function () {
    expect(typeof (globalThis as any).BigInt).toBe('undefined')
  })

  it('守卫把 BigInt 报成缺失能力（→ main.ts 不加载主应用，改出提示页）', async function () {
    const mod = await import('../core/boot-guard')
    expect(mod.detectMissingCapabilities()).toContain('BigInt')
  })

  it('缺 BigInt 时提示页能渲染出内容（不白屏），且说清是系统/浏览器太旧', async function () {
    document.body.innerHTML = '<div id="app"></div>'
    const mod = await import('../core/boot-guard')
    mod.renderUnsupportedPage(['BigInt'])
    const app = document.getElementById('app')!
    expect(app.innerHTML.length).toBeGreaterThan(0)
    expect(app.textContent).toMatch(/暂不支持|打不开|iOS 14/)
    document.body.innerHTML = ''
  })
})
