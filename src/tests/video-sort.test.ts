import { describe, expect, it } from 'vitest'
import { sortVideoFeed } from '../core/video-feed-sort'

const v = (q: string, createdAt: number) => ({ q, createdAt })

describe('视频号本地排序 · CIRCLE-29', () => {
  it('最新：发布时间倒序', () => {
    const out = sortVideoFeed([v('a', 100), v('b', 300), v('c', 200)], 'latest', () => 0)
    expect(out.map(x => x.q)).toEqual(['b', 'c', 'a'])
  })

  it('最热：本机点赞数倒序，同赞再按时间倒序', () => {
    const likes: Record<string, number> = { a: 2, b: 9, c: 2 }
    const out = sortVideoFeed([v('a', 100), v('b', 300), v('c', 200)], 'hot', q => likes[q] || 0)
    expect(out.map(x => x.q)).toEqual(['b', 'c', 'a'])
  })

  it('同时间同赞：按 q 字典序，刷新不漂移', () => {
    const out = sortVideoFeed([v('c', 100), v('a', 100), v('b', 100)], 'latest', () => 0)
    expect(out.map(x => x.q)).toEqual(['a', 'b', 'c'])
  })

  it('不修改输入数组', () => {
    const input = [v('a', 100), v('b', 200)]
    const copy = input.slice()
    sortVideoFeed(input, 'latest', () => 0)
    expect(input).toEqual(copy)
  })

  it('空列表安全', () => {
    expect(sortVideoFeed([], 'hot', () => 0)).toEqual([])
  })
})
