// @vitest-environment jsdom
// 路由参数名契约：所有带参路由与其组件必须用同名参数，不得退回 params.id。
// 回归背景：GroupView 曾读 route.params.id（路由是 :gid）；ChatView 曾读 route.params.id（路由是 :convId），
// 两者都导致进入页面后拿到空 ID、收发消息/群操作全失效。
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

  it('ChatView 用 params.convId 而非 params.id', () => {
    const src = readFileSync('src/views/ChatView.vue', 'utf-8')
    expect(src).toContain('route.params.convId')
    expect(src).not.toContain('route.params.id')
  })

  it('CircleDetail likeLine 兼容历史 ❤️ 前缀，避免与新线性心形图标重复', () => {
    const src = readFileSync('src/views/CircleDetailView.vue', 'utf-8')
    expect(src).toMatch(/replace\(\/\^❤️\\s\*\/,\s*''\)/)
    expect(src).toContain('NcIcon name="heart"')
  })

  it('其余带参 view 读取名与路由一致：CircleDetail(postId)/FriendProfile(pub)/ChatDetail+Call(convId)', () => {
    const cases: [string, string][] = [
      ['CircleDetailView.vue', 'postId'],
      ['FriendProfileView.vue', 'pub'],
      ['ChatDetailView.vue', 'convId'],
      ['CallView.vue', 'convId']
    ]
    for (const [file, param] of cases) {
      const src = readFileSync(`src/views/${file}`, 'utf-8')
      expect(src, `${file} 应读 params.${param}`).toContain(`route.params.${param}`)
    }
  })
})
