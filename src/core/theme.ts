// 深色模式：三种偏好——跟随系统 / 浅色 / 深色。
// 默认跟随系统；用户选择存 localStorage，纯本地、不上传、不进身份。
// 多端同步（方案 §3.2）：在一端切换外观，另一端的同步包会带着同一个值过来；
// 这里用 broadcast 参数控制是否把这次改动广播出去（接收方应用时传 false，避免回声）。
//
// 注意：buildSnapshot() 会读本偏好，而它可能在 node（测试）里被调用——localStorage /
// document 都可能不存在，所以全部走安全访问，读不到就当 'system'。
import { syncSetting } from './sync'

export type ThemePref = 'system' | 'light' | 'dark'
const KEY = 'nochat-theme'

function ls(): Storage | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null } catch { return null }
}

export function getThemePref(): ThemePref {
  let v: string | null = null
  try { v = ls()?.getItem(KEY) ?? null } catch { v = null }
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'
}

/**
 * 设置外观偏好。
 * @param p 偏好值
 * @param broadcast 是否把这次改动同步给同号的其他设备（默认 true；应用别端同步包时传 false）
 */
export function setThemePref(p: ThemePref, broadcast = true): void {
  const changed = getThemePref() !== p
  try { ls()?.setItem(KEY, p) } catch { /* 隐私模式下写不进去，不影响本次生效 */ }
  applyTheme()
  if (broadcast && changed) {
    try { syncSetting('theme', p) } catch { /* 无身份/无 DB 环境下忽略，外观照常生效 */ }
  }
}

export function applyTheme(): void {
  if (typeof document === 'undefined') return
  const pref = getThemePref()
  const prefersDark = typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches
  const dark = pref === 'dark' || (pref === 'system' && prefersDark)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}

// 跟随系统时，系统主题变化要实时响应。
export function watchSystemTheme(): () => void {
  const mq = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-color-scheme: dark)') : null
  if (!mq) return () => {}
  const handler = () => { if (getThemePref() === 'system') applyTheme() }
  mq.addEventListener?.('change', handler)
  return () => mq.removeEventListener?.('change', handler)
}
