// @vitest-environment jsdom
//
// 三端 UA / 落地分流兼容矩阵（赛道 B：多端兼容与验收用例）
//
// 目的：把「手机 / 平板 / 桌面 × iOS / Android / HarmonyOS / Windows / macOS」
// 的判定与首启落点固化成可执行断言，避免以后改 UA 正则时悄悄回归。
// 依据：src/core/device.ts::deviceType 与 src/router.ts::resolveLanding 共用同一套 UA 规则；
// 两者必须一致，否则「有身份时进 /tablet，无身份时却进 /identity」这类错位会复现。
import { describe, it, expect, afterEach } from 'vitest'
import { deviceType } from '../core/device'
import { resolveLanding } from '../router'

type DeviceKind = 'phone' | 'tablet' | 'desktop'

interface Row {
  /** 用例名 / 设备 */
  name: string
  ua: string
  touchPoints: number
  /** deviceType() 期望 */
  kind: DeviceKind
  /** 无身份首启落点 */
  landingNoIdentity: string
  /** 有身份首启落点 */
  landingWithIdentity: string
}

const IPHONE_17 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const IPHONE_12 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 12_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.0 Mobile/15E148 Safari/604.1'
const IPAD_17 =
  'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const IPADOS_AS_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
const ANDROID_PHONE =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
const ANDROID_WEBVIEW =
  'Mozilla/5.0 (Linux; Android 11; SM-A515F Build/RP1A.200720.012; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36'
const ANDROID_TABLET =
  'Mozilla/5.0 (Linux; Android 13; SM-T500) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Tablet'
const HARMONY_PHONE =
  'Mozilla/5.0 (Phone; OpenHarmony 4.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36 ArkWeb/4.1.6.1 Mobile'
const HARMONY_TABLET =
  'Mozilla/5.0 (Tablet; OpenHarmony 4.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36 ArkWeb/4.1.6.1'
const WINDOWS_EDGE =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0'
const MAC_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
const LINUX_CHROME =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

const MATRIX: Row[] = [
  { name: 'iPhone / iOS 17 Safari', ua: IPHONE_17, touchPoints: 5, kind: 'phone', landingNoIdentity: '/install', landingWithIdentity: '/messages' },
  { name: 'iPhone / iOS 12 Safari（低版本）', ua: IPHONE_12, touchPoints: 5, kind: 'phone', landingNoIdentity: '/install', landingWithIdentity: '/messages' },
  { name: 'Android 手机 Chrome', ua: ANDROID_PHONE, touchPoints: 5, kind: 'phone', landingNoIdentity: '/install', landingWithIdentity: '/messages' },
  { name: 'Android WebView（App 内嵌）', ua: ANDROID_WEBVIEW, touchPoints: 5, kind: 'phone', landingNoIdentity: '/install', landingWithIdentity: '/messages' },
  { name: 'HarmonyOS 手机 ArkWeb', ua: HARMONY_PHONE, touchPoints: 5, kind: 'phone', landingNoIdentity: '/install', landingWithIdentity: '/messages' },
  { name: 'iPad / iPadOS Safari', ua: IPAD_17, touchPoints: 5, kind: 'tablet', landingNoIdentity: '/add-device', landingWithIdentity: '/tablet' },
  { name: 'iPadOS 13+ 伪装 Macintosh + 多点触控', ua: IPADOS_AS_MAC, touchPoints: 5, kind: 'tablet', landingNoIdentity: '/add-device', landingWithIdentity: '/tablet' },
  { name: 'Android 平板 Chrome', ua: ANDROID_TABLET, touchPoints: 5, kind: 'tablet', landingNoIdentity: '/add-device', landingWithIdentity: '/tablet' },
  { name: 'HarmonyOS 平板 ArkWeb', ua: HARMONY_TABLET, touchPoints: 5, kind: 'tablet', landingNoIdentity: '/add-device', landingWithIdentity: '/tablet' },
  { name: 'Windows Edge 桌面', ua: WINDOWS_EDGE, touchPoints: 0, kind: 'desktop', landingNoIdentity: '/install', landingWithIdentity: '/pc' },
  { name: 'macOS Safari 桌面（无触控）', ua: MAC_SAFARI, touchPoints: 0, kind: 'desktop', landingNoIdentity: '/install', landingWithIdentity: '/pc' },
  { name: 'Linux Chrome 桌面', ua: LINUX_CHROME, touchPoints: 0, kind: 'desktop', landingNoIdentity: '/install', landingWithIdentity: '/pc' }
]

function setUA(ua: string, touchPoints: number): void {
  Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true })
  Object.defineProperty(navigator, 'maxTouchPoints', { value: touchPoints, configurable: true })
}

afterEach(() => {
  // jsdom 默认 UA 复原，避免影响同文件后续用例
  Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (jsdom)', configurable: true })
  Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true })
})

describe('三端兼容矩阵 · deviceType 与 resolveLanding 必须同口径', () => {
  for (const row of MATRIX) {
    it(`${row.name} → ${row.kind}`, () => {
      setUA(row.ua, row.touchPoints)
      expect(deviceType()).toBe(row.kind)
      // resolveLanding 的触控参数只对「Macintosh + 多点触控」生效，其余设备传 false 也不影响
      const touchTablet = row.kind === 'tablet' && row.ua.includes('Macintosh')
      expect(resolveLanding(false, row.ua, touchTablet), `${row.name} 无身份首启`).toBe(row.landingNoIdentity)
      expect(resolveLanding(true, row.ua, touchTablet), `${row.name} 有身份首启`).toBe(row.landingWithIdentity)
    })
  }

  it('PC / 平板无身份只出不创建身份：桌面进 /install（未装先看安装引导），平板进 /add-device → /install?mode=desktop', () => {
    for (const row of MATRIX.filter(r => r.kind === 'desktop')) {
      setUA(row.ua, row.touchPoints)
      expect(resolveLanding(false, row.ua), row.name).toBe('/install')
    }
    for (const row of MATRIX.filter(r => r.kind === 'tablet')) {
      setUA(row.ua, row.touchPoints)
      const touchTablet = row.ua.includes('Macintosh')
      expect(resolveLanding(false, row.ua, touchTablet), row.name).toBe('/add-device')
    }
  })

  it('只有手机在无身份时才进身份创建/恢复页', () => {
    for (const row of MATRIX.filter(r => r.kind === 'phone')) {
      setUA(row.ua, row.touchPoints)
      expect(resolveLanding(false, row.ua), row.name).toBe('/install')
      expect(resolveLanding(false, row.ua, false, true), row.name + ' 独立窗口').toBe('/identity')
    }
  })

  it('触屏 Windows 笔记本不得误判为平板（maxTouchPoints>1 只对 Macintosh 生效）', () => {
    setUA(WINDOWS_EDGE, 10)
    expect(deviceType()).toBe('desktop')
    expect(resolveLanding(true, WINDOWS_EDGE, false)).toBe('/pc')
  })
})
