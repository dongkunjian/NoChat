// 深色模式：三种偏好——跟随系统 / 浅色 / 深色。
// 默认跟随系统；用户选择存 localStorage，纯本地、不上传、不进身份。
export type ThemePref = 'system' | 'light' | 'dark'
const KEY = 'nochat-theme'

export function getThemePref(): ThemePref {
  const v = localStorage.getItem(KEY)
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'
}

export function setThemePref(p: ThemePref): void {
  localStorage.setItem(KEY, p)
  applyTheme()
}

export function applyTheme(): void {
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
