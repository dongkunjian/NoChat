// @vitest-environment jsdom
// 群聊参数契约：所有 /group/:gid 路由与 GroupView 必须用 gid，不得退回 params.id。
// 回归背景：GroupView 曾读 route.params.id，导致从聊天列表点群进 /group/xxx 拿到空 gid。
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { routes } from '../router'

describe('群路由参数契约', () => {
  it('所有 /group/:xxx 路由参数名都是 gid', () => {
    const groupRoutes = routes.filter(r => String(r.path).startsWith('/group/') && String(r.path).includes(':'))
    expect(groupRoutes.length).toBeGreaterThan(0)
    for (const r of groupRoutes) {
      const param = String(r.path).match(/:(\w+)/)?.[1]
      expect(param, `${String(r.name)} 参数应为 gid`).toBe('gid')
    }
  })

  it('GroupView 用 params.gid 而非 params.id', () => {
    const src = readFileSync('src/views/GroupView.vue', 'utf-8')
    expect(src).toContain('route.params.gid')
    expect(src).not.toContain('route.params.id')
  })
})
