import { describe, it, expect } from 'vitest'
import { coverSize, cropRect } from '../core/avatar'

describe('头像裁切不变形', () => {
  // 模拟一张 HTMLImageElement 的最小形状
  const img = (w: number, h: number) => ({ naturalWidth: w, naturalHeight: h }) as HTMLImageElement

  it('cover 铺满方框时保持原始宽高比，不拉伸', () => {
    const view = 280
    // 400x200 横向宽图：按 1.4 放大 → 560x280（仍是 2:1），不变形
    const s = coverSize(img(400, 200), view)
    expect(s.w / s.h).toBeCloseTo(2, 5)
    expect(Math.max(s.w, s.h)).toBeCloseTo(560, 5) // 长边盖满
    expect(Math.min(s.w, s.h)).toBeCloseTo(view, 5) // 短边恰好等于框

    // 200x400 竖向长图：仍是 1:2
    const t = coverSize(img(200, 400), view)
    expect(t.w / t.h).toBeCloseTo(0.5, 5)
  })

  it('裁切源区域恒为正方形（sSize×sSize），所以输出正方形不变形', () => {
    const view = 280
    const s = coverSize(img(400, 200), view) // {w:560,h:280}
    // 居中时 dx=(280-560)/2=-140, dy=0
    const rect = cropRect(view, s.w, s.h, (view - s.w) / 2, (view - s.h) / 2, 400)
    // 源区域宽高都是 sSize —— 单一数值，天然正方形
    expect(typeof rect.sSize).toBe('number')
    expect(rect.sSize).toBeGreaterThan(0)
    // 居中裁到的是原图正中间一块：sx=(140)*(400/560)=100，宽度=280*(400/560)=200
    expect(rect.sx).toBeCloseTo(100, 5)
    expect(rect.sSize).toBeCloseTo(200, 5)
    // 落在原图范围内
    expect(rect.sx).toBeGreaterThanOrEqual(0)
    expect(rect.sx + rect.sSize).toBeLessThanOrEqual(400 + 1e-6)
  })

  it('拖动和缩放后裁切区域仍是正方形且不越界', () => {
    const view = 280
    const s = coverSize(img(400, 200), view)
    const dispW = s.w * 1.5, dispH = s.h * 1.5 // 放大 1.5 倍
    const r = 400 / dispW
    // 合法 dx 范围 [view-dispW, 0]
    const dx = (view - dispW) / 2 // 居中
    const rect = cropRect(view, dispW, dispH, dx, 0, 400)
    expect(rect.sSize).toBeCloseTo(view * r, 5) // 单一正方形边长
    expect(rect.sx).toBeGreaterThanOrEqual(-1e-6)
    expect(rect.sx + rect.sSize).toBeLessThanOrEqual(400 + 1e-6)
    expect(rect.sy).toBeGreaterThanOrEqual(-1e-6)
    expect(rect.sy + rect.sSize).toBeLessThanOrEqual(200 + 1e-6)
  })
})
