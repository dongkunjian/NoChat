// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'

// 真实组件挂载：验证好友请求页展示完整资料（头像/昵称/简介）与通过/忽略交互。
// mock store，隔离 IndexedDB，专注 UI 渲染。

const acceptRequest = vi.fn(async () => true)
const ignoreRequest = vi.fn(async () => {})
const refresh = vi.fn(async () => {})

vi.mock('../stores/app', () => ({
  useAppStore: () => ({
    requests: [
      { pub: 'p1', card: { pubkey: 'p1', xpub: 'x', displayName: '老王', avatar: '', bio: '爱下棋', realName: '', sig: '', updatedAt: 1 },
        greeting: '我是老王', ts: Date.now() },
      { pub: 'p2', card: { pubkey: 'p2', xpub: 'x', displayName: '小李', avatar: '', bio: '', realName: '', sig: '', updatedAt: 1 },
        greeting: '', ts: Date.now() }
    ],
    acceptRequest, ignoreRequest, refresh,
    intros: [], removeIntro: vi.fn(async () => {}), clearIntros: vi.fn(async () => {})
  })
}))

import RequestsView from '../views/RequestsView.vue'

describe('好友请求页 UI', () => {
  beforeEach(() => { vi.clearAllMocks() })

  async function makeWrapper() {
    const router = createRouter({ history: createMemoryHistory(), routes: [
      { path: '/', component: { template: '<div/>' } },
      { path: '/requests', component: RequestsView },
      { path: '/add-friend', component: { template: '<div/>' } }
    ] })
    router.push('/requests')
    await router.isReady()
    return mount(RequestsView, { global: { plugins: [router] } })
  }

  it('展示请求者的昵称、招呼语和简介', async () => {
    const w = await makeWrapper()
    await vi.waitFor(() => {
      const text = w.text()
      expect(text).toContain('老王')
      expect(text).toContain('我是老王')
      expect(text).toContain('爱下棋') // P1-2 新增的简介
      expect(text).toContain('小李')
    }, { timeout: 5000 })
  })

  it('通过按钮调用 acceptRequest', async () => {
    const w = await makeWrapper()
    const btns = w.findAll('.nc-request-card__actions button')
    await btns[1].trigger('click') // 第二个是「通过」
    await vi.waitFor(() => {
      expect(acceptRequest).toHaveBeenCalledWith('p1')
      expect(refresh).toHaveBeenCalled()
    }, { timeout: 5000 })
  })

  it('忽略按钮调用 ignoreRequest', async () => {
    const w = await makeWrapper()
    const btns = w.findAll('.nc-request-card__actions button')
    await btns[0].trigger('click') // 第一个是「忽略」
    await vi.waitFor(() => {
      expect(ignoreRequest).toHaveBeenCalledWith('p1')
    }, { timeout: 5000 })
  })
})
