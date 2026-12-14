import { describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  answered: null as ((data: { sid?: string }) => void) | null,
  rejected: null as ((data: { sid?: string }) => void) | null,
  stopRinging: vi.fn(async () => {}),
  remove: vi.fn()
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  registerPlugin: () => ({
    reportIncomingCall: vi.fn(async () => ({ ok: true })),
    stopRinging: h.stopRinging,
    addListener: vi.fn(async (event: string, cb: (data: { sid?: string }) => void) => {
      if (event === 'call-answered') h.answered = cb
      else h.rejected = cb
      return { remove: h.remove }
    })
  })
}))

import { bindCallkeepActions, callkeepAvailable } from '../core/callkeep'

describe('CALL-22 · 通知栏接听/挂断复用绑定', () => {
  it('原生壳可用；接听/挂断事件先停铃再回调，dispose 解绑', async () => {
    expect(callkeepAvailable()).toBe(true)
    const onAnswered = vi.fn()
    const onRejected = vi.fn()
    const binding = await bindCallkeepActions({ onAnswered, onRejected })

    expect(h.answered).toBeTypeOf('function')
    expect(h.rejected).toBeTypeOf('function')

    await (h.answered as any)({ sid: 'sid-1' })
    expect(h.stopRinging).toHaveBeenCalled()
    expect(onAnswered).toHaveBeenCalledWith('sid-1')

    await (h.rejected as any)({})
    expect(onRejected).toHaveBeenCalledWith('')

    binding.dispose()
    expect(h.remove).toHaveBeenCalledTimes(2)
  })
})
