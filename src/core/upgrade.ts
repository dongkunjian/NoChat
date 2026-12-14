// 应用内升级（2026-12-14 老板手机实测后新增；2026-12-15 扩成带阶段的三态流程）
//
// 现场问题：手机上点「新版本 0.6.x」后跳到了外部浏览器，那个浏览器是另一份存储、没有身份，
// 于是直接落到「创建身份」，看着像升级失败或身份丢了。
// 铁律：**升级不许开外部浏览器**——一律在本 App 内完成：
//   1) 让 Service Worker 立刻去服务器拉新的 sw.js（我们会 skipWaiting + clientsClaim）；
//   2) 清掉一次性的缓存守卫标记（升级后允许守卫再跑一次）；
//   3) 同源重载，新包接管，页面还在 App 里，身份、消息全在。
//
// 诚实优先：这里**不编造进度百分比**。能观测到的只有三段真实阶段：
//   downloading = 正在向服务器要新的 sw.js（reg.update 发起 / 等待返回）
//   verifying   = reg.update() 已返回，浏览器在校验并安装新 SW
//   installing  = 准备同源重载，让新包接管
// 失败（SW 不可用 / getRegistration 抛错 / reg.update 抛错）绝不装成功，交给调用方显示「更新失败」。
//
// 「更新完成」也只能靠**事实**判定：升级前把 { 从哪个版本 / 目标版本 } 写进 sessionStorage，
// 重载后比对真实 VERSION——版本确实变了且达到目标版本才算完成，否则一律不显示完成态。

import { VERSION, compareVersion } from './update'

/** 缓存守卫标记：升级后允许缓存守卫再跑一次（沿用 0.6.3 的既有机制）。 */
const GUARD_FLAG = 'nochat:cache-guard-reloaded'

/** 重载前写入的升级意图标记，重载后用来诚实地判定「这次到底更新成功没有」。 */
export const UPGRADE_PENDING_KEY = 'nochat:upgrade-pending'

/** 能观测到的真实阶段（顺序即流程顺序）。 */
export type UpgradeStage = 'downloading' | 'verifying' | 'installing'

/** 失败原因（调用方据此显示失败态；不对外展示原始码）。 */
export type UpgradeFailure = 'unsupported' | 'no-registration' | 'update-failed' | 'reload-failed'

export interface UpgradePending {
  /** 升级前的版本（重载后版本必须不同于它，否则就是没更新成功） */
  from: string
  /** 本次升级的目标版本（服务器上看到的新版本号） */
  target: string
}

export interface RunUpgradeOptions {
  /** 目标版本；不传时按「刷新到最新 SW」处理，用当前 VERSION 占位。 */
  targetVersion?: string
  /** 阶段回调：驱动「更新中」三步高亮。 */
  onStage?: (stage: UpgradeStage) => void
  /** reg.update() 返回后等多久再重载（给浏览器装新 SW 的时间）。 */
  waitMs?: number
}

export type UpgradeResult = { ok: true } | { ok: false; reason: UpgradeFailure }

function sleep(ms: number): Promise<void> {
  return new Promise<void>(resolve => setTimeout(resolve, ms))
}

function writePending(pending: UpgradePending): void {
  try {
    sessionStorage.setItem(UPGRADE_PENDING_KEY, JSON.stringify(pending))
  } catch { /* 隐私模式没有 sessionStorage：那就没有完成态，但绝不假装完成 */ }
}

/** 读取升级前写入的标记（没有标记 = 不是本次升级重载回来的）。 */
export function readUpgradePending(): UpgradePending | null {
  try {
    const raw = sessionStorage.getItem(UPGRADE_PENDING_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const from = (parsed as Partial<UpgradePending>).from
    const target = (parsed as Partial<UpgradePending>).target
    if (typeof from !== 'string' || typeof target !== 'string' || !from) return null
    return { from, target }
  } catch {
    return null
  }
}

export function clearUpgradePending(): void {
  try { sessionStorage.removeItem(UPGRADE_PENDING_KEY) } catch { /* 隐私模式 */ }
}

/**
 * 重载后判定「更新完成」是否成立（唯一判定入口）。
 *
 * 成立条件（两条都要满足，缺一不可）：
 *   1) 确实存在本次升级留下的标记；
 *   2) 当前真实 VERSION 已经不同于升级前的版本，并且 ≥ 目标版本。
 * 版本没变 → 返回 null 并清掉标记：绝不显示「更新完成」（不伪造）。
 * 返回值为可以展示给用户的版本号。
 */
export function resolveUpgradeDone(currentVersion: string = VERSION): string | null {
  const pending = readUpgradePending()
  if (!pending) return null
  // 版本没变：这次重载没拿到新包，标记作废，不显示完成态。
  if (compareVersion(currentVersion, pending.from) === 0) {
    clearUpgradePending()
    return null
  }
  // 版本变了但还没达到目标版本（比如只升了一小段）：还不算完成，标记留着等下一次重载。
  if (compareVersion(currentVersion, pending.target) < 0) return null
  clearUpgradePending()
  return currentVersion
}

/**
 * 应用内升级主流程：分阶段回调 + 诚实的失败返回。
 *
 * 成功时页面已被同源重载替换（本函数会返回 { ok: true }，但页面即将卸载）；
 * 失败时返回 { ok: false, reason }，调用方显示「更新失败」态并允许重试。
 * 全程不碰 window.open / target="_blank"，绝不开外部浏览器。
 */
export async function runUpgrade(options: RunUpgradeOptions = {}): Promise<UpgradeResult> {
  const from = VERSION
  const target = options.targetVersion || VERSION
  const waitMs = typeof options.waitMs === 'number' ? options.waitMs : 1200
  const onStage = options.onStage

  try { sessionStorage.removeItem(GUARD_FLAG) } catch { /* 隐私模式 */ }

  // 标记先写：无论后面是谁触发重载（我们的 location.replace，或 bootstrap 里
  // controllerchange 的自动刷新），重载后都能靠它 + 真实 VERSION 判定有没有更新成功。
  writePending({ from, target })

  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    clearUpgradePending()
    return { ok: false, reason: 'unsupported' }
  }

  onStage?.('downloading')
  let reg: ServiceWorkerRegistration | null | undefined = null
  try {
    reg = await navigator.serviceWorker.getRegistration()
  } catch {
    clearUpgradePending()
    return { ok: false, reason: 'no-registration' }
  }
  if (!reg) {
    clearUpgradePending()
    return { ok: false, reason: 'no-registration' }
  }

  onStage?.('verifying')
  try {
    await reg.update()
  } catch {
    clearUpgradePending()
    return { ok: false, reason: 'update-failed' }
  }

  onStage?.('installing')
  await sleep(waitMs)
  try {
    const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '/')
    location.replace(`${base}?u=${Date.now()}`)
    return { ok: true }
  } catch {
    try {
      location.reload()
      return { ok: true }
    } catch {
      clearUpgradePending()
      return { ok: false, reason: 'reload-failed' }
    }
  }
}

/**
 * @deprecated 兼容旧调用点（0.6.3 的简化版）。新代码请用 runUpgrade() 拿阶段与失败原因。
 * 语义已统一到 runUpgrade：不支持 SW / 拉不到新 SW 时不再强行重载。
 */
export async function upgradeInPlace(waitMs = 1200): Promise<void> {
  await runUpgrade({ waitMs })
}
