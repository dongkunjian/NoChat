// @vitest-environment jsdom
// 启动守卫静态契约 + 行为测试（任务单验收项）
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const GUARD_PATH = resolve(process.cwd(), 'src/core/boot-guard.ts')
const MAIN_PATH = resolve(process.cwd(), 'src/main.ts')
function read(p: string): string { return readFileSync(p, 'utf8') }
/** 去掉注释与字符串，只留可执行代码。 */
function codeOnly(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'[^']*'/g, "''")
    .replace(/`[^`]*`/g, '``')
}

describe('启动守卫 · 静态契约（防止退回白屏）', () => {
  it('守卫必须把 BigInt 列为必需能力（2026-12-15 签名改 secp256k1 后缺它必崩，须拦下给升级提示）', () => {
    const src = read(GUARD_PATH)
    expect(src).toContain("has('BigInt'")
  })

  it('boot-guard.ts 检测了关键能力', () => {
    const src = read(GUARD_PATH)
    for (const cap of ['Promise', 'Symbol', 'Map', 'Set', 'TextEncoder', 'TextDecoder', 'BigInt', 'crypto', 'indexedDB']) {
      expect(src, '缺少 ' + cap + ' 检测').toContain(cap)
    }
  })

  it('main.ts 用动态 import 加载主应用，而不是静态 import', () => {
    const src = read(MAIN_PATH)
    expect(src).toContain("import('./bootstrap')")
    expect(src).not.toMatch(/^import\s+.*from\s+['"]\.\/bootstrap['"]/m)
    expect(src).not.toMatch(/^import\s+App\s+from/m)
  })

  it('main.ts 先跑守卫再动态加载（按可执行代码顺序判定）', () => {
    const code = codeOnly(read(MAIN_PATH))
    const guardIdx = code.indexOf('runBootGuard()')
    const importIdx = code.indexOf("import('")
    expect(guardIdx).toBeGreaterThanOrEqual(0)
    expect(importIdx).toBeGreaterThan(guardIdx)
  })

  it('boot-guard.ts 不含 ES6+ 运行时代码（老 Safari 解析不了就会白屏）', () => {
    const stripped = codeOnly(read(GUARD_PATH))
      .replace(/^\s*declare\s+const\s+\w+:\s*\w+\s*$/gm, '')
      .replace(/^\s*export\s+interface[\s\S]*?^\}/gm, '')
    expect(stripped, '不得使用箭头函数').not.toMatch(/=>/)
    expect(stripped, '不得使用可选链').not.toMatch(/\?\./)
    expect(stripped, '不得使用空值合并').not.toMatch(/\?\?/)
    expect(stripped, '不得使用 BigInt 字面量').not.toMatch(/\d+n\b/)
    expect(stripped, '不得使用 let/const 运行时变量（守卫保持 ES5）').not.toMatch(/\b(let|const)\s+\w+\s*=/)
  })
})

describe('启动守卫 · 行为', () => {
  beforeEach(() => { document.body.innerHTML = '<div id="app"></div>' })
  afterEach(() => { document.body.innerHTML = '' })

  it('能力齐全时放行，不渲染提示页', async () => {
    const { detectMissingCapabilities } = await import('../core/boot-guard')
    expect(detectMissingCapabilities()).toEqual([])
  })

  it('缺少能力时渲染友好提示页，且 #app 不为空（不白屏）', async () => {
    const { renderUnsupportedPage } = await import('../core/boot-guard')
    renderUnsupportedPage(['BigInt', 'crypto.subtle'])
    const app = document.getElementById('app')!
    expect(app.innerHTML.length).toBeGreaterThan(0)
    expect(app.textContent).toMatch(/暂不支持|打不开|iOS 14/)
    expect(app.textContent).toContain('BigInt')
  })

  it('提示页对缺能力名称做 HTML 转义（防注入）', async () => {
    const { renderUnsupportedPage } = await import('../core/boot-guard')
    renderUnsupportedPage(['<img src=x onerror=alert(1)>'])
    const app = document.getElementById('app')!
    expect(app.querySelector('img')).toBeNull()
    expect(app.textContent).toContain('<img src=x onerror=alert(1)>')
  })
})
