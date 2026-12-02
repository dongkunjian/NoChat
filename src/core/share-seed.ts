// 把整个 NoChat 当文件分享给身边的人：老用户即种子，面对面可传。
// 主路径 Web Share API Level 2：调起系统分享（安卓附近分享/蓝牙、iOS AirDrop、国内微信文件），
// 由系统处理传输——不需要我们的服务器，也不需要对方此刻能访问 GitHub。
// 限制：需 HTTPS + 用户手势；canShare 不支持时降级为下载种子自己发。

const SEED_PATH = './nochat-seed.html'

export interface ShareSeedResult {
  ok: boolean
  via: 'system' | 'download' | 'unsupported' | 'error'
  message: string
}

/** 设备能否把文件分享出去（系统分享面板）。 */
export function canShareSeed(): boolean {
  if (typeof navigator === 'undefined') return false
  const n = navigator as Navigator & { canShare?: (d: { files?: File[] }) => boolean }
  return typeof n.canShare === 'function' && typeof (n as any).share === 'function'
}

/** 调起系统分享，把种子 HTML 作为文件发出去。必须由用户点击触发。 */
export async function shareSeed(): Promise<ShareSeedResult> {
  try {
    const res = await fetch(SEED_PATH, { cache: 'no-store' })
    if (!res.ok) throw new Error('fetch failed')
    const blob = await res.blob()
    const file = new File([blob], 'NoChat-离线种子.html', { type: 'text/html' })
    const n = navigator as Navigator & { canShare?: (d: { files?: File[] }) => boolean; share?: (d: { files?: File[]; title?: string; text?: string }) => Promise<void> }
    if (n.canShare && n.share && n.canShare({ files: [file] })) {
      await n.share({ files: [file], title: 'NoChat', text: '用浏览器打开，把 NoChat 装到你的设备' })
      return { ok: true, via: 'system', message: '已调起系统分享' }
    }
    // 不支持系统分享 → 直接下载种子，让用户自己发（微信/AirDrop/蓝牙都行）
    downloadSeed()
    return { ok: true, via: 'download', message: '已下载离线种子，把它发给朋友即可' }
  } catch {
    return { ok: false, via: 'error', message: '种子暂时读不到，请稍后再试' }
  }
}

/** 降级：下载种子 HTML 到本机。 */
export function downloadSeed() {
  const a = document.createElement('a')
  a.href = SEED_PATH
  a.download = 'NoChat-离线种子.html'
  document.body.appendChild(a)
  a.click()
  a.remove()
}
