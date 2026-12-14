// PWA 入口状态机：把“有没有身份 / 是否独立窗口 / 是否从更新入口来 / 是否移动端”组合成唯一落点。
// 目的：删掉桌面图标、装/未装、升级、浏览器缓存旧包时，不把用户误送到“创建身份”。
export type EntrySurface = 'install' | 'update' | 'messages' | 'identity' | 'add-device'

export interface EntryInput {
  hasIdentity: boolean
  /** display-mode standalone / navigator.standalone */
  standalone: boolean
  mobile: boolean
  tablet: boolean
  /** URL 带 from=update（从已装 PWA 的“检查新版本”跳到浏览器） */
  fromUpdate?: boolean
  updateAvailable?: boolean
}

export interface EntryDecision {
  surface: EntrySurface
  /** 安装页/更新页是否展示安装步骤 */
  showInstallSteps: boolean
  /** 是否提示“身份在已安装的 App 里，浏览器是另一份存储” */
  showInstalledHint: boolean
  title: string
}

export function decideEntry(input: EntryInput): EntryDecision {
  const { hasIdentity, standalone, mobile, tablet, fromUpdate, updateAvailable } = input
  if (fromUpdate && mobile && !standalone) {
    return {
      surface: updateAvailable ? 'update' : 'install',
      showInstallSteps: true,
      showInstalledHint: true,
      title: updateAvailable ? '更新 / 安装到桌面' : '安装到桌面',
    }
  }
  if (hasIdentity) {
    return { surface: 'messages', showInstallSteps: false, showInstalledHint: false, title: '消息' }
  }
  if (standalone && mobile) {
    // 手机独立窗口里却没有身份：PWA 存储被清过（删 App/清站点数据），只能重新创建或恢复。
    return { surface: 'identity', showInstallSteps: false, showInstalledHint: false, title: '创建或恢复身份' }
  }
  if (tablet || !mobile) {
    // PC/平板永远是消费者：无身份先去“首次使用”页，页面同时给手机扫码登录与安装 PWA 两个独立入口。
    return { surface: 'install', showInstallSteps: true, showInstalledHint: false, title: '在这台电脑 / 平板上使用 NoChat' }
  }
  return { surface: 'install', showInstallSteps: true, showInstalledHint: true, title: '安装到桌面' }
}

/** 独立窗口判定（iOS 12 没有 matchMedia 的 display-mode 也要兜住）。 */
export function detectStandalone(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  try {
    if (typeof window.matchMedia === 'function') {
      if (window.matchMedia('(display-mode: standalone)').matches) return true
      if (window.matchMedia('(display-mode: fullscreen)').matches) return true
    }
  } catch { /* 老浏览器 */ }
  return (navigator as Navigator & { standalone?: boolean }).standalone === true
}
