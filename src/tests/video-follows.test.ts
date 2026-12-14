import { beforeEach, describe, expect, it } from 'vitest'
import { clearAll } from '../core/db'
import { listFollows, isFollowing, toggleFollow } from '../core/video-follows'

describe('视频号关注列表', () => {
  beforeEach(async () => { await clearAll() })
  it('关注/取关/幂等', async () => {
    expect(await listFollows()).toEqual([])
    expect(await toggleFollow('a'.repeat(64))).toBe(true)
    expect(await isFollowing('a'.repeat(64))).toBe(true)
    expect(await toggleFollow('a'.repeat(64))).toBe(false)
    expect(await isFollowing('a'.repeat(64))).toBe(false)
  })
  it('空 pub 不写入', async () => {
    expect(await toggleFollow('')).toBe(false)
    expect(await listFollows()).toEqual([])
  })
})
