import { describe, it, expect } from 'vitest'
import { shouldAcceptProfile } from '../core/chat'

// 好友头像/昵称靠 profile 事件同步；relay 可能把旧资料迟到重放，
// 不能让旧的头像昵称冲掉新的。
describe('好友资料新鲜度保护', () => {
  it('本地没有资料时接受第一份', () => {
    expect(shouldAcceptProfile(undefined, { updatedAt: 100 })).toBe(true)
  })

  it('更新的资料接受', () => {
    expect(shouldAcceptProfile({ updatedAt: 100 }, { updatedAt: 200 })).toBe(true)
  })

  it('更旧的资料拒绝（防重放冲掉新头像昵称）', () => {
    expect(shouldAcceptProfile({ updatedAt: 200 }, { updatedAt: 100 })).toBe(false)
  })

  it('同一时刻的资料拒绝，避免重复写', () => {
    expect(shouldAcceptProfile({ updatedAt: 100 }, { updatedAt: 100 })).toBe(false)
  })

  it('缺少时间戳的旧格式资料拒绝', () => {
    expect(shouldAcceptProfile({ updatedAt: 100 }, {})).toBe(false)
    expect(shouldAcceptProfile({ updatedAt: 100 }, { updatedAt: undefined })).toBe(false)
  })
})
