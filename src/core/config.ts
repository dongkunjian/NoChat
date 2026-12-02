// 分发地址配置 · 抗封地基
// 铁律：没有官方版本，统一的是协议不是软件。任何一个活着的种子/镜像都能发出可用的邀请。
//
// 1) 链接不再写死某个中心地址，而是跟随「当前正在用的这个站点」。
//    A 从任意镜像（GitHub / Gitee / 别人的本地种子 / 离线 HTML）打开 NoChat，
//    他发出的邀请码、配对码就指向那个地址——那个地址活着，B 就能加上他。
//    即使 GitHub 账号被封、仓库下架，只要有人还在用某个副本，链就不断。
// 2) MIRRORS 是「种子清单」，不是权威中心：只是候选入口，谁都能改、谁都能加，
//    找不到也不影响已有用户继续聊天。
// 3) 地址为 relative（./）时以当前页面为基准，兼容离线种子 file:// 打开。

/** 当前站点的绝对基址（去掉 hash 与 query，保留到目录结尾的 /）。 */
export function currentOrigin(): string {
  if (typeof window === 'undefined' || !window.location) return DEFAULT_ORIGIN
  const href = window.location.href.split('#')[0].split('?')[0]
  const slash = href.lastIndexOf('/')
  return href.slice(0, slash + 1)
}

// 历史主入口：仅作为「种子清单里的一颗」和离线兜底，不再是唯一命脉。
export const DEFAULT_ORIGIN = 'https://dongkunjian.github.io/NoChat/'

// 已知镜像候选（可被用户/打包者增改；程序只把它们当可选入口，不依赖任何一个）。
export const MIRRORS: string[] = [
  DEFAULT_ORIGIN
]

/** 生成一个指向「当前站点」的深度链接。base 可覆盖（用于测试或换镜像）。 */
function deepLink(pathAndQuery: string, base?: string): string {
  const origin = (base || currentOrigin()).replace(/\/$/, '')
  return `${origin}/#${pathAndQuery}`
}

// 生成邀请链接：扫码的人打开它 → 自动加我为好友。
// 兼容性：传了任意 base 就用 base；否则跟随当前地址（默认可用，测试可注入）。
export function inviteUrl(cardJson: string, base?: string): string {
  return deepLink(`/invite?c=${encodeURIComponent(cardJson)}`, base)
}

// 「添加设备」链接已废除（方案 §0/§3.4）：二维码里的恢复码明文进 URL 是不该有的主路径。
// 添加设备的码是 handoff.createClaim() 生成的一次性 session（#/add-device?s=...&x=...），不含身份。

/**
 * 「扫码安装」链接：欢迎页上的二维码内容。
 * 指向当前正在用的这个 http(s) 站点根，手机/平板扫开就是欢迎页，可一键装到桌面。
 * 铁律：跟随当前站点——从哪个镜像/种子打开就指向哪个，GitHub 挂了活着的镜像照样能装。
 * 离线种子是 file://，手机打不开，回退到种子清单里的第一个入口。
 */
export function installUrl(base?: string): string {
  let origin = base || currentOrigin()
  if (!/^https?:\/\//i.test(origin)) origin = MIRRORS[0]
  return origin.replace(/\/$/, '') + '/'
}

// 兼容旧引用：APP_ORIGIN 指向历史入口，但新代码应优先用 currentOrigin()。
export const APP_ORIGIN = DEFAULT_ORIGIN
