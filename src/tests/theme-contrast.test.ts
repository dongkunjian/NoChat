import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

// 配色对比度自动化测试（收敛方案 §5.2 T15-T17）。
// theme.css 是唯一真源：这里直接读文件文本解析，不经过浏览器渲染——
// 这样 CI 里没有 jsdom 也能跑，且能抓到「注释里侥幸写对、代码里写错」的情况。

const here = dirname(fileURLToPath(import.meta.url))
const css = readFileSync(join(here, '..', 'styles', 'theme.css'), 'utf-8')

/** 去掉 /* *\/ 注释后的 css 文本（T16 扫描、T15 解析都要先做，避免被注释误导） */
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '')

/** 从一段「声明块」文本里提取 --var: value 映射（值取到 ; 为止，保留原始大小写） */
function parseVars(block: string): Record<string, string> {
  const out: Record<string, string> = {}
  // 顶层声明行：--x: value;（忽略嵌套大括号内部——:root 块本身没有嵌套）
  for (const m of block.matchAll(/(^|[\s;{])(--[\w-]+)\s*:\s*([^;{}]+)[;}]/g)) {
    out[m[2]] = m[3].trim()
  }
  return out
}

/** 提取一个顶层选择器块的声明区（第一个 { 到配对 } 之间） */
function blockBody(cssText: string, selectorRe: RegExp): string | null {
  const m = cssText.match(selectorRe)
  if (!m) return null
  const start = cssText.indexOf('{', m.index!)
  let depth = 0
  for (let i = start; i < cssText.length; i++) {
    if (cssText[i] === '{') depth++
    else if (cssText[i] === '}') {
      depth--
      if (depth === 0) return cssText.slice(start + 1, i)
    }
  }
  return null
}

const lightBlock = blockBody(cssNoComments, /(^|[\s;})]):root\s*\{/) ?? ''
const darkBlock = blockBody(cssNoComments, /:root\[data-theme="dark"\]\s*\{/) ?? ''
const lightVars = parseVars(lightBlock)
const darkVars = parseVars(darkBlock)

// ── WCAG 相对亮度与对比度 ───────────────────────────────────────────
function channel(v: number): number {
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
}
function luminance(hex: string): number {
  const c = hex.replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(c)) throw new Error(`不是 6 位 hex：${hex}`)
  const r = parseInt(c.slice(0, 2), 16) / 255
  const g = parseInt(c.slice(2, 4), 16) / 255
  const b = parseInt(c.slice(4, 6), 16) / 255
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}
function contrast(fg: string, bg: string): number {
  const l1 = luminance(fg)
  const l2 = luminance(bg)
  const hi = Math.max(l1, l2)
  const lo = Math.min(l1, l2)
  return (hi + 0.05) / (lo + 0.05)
}

describe('配色系统 · theme.css 是唯一真源（T15-T17）', () => {
  it('T15：:root 里的每个语义变量在 dark 块中都有定义', () => {
    // 只看「颜色/语义」变量：字号、间距、圆角、safe-area 与主题无关，天然不需要暗色值
    const nonTheme = /^(--font-|--radius-|--space-|--safe-|--tap-target|--font-family$)/
    const missing = Object.keys(lightVars)
      .filter((k) => !nonTheme.test(k))
      .filter((k) => !(k in darkVars))
    expect(missing, `暗色块缺这些变量：${missing.join('、')}`).toEqual([])
  })

  it('T16：全文无 var(--x, #hex) fallback 写法', () => {
    // T3-2 铁律：fallback 在暗色下永远解析成浅色值，等于暗色白做。
    // 必须先剥注释再扫——注释里允许出现这种写法当反面教材。
    const offenders = [...cssNoComments.matchAll(/var\(\s*--[\w-]+\s*,[^)]*\)/g)].map(
      (m) => m[0]
    )
    expect(offenders, `发现 fallback 写法：${offenders.join(' | ')}`).toEqual([])
  })

  it('T17：dark 下关键前景/背景对比度 ≥ 4.5:1', () => {
    const pairs: Array<[fgVar: string, bgVar: string]> = [
      ['--text', '--surface'],
      ['--on-primary', '--primary'],
      ['--text-secondary', '--bg']
    ]
    for (const [fgVar, bgVar] of pairs) {
      const fg = darkVars[fgVar]
      const bg = darkVars[bgVar]
      expect(fg, `${fgVar} 应有暗色值`).toBeTruthy()
      expect(bg, `${bgVar} 应有暗色值`).toBeTruthy()
      const ratio = contrast(fg, bg)
      expect(
        ratio,
        `dark 下 ${fgVar}(${fg}) 对 ${bgVar}(${bg}) 对比度 ${ratio.toFixed(2)}:1，低于 4.5:1`
      ).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('dark 下 tertiary 弱化文字不跌破辅助文本底线 3:1（防低对比蔓延）', () => {
    // --text-tertiary 只用于占位/弱化提示（WCAG 辅助性文字 3:1 即可）；
    // 正文级三组关键对已在 T17 按 4.5:1 卡死。当前值 #767D93/#1A1E28 ≈ 4.07:1。
    const ratio = contrast(darkVars['--text-tertiary'], darkVars['--surface'])
    expect(ratio).toBeGreaterThanOrEqual(3)
  })
})
