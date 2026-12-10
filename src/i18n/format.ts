/**
 * 格式化层 —— 时间 / 日期 / 数字 / 文件大小，全部走原生 `Intl`（07 §4.4）
 *
 * 纪律：
 * 1. **禁止**裸 `toLocaleString()` / 手拼中文时间串（现状代码里的"昨天 09:18"是硬编码）。
 * 2. 语言只影响**表现形式**，数据永远存 UTC 毫秒。
 * 3. 单位 `B/KB/MB/GB` 与 `NC号`、版本号**不翻译、不加千分位**。
 * 4. 不引任何日期库：`Intl` 在 Chromium/WebKit/Firefox 与 Node 18+ 全部可用。
 */

import type { Locale } from './types'

/** locale → Intl 用的标签（en-GB/en-AU 归 en，地区差异交给 Intl 自己处理） */
export function intlLocale(locale: Locale): string {
  return locale
}

function safeDate(value: number | Date): Date {
  return value instanceof Date ? value : new Date(value)
}

/** 会话列表时间：zh 显示「今天 09:18」，en 显示「09:18」（模板由调用方决定，这里只出时间） */
export function formatTime(
  value: number | Date,
  locale: Locale,
  options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' },
): string {
  return new Intl.DateTimeFormat(intlLocale(locale), options).format(safeDate(value))
}

/** 完整日期时间（聊天详情、设备「上次在线」等） */
export function formatDateTime(
  value: number | Date,
  locale: Locale,
  options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  },
): string {
  return new Intl.DateTimeFormat(intlLocale(locale), options).format(safeDate(value))
}

/** 月/日或星期（比"昨天"更早的会话时间） */
export function formatDayStamp(
  value: number | Date,
  locale: Locale,
  now: number | Date = Date.now(),
): string {
  const target = safeDate(value)
  const current = safeDate(now)
  const sameYear = target.getFullYear() === current.getFullYear()
  return new Intl.DateTimeFormat(
    intlLocale(locale),
    sameYear ? { month: 'numeric', day: 'numeric' } : { year: 'numeric', month: 'numeric', day: 'numeric' },
  ).format(target)
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/**
 * 相对时间（"3 分钟前" / "3 minutes ago"）。
 * 用 `numeric: 'auto'` 让各语言自然表达（en 会输出 yesterday 而不是 1 day ago）。
 */
export function formatRelative(
  value: number | Date,
  locale: Locale,
  now: number | Date = Date.now(),
): string {
  const target = safeDate(value).getTime()
  const current = safeDate(now).getTime()
  const diff = target - current
  const abs = Math.abs(diff)
  const formatter = new Intl.RelativeTimeFormat(intlLocale(locale), {
    numeric: 'auto',
  })

  if (abs < MINUTE) return formatter.format(0, 'second')
  if (abs < HOUR) return formatter.format(Math.round(diff / MINUTE), 'minute')
  if (abs < DAY) return formatter.format(Math.round(diff / HOUR), 'hour')
  if (abs < 30 * DAY) return formatter.format(Math.round(diff / DAY), 'day')
  if (abs < 365 * DAY) return formatter.format(Math.round(diff / (30 * DAY)), 'month')
  return formatter.format(Math.round(diff / (365 * DAY)), 'year')
}

/** 数字：默认按 locale 分组；身份码序号/NC号/版本号必须传 `group: false` */
export function formatNumber(
  value: number,
  locale: Locale,
  options: Intl.NumberFormatOptions = {},
): string {
  return new Intl.NumberFormat(intlLocale(locale), options).format(value)
}

/** 成员数等"带单位"的数字（单位词走语言包 key，如 `group.memberCount`） */
export function formatCount(value: number, locale: Locale): string {
  return new Intl.NumberFormat(intlLocale(locale)).format(value)
}

const FILE_SIZE_UNITS = ['B', 'KB', 'MB', 'GB'] as const

/**
 * 文件大小：数值本地化，**单位固定不译**（画布即 `1.2 MB`）。
 * 例：zh → `1.2 MB`，en → `1.2 MB`，de → `1,2 MB`。
 */
export function formatFileSize(bytes: number, locale: Locale): string {
  if (!Number.isFinite(bytes) || bytes < 0) return `0 ${FILE_SIZE_UNITS[0]}`
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < FILE_SIZE_UNITS.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  const rounded =
    unitIndex === 0
      ? formatNumber(Math.round(value), locale, { useGrouping: false })
      : formatNumber(value, locale, {
          minimumFractionDigits: 0,
          maximumFractionDigits: 1,
        })
  return `${rounded} ${FILE_SIZE_UNITS[unitIndex]}`
}

/** 未读角标：>99 折叠成 `99+`（`common.unreadOverflow`），个位与十位走本函数 */
export function formatUnread(count: number, locale: Locale, overflow = 99): string {
  if (!Number.isFinite(count) || count <= 0) return ''
  if (count > overflow) return `${formatNumber(overflow, locale, { useGrouping: false })}+`
  return formatNumber(count, locale, { useGrouping: false })
}

/** 某时刻是否与"现在"同一天（会话列表决定是否加"今天"前缀） */
export function isSameDay(
  value: number | Date,
  now: number | Date = Date.now(),
): boolean {
  const a = safeDate(value)
  const b = safeDate(now)
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** 是否昨天（配合 `time.yesterday` 词条） */
export function isYesterday(
  value: number | Date,
  now: number | Date = Date.now(),
): boolean {
  const a = safeDate(value)
  const b = safeDate(now)
  const diffDays = Math.round(
    (new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() -
      new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()) /
      DAY,
  )
  return diffDays === 1
}

/** 排序比较器：按当前 locale 排序（替换现状 `localeCompare(a, 'zh-CN')` 的硬编码） */
export function createCollator(locale: Locale): (a: string, b: string) => number {
  const collator = new Intl.Collator(intlLocale(locale), {
    sensitivity: 'base',
    numeric: true,
  })
  return (a, b) => collator.compare(a, b)
}
