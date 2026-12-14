// @vitest-environment jsdom
// CallView 行为：重拨按钮真实渲染并再次发起；预约按钮派发 App 已监听的 nochat:book-call。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'

const h = vi.hoisted(() => ({
  startOutgoing: vi.fn(async () => true),
  switchCallMode: vi.fn(async () => true),
  flipCamera: vi.fn(async () => true),
  getFacingMode: vi.fn(() => 'user' as const),
  onVideoMode: vi.fn(() => () => {}),
  getState: vi.fn((): string => 'ended'),
  getLocalStream: vi.fn(() => null),
  getRemoteStream: vi.fn(() => null),
  onState: vi.fn(() => () => {}),
  onLocalStream: vi.fn(() => () => {}),
  onRemoteStream: vi.fn(() => () => {}),
  onCallQuality: vi.fn(() => () => {}),
  callAvailable: vi.fn(() => true),
  prewarmIce: vi.fn(),
  reset: vi.fn(),
  endCall: vi.fn(),
  setMuted: vi.fn(),
  setSpeaker: vi.fn()
}))

vi.mock('../core/call', () => h)
vi.mock('../i18n/composables/useI18n', () => ({ useI18n: () => ({ t: (k: string) => k }) }))
vi.mock('../components/CallGroupInvite.vue', () => ({
  default: { name: 'CallGroupInviteStub', template: '<div class="group-invite-stub" />' }
}))
vi.mock('../core/call-group', () => ({
  MAX_GROUP_SIZE: 4,
  startGroupCall: vi.fn(async () => true),
  leaveGroupCall: vi.fn(),
  setGroupMuted: vi.fn(),
  setGroupSpeaker: vi.fn(),
  onGroupState: vi.fn(() => () => {}),
  onGroupLocalStream: vi.fn(() => () => {}),
  onGroupRemoteStream: vi.fn(() => () => {}),
  onGroupParticipants: vi.fn(() => () => {}),
  onGroupNotice: vi.fn(() => () => {}),
  onGroupEnded: vi.fn(() => () => {}),
  getGroupState: vi.fn(() => 'idle'),
  getGroupParticipants: vi.fn(() => []),
  getGroupRemoteStreams: vi.fn(() => new Map()),
  flipGroupCamera: vi.fn(async () => true),
  getGroupFacingMode: vi.fn(() => 'user')
}))
vi.mock('../stores/app', () => ({
  useAppStore: () => ({
    myPub: 'me',
    groupList: [],
    contactList: [{
      pubkey: 'peer',
      remark: '张三',
      profile: { displayName: '张三', xpub: 'x'.repeat(64) }
    }],
    refresh: vi.fn(async () => {})
  })
}))

import CallView from '../views/CallView.vue'

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/call/:convId', component: CallView },
      { path: '/chat/:convId', component: { template: '<div />' } }
    ]
  })
}

describe('CallView · 重拨 / 预约', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    h.getState.mockReturnValue('ended')
    h.callAvailable.mockReturnValue(true)
    h.startOutgoing.mockResolvedValue(true)
  })

  it('结束后渲染「重拨」「发消息预约」，并分别重拨、派发事件', async () => {
    const router = makeRouter()
    await router.push('/call/peer?video=0')
    await router.isReady()
    const wrapper = mount(CallView, { global: { plugins: [router] } })
    await flushPromises()

    const buttons = wrapper.findAll('button')
    const book = buttons.find(b => b.text() === '发消息预约')
    const retry = buttons.find(b => b.text() === '重拨')
    expect(book).toBeTruthy()
    expect(retry).toBeTruthy()

    const onBook = vi.fn()
    window.addEventListener('nochat:book-call', onBook)
    await book!.trigger('click')
    expect(onBook).toHaveBeenCalledTimes(1)
    const event = onBook.mock.calls[0][0] as CustomEvent
    expect(event.detail).toEqual({ peer: 'peer', video: false })
    window.removeEventListener('nochat:book-call', onBook)

    expect(h.startOutgoing).toHaveBeenCalledTimes(1) // 进页面时的首呼
    await retry!.trigger('click')
    await flushPromises()
    expect(h.startOutgoing).toHaveBeenCalledTimes(2) // 重拨再发一次
  })

  it('已接通时不显示重拨/预约入口', async () => {
    h.getState.mockReturnValue('connected')
    const router = makeRouter()
    await router.push('/call/peer?video=1')
    await router.isReady()
    const wrapper = mount(CallView, { global: { plugins: [router] } })
    await flushPromises()
    expect(wrapper.text()).not.toContain('重拨')
    expect(wrapper.text()).not.toContain('发消息预约')
  })
})
