// 升级自查：只检查 GitHub 仓库的 release，提示用户自己决定，绝不自动安装。
export const REPO = 'dongkunjian/NoChat'
export const VERSION = '0.1.0'

export interface UpdateInfo {
  current: string
  latest: string
  url: string
  hasUpdate: boolean
}

export async function checkUpdate(): Promise<UpdateInfo | null> {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { 'User-Agent': 'NoChat-PWA' }
    })
    if (!r.ok) return null
    const j = await r.json()
    const latest = String(j.tag_name || '').replace(/^v/, '')
    if (!latest) return null
    return {
      current: VERSION,
      latest,
      url: j.html_url || `https://github.com/${REPO}/releases`,
      hasUpdate: compareVersion(latest, VERSION) > 0
    }
  } catch { return null }
}

function compareVersion(a: string, b: string): number {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const x = pa[i] || 0, y = pb[i] || 0
    if (x !== y) return x - y
  }
  return 0
}
