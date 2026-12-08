// 版本对齐守卫：画布 about-nc 屏是唯一视觉验收源（v0.4.0），
// AboutView 用 v{{ VERSION }} 渲染，绝不写死——所以 VERSION 必须等于画布标称版本。
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { VERSION } from '../core/update'

describe('版本与画布对齐', () => {
  it('VERSION 与画布 about-nc 屏标称版本一致', () => {
    const canvas = readFileSync('F:/软件开发/NoChat/docs/画布/discussion-canvas.html', 'utf-8')
    const m = canvas.match(/NoChat\s*v(\d+\.\d+\.\d+)/)
    expect(m, '画布应能找到 NoChat vX.Y.Z 版本标记').not.toBeNull()
    expect(VERSION).toBe(m![1])
  })
})
