// 版本单一来源守卫：package.json.version 是唯一真源，
// scripts/sync-version.mjs 把它同步到 public/version.json 与 src/core/update.ts 的 VERSION。
//
// 2026-12-15 调整：原来这里读 docs/画布/discussion-canvas.html 里的 mock 版本字符串当验收源，
// 但画布正在被整体重画（690 帧 / workbuddy 侧），mock 屏上的版本号随画布批次变动，
// 与「客户端真实版本」没有因果关系，反而每次发版都卡一条假红。
// 现在钉的是真正会影响用户的三个值：发版号、自查版本、界面显示版本必须一致。
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { VERSION } from '../core/update'

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

describe('版本单一来源（package.json → version.json / update.ts）', () => {
  it('VERSION 等于 package.json.version', () => {
    const pkg = JSON.parse(read('../../package.json')) as { version: string }
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(VERSION).toBe(pkg.version)
  })

  it('VERSION 等于 public/version.json 的 version（离线自查/升级判断用）', () => {
    const vj = JSON.parse(read('../../public/version.json').replace(/^\uFEFF/, '')) as { version: string }
    expect(vj.version).toBe(VERSION)
  })

  it('VERSION 形如 x.y.z，且不低于 0.4.0（已上线冻结段）', () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+$/)
    const [maj, min] = VERSION.split('.').map(Number)
    expect(maj).toBe(0)
    expect(min).toBeGreaterThanOrEqual(4)
  })
})
