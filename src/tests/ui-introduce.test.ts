// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'

// 介绍选人页：验证「未选人提示」「选中后发送」「自己不出现在选人列表」。
const introduce = vi.fn(async () => true)
const refresh = vi.fn(async () => {})

const targetProfile = {
  pubkey: 'p-target', xpub: 'x1', displayName: '小李', realName: '', avatar: '', bio: '', sig: '', updatedAt: 1
}

vi.mock('../stores/app', () => ({
  useAppStore: () => ({
    contactList: [
      { pubkey: 'p-target', remark: '', profile: targetProfile, addedAt: 1 },
      { pubkey: 'p-friend', remark: '', profile: { ...targetProfile, pubkey: 'p-friend', displayName: '小王' }, addedAt: 1 }
    ],
    introduce, refresh
  })
}))

import IntroduceView from '../views/IntroduceView.vue'

describe('介绍选人页 UI', () => {
  beforeEach(() => { vi.clearAllMocks() })

  async function makeWrapper() {
    const router = createRouter({ history: createMemoryHistory(), routes: [
      { path: '/', component: { template: '<div/>' } },
      { path: '/contacts', component: { template: '<div/>' } },
      { path: '/add-friend/no', component: { template: '<div/>' } },
      { path: '/introduce/:pubkey', component: IntroduceView }
    ] })
    router.push('/introduce/p-target')
    await router.isReady()
    return mount(IntroduceView, { global: { plugins: [router] } })
  }

  it('被介绍人自己不出现在选人列表里', async () => {
    const w = await makeWrapper()
    const rows = w.findAll('.nc-intro-pick__row')
    expect(rows).toHaveLength(1)
    expect(w.text()).toContain('小王')
    expect(w.findAll('.nc-intro-pick__row').map(r => r.text().trim())).not.toContain('小李')
  })

  it('未选人点发送 → 提示至少选一位，且不调用发送', async () => {
    const w = await makeWrapper()
    const btn = w.find('.nc-intro-pick__footer .nc-btn')
    expect(btn.attributes('disabled')).toBeDefined()
    await w.find('.nc-intro-pick__row').trigger('click')
    expect(w.find('.nc-intro-pick__footer .nc-btn').attributes('disabled')).toBeUndefined()
    await w.find('.nc-intro-pick__footer .nc-btn').trigger('click')
    await vi.waitFor(() => expect(introduce).toHaveBeenCalledWith(targetProfile, 'p-friend', ''), { timeout: 3000 })
  })
})
