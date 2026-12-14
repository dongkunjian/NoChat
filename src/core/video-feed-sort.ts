/** 视频号 feed 本地排序（CIRCLE-29）：只读本机已缓存的清单与本机点赞，不做服务端推荐。 */
export type VideoSortMode = 'latest' | 'hot'

export interface SortableVideo {
  q: string
  createdAt: number
}

/**
 * 稳定排序：
 * - latest：发布时间倒序，同秒按 q 字典序（避免刷新后顺序漂移）
 * - hot：本机点赞数倒序，其次发布时间倒序，再按 q
 */
export function sortVideoFeed<T extends SortableVideo>(
  items: readonly T[],
  mode: VideoSortMode,
  likeCount: (q: string) => number,
): T[] {
  const copy = items.slice()
  if (mode === 'hot') {
    copy.sort((a, b) =>
      likeCount(b.q) - likeCount(a.q)
      || b.createdAt - a.createdAt
      || a.q.localeCompare(b.q))
    return copy
  }
  copy.sort((a, b) => b.createdAt - a.createdAt || a.q.localeCompare(b.q))
  return copy
}
