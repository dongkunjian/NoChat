// 分布式与恢复模块常量（05 规格 §3.2 / §4.3 / §5.1 / 附录 B）。
//
// types.ts 由 protocol 模块维护，本 worktree 不改它：EVENT_KIND 里目前没有 1031–1036，
// 所以在这里定义局部常量。protocol 模块把对应 kind 并入 EVENT_KIND 后，改成本模块
// re-export EVENT_KIND 对应字段即可（TODO(protocol-sync)）。
//
// 删除铁律（硬红线）：退出/锁屏/切号/重置一律不得删除聊天记录；恢复/同步只增不改不删。
// 本模块只做事件构造、合并与发送，绝不提供任何删除 API。
import { EVENT_KIND } from './types'

/** protocol 模块是否已定义分布式段（合并后从 false 改 true 并复用其常量）。 */
const HAS_PROTOCOL_KIND = (EVENT_KIND as Record<string, unknown>).RECOVER_REQ !== undefined

const KINDS = HAS_PROTOCOL_KIND
  ? EVENT_KIND as unknown as Record<string, number>
  : {
      ...EVENT_KIND,
      RECOVER_REQ: 1031, // 恢复方 → 全网；want/page/bloomHint + 签名证明
      RECOVER_RES: 1032, // 持有者 → 恢复方；给 ownerPub 加密
      KEEPALIVE: 1033,   // 节点心跳；给自己加密
      SHARD_REQ: 1034,
      SHARD_RES: 1035,
      SHARD: 1036
    }

export const DIST_EVENT_KIND = {
  RECOVER_REQ: KINDS.RECOVER_REQ,
  RECOVER_RES: KINDS.RECOVER_RES,
  KEEPALIVE: KINDS.KEEPALIVE,
  SHARD_REQ: KINDS.SHARD_REQ,
  SHARD_RES: KINDS.SHARD_RES,
  SHARD: KINDS.SHARD
} as const
// TODO(protocol-sync): 当 types.ts::EVENT_KIND 含上述六项时，删除本文件的 KINDS 回退表，
// 直接 `export const DIST_EVENT_KIND = EVENT_KIND` 取用，避免两处定义漂移。

/** §5.1：RS(k=5, n=8)，分片 ≤32 KiB，单帖明文 ≤160 KiB = k×32 KiB。 */
export const ERASURE_K = 5
export const ERASURE_N = 8
export const SHARD_MAX_BYTES = 32 * 1024       // 32768
export const POST_PLAINTEXT_MAX_BYTES = ERASURE_K * SHARD_MAX_BYTES // 163840 (160 KiB)

/** §3.2：保活心跳 前台 5 min / 后台 30 min，单事件 ≤2 KiB。 */
export const KEEPALIVE_FOREGROUND_MS = 5 * 60 * 1000
export const KEEPALIVE_BACKGROUND_MS = 30 * 60 * 1000
export const KEEPALIVE_EVENT_MAX_BYTES = 2 * 1024

/** §4.4：扫码无应答 30 秒自动降级到输入 12 词身份码；广播 0/20/90 s；收敛 5 min。 */
export const HANDOFF_FALLBACK_MS = 30 * 1000
export const RECOVER_BROADCAST_DELAYS_MS = [0, 20 * 1000, 90 * 1000] as const
export const RECOVER_CONVERGE_MS = 5 * 60 * 1000

/** §4.3.1：请求限速 10 min ≤3 次 / 24 h ≤20 次。 */
export const RECOVER_RATE_LIMIT_SHORT_MS = 10 * 60 * 1000
export const RECOVER_RATE_LIMIT_SHORT_MAX = 3
export const RECOVER_RATE_LIMIT_LONG_MS = 24 * 60 * 60 * 1000
export const RECOVER_RATE_LIMIT_LONG_MAX = 20

export function tag(tags: string[][], name: string): string | undefined {
  return tags.find(t => t[0] === name)?.[1]
}
