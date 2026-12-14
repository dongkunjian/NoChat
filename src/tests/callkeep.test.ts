import { describe, expect, it } from 'vitest'
import { callkeepAvailable } from '../core/callkeep'

describe('安卓原生壳通话桥（层 2）', () => {
  it('PWA 环境自动降级：callkeepAvailable 返回 false，不抛错', () => {
    // 测试环境是 node/web，不在 Capacitor 原生壳里
    expect(callkeepAvailable()).toBe(false)
  })
})
