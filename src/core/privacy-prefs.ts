// 隐私偏好（本地持久化，与 PrivacyView 共用同一 key）。
// 「隐私开关都是真实可切换的状态，不做死按钮」：读回执开关真的决定 ChatView 是否发送已读回执；
// 消息预览开关决定消息列表是否显示正文摘要。
export const PRIVACY_PREF_KEY = 'nochat-privacy-prefs'
export const PRIVACY_PREFS_EVENT = 'nochat:privacy-prefs-changed'

export interface PrivacyPrefs {
  /** 通过 NC 号加我 */
  byNC: boolean
  /** 通过二维码加我 */
  byQR: boolean
  /** 在遇见广场被看到 */
  inPlaza: boolean
  /** 显示消息内容预览 */
  preview: boolean
  /** 发送已读回执 */
  readReceipt: boolean
  /** 接收离线消息 */
  offlineMsg: boolean
}

export const PRIVACY_DEFAULTS: PrivacyPrefs = {
  byNC: true,
  byQR: true,
  inPlaza: true,
  preview: true,
  readReceipt: true,
  offlineMsg: true,
}

/** 尚未接真实核心逻辑的四项：UI 必须置灰并标注「暂未开放」，不得只写 localStorage 假装生效。 */
export const PRIVACY_UNSUPPORTED_KEYS: ReadonlyArray<keyof PrivacyPrefs> = ['byNC', 'byQR', 'inPlaza', 'offlineMsg']

export function isPrivacyToggleWired(key: keyof PrivacyPrefs): boolean {
  return !PRIVACY_UNSUPPORTED_KEYS.includes(key)
}

export function readPrivacyPrefs(): PrivacyPrefs {
  const out: PrivacyPrefs = { ...PRIVACY_DEFAULTS }
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PRIVACY_PREF_KEY) : null
    if (!raw) return out
    const p = JSON.parse(raw) as Partial<PrivacyPrefs> & { searchableByNC?: boolean }
    if (typeof p.byNC === 'boolean') out.byNC = p.byNC
    else if (typeof p.searchableByNC === 'boolean') out.byNC = p.searchableByNC
    if (typeof p.byQR === 'boolean') out.byQR = p.byQR
    if (typeof p.inPlaza === 'boolean') out.inPlaza = p.inPlaza
    if (typeof p.preview === 'boolean') out.preview = p.preview
    if (typeof p.readReceipt === 'boolean') out.readReceipt = p.readReceipt
    if (typeof p.offlineMsg === 'boolean') out.offlineMsg = p.offlineMsg
  } catch { /* 坏数据按默认值 */ }
  return out
}

export function writePrivacyPrefs(p: PrivacyPrefs): void {
  try { localStorage.setItem(PRIVACY_PREF_KEY, JSON.stringify(p)) } catch { /* 存不下不影响本次生效 */ }
  try { if (typeof window !== 'undefined') window.dispatchEvent(new Event(PRIVACY_PREFS_EVENT)) } catch { /* ignore */ }
}


