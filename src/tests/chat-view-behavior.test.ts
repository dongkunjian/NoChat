// @vitest-environment jsdom
// ChatView 行为回归：路由 /chat/:convId 进入后，必须用该 convId 加载消息（不能拿到空 ID）。
// 背景：ChatView 曾读 route.params.id（路由是 :convId），进聊天页拿到空串→收发消息全失效。
// 契约测试（group-route-param.test.ts）只断言源码字符串；这里做真实挂载的行为验证。
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { ref } from 'vue'
import { i18n, setLocale } from '../i18n'

const loadMessages = vi.fn(async () => {})
const onDirectState = vi.fn(() => () => {})
const resetDirect = vi.fn()
const send = vi.fn(async () => {})

vi.mock('../stores/app', () => ({
  useAppStore: () => ({
    myPub: 'me-pub',
    SELF_CONV: 'self',
    messages: [],
    contactList: [],
    directAvailable: false,
    myAvatar: '',
    loadMessages,
    onDirectState,
    resetDirect,
    send,
    refresh: vi.fn(async () => {}),
    onUnread: vi.fn(() => () => {})
  })
}))
vi.mock('../core/db', () => ({ getProfile: async () => null }))
vi.mock('../composables/useTranslatePrefs', () => ({
  useTranslatePrefs: () => ({
    autoTranslate: ref(false),
    targetLang: ref('en'),
    setAutoTranslate: vi.fn()
  })
}))

import ChatView from '../views/ChatView.vue'

beforeEach(() => { setLocale('zh-CN'); loadMessages.mockClear() })

describe('ChatView · 会话ID行为验证', () => {
  it('从 /chat/:convId 进入时，loadMessages 收到的是 convId 而非空串', async () => {
    const convId = 'test-conv-123'
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div/>' } },
        { path: '/chat/:convId', component: ChatView }
      ]
    })
    router.push(`/chat/${convId}`)
    await router.isReady()
    mount(ChatView, { global: { plugins: [router, i18n] } })
    await flushPromises()
    expect(loadMessages).toHaveBeenCalledWith(convId)
  })
})
