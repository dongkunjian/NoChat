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
//
// 国内可达硬要求（02 篇 §8 / 05 篇 §7.9 / 06 篇 §3.5）：
//   · 镜像 ≥3 个入口，其中 ≥2 条国内可达（境外只作兜底，github.io 不得唯一）；
//   · 默认中继池 ≥3 条，其中 ≥1 条为「境内 + ICP 已备案」节点；
//     备案号必须由运维填真实值（DOMESTIC_RELAY.icp）——**本仓库不预置任何假备案号**，
//     未填时该条目 enabled=false，池子仍有 ≥3 条可用，用户不会因此连不上。
//   · 任何入口失败都要能 failover 到下一个（见 failoverMirror / nextRelay），
//     并能从镜像取 version.json 自助升级离线种子（见 seedUpgradeUrls）。

/** 当前站点的绝对基址（去掉 hash 与 query，保留到目录结尾的 /）。 */
export function currentOrigin(): string {
  if (typeof window === 'undefined' || !window.location) return DEFAULT_ORIGIN
  const href = window.location.href.split('#')[0].split('?')[0]
  const slash = href.lastIndexOf('/')
  return href.slice(0, slash + 1)
}

// 历史主入口：仅作为「种子清单里的一颗」和离线兜底，不再是唯一命脉。
export const DEFAULT_ORIGIN = 'https://dongkunjian.github.io/NoChat/'

/**
 * 镜像/入口清单（02 篇 §8.3 合并形态）。
 * region='cn' 表示「境内可达」，其中需要域名的（境内主机/CDN/对象存储）**必须 ICP 备案**；
 * verified 表示最近一次人工/自动实测是否通过，UI 只把 verified 的排前面，但都保留。
 */
export type MirrorRegion = 'cn' | 'global'

export interface MirrorInfo {
  /** 完整基址，结尾带 / */
  url: string
  /** UI 展示名（中文） */
  label: string
  region: MirrorRegion
  /** 越小越先；0 是「跟随当前站点」保留位 */
  priority: number
  /** 是否实测可达（false = 待运维上线/待备案，UI 标注但不主动推荐） */
  verified: boolean
  /** 境内节点的备案号（境外留空）；上线前由运维填写真实值 */
  icp?: string
}

/**
 * 境内镜像的占位域名：**上线前必须替换为运维提供的真实已备案域名**。
 * 保留 .example（IANA 文档保留域）而不是随便编一个真域名，避免误导用户以为是活的。
 */
export const CN_MIRROR_PLACEHOLDER_1 = 'https://cn1.nochat.example/'
export const CN_MIRROR_PLACEHOLDER_2 = 'https://cn2.nochat.example/'

export const MIRROR_LIST: MirrorInfo[] = [
  { url: DEFAULT_ORIGIN, label: 'GitHub Pages（海外兜底）', region: 'global', priority: 10, verified: true },
  { url: CN_MIRROR_PLACEHOLDER_1, label: '国内镜像 1（待上线）', region: 'cn', priority: 1, verified: false },
  { url: CN_MIRROR_PLACEHOLDER_2, label: '国内镜像 2（待上线）', region: 'cn', priority: 2, verified: false }
]

// 兼容旧引用：MIRRORS 仍是 string[]，第一项保持历史入口（installUrl 的离线兜底依赖它）。
export const MIRRORS: string[] = MIRROR_LIST.map(m => m.url)

/** 可推荐的入口：verified 优先、priority 次之，当前 origin 永远排第一（运行时）。 */
export function suggestedMirrors(): MirrorInfo[] {
  return [...MIRROR_LIST].sort((a, b) => {
    if (a.verified !== b.verified) return a.verified ? -1 : 1
    return a.priority - b.priority
  })
}

/** 国内可达入口数（region==='cn'）；用于自检与「设置 → 网络」展示。 */
export function domesticMirrorCount(): number {
  return MIRROR_LIST.filter(m => m.region === 'cn').length
}

/**
 * failover：当前入口失败时挑下一个还没试过的入口。
 * 只剩当前 origin 时返回 null（调用方提示「换个入口」即可）。
 */
export function failoverMirror(failedUrl: string, tried: string[] = []): MirrorInfo | null {
  const bad = new Set([failedUrl, ...tried])
  return suggestedMirrors().find(m => !bad.has(m.url)) || null
}

/**
 * 离线种子自助升级：从镜像取 version.json 自查版本。
 * 顺序同 suggestedMirrors（当前站点优先由调用方补在首位）。
 */
export function seedUpgradeUrls(base?: string): string[] {
  const urls = suggestedMirrors().map(m => `${m.url.replace(/\/$/, '')}/version.json`)
  if (base) urls.unshift(`${base.replace(/\/$/, '')}/version.json`)
  return Array.from(new Set(urls))
}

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

// 「添加设备」链接已废除（方案 §0/§3.4）：二维码里的身份码明文进 URL 是不该有的主路径。
// 添加设备的码是 handoff.createClaim() 生成的一次性 session（#/add-device?s=...&x=...），不含身份。

/**
 * 「扫码安装」链接：欢迎页上的二维码内容。
 * 指向当前正在用的这个 http(s) 站点根，手机/平板扫开就是欢迎页，可一键装到桌面。
 * 铁律：跟随当前站点——从哪个镜像/种子打开就指向哪个，GitHub 挂了活着的镜像照样能装。
 * 离线种子是 file://，手机打不开，回退到种子清单里**最该推荐的那一个**（06 篇 §3.4(e)：国内首选）。
 * 「最该推荐」= verified 优先、priority 次之；今天等于 GitHub，境内镜像上线并实测通过后会自动变成境内节点。
 */
export function installUrl(base?: string): string {
  let origin = base || currentOrigin()
  if (!/^https?:\/\//i.test(origin)) origin = suggestedMirrors()[0]?.url || MIRRORS[0]
  return origin.replace(/\/$/, '') + '/'
}

// 兼容旧引用：APP_ORIGIN 指向历史入口，但新代码应优先用 currentOrigin()。
export const APP_ORIGIN = DEFAULT_ORIGIN

// ---------------------------------------------------------------------------
// 中继默认池（国内优先，≥3 条；境外只作兜底）
// ---------------------------------------------------------------------------

/** 境内节点的域名与备案号：**运维必须填真实值**，本仓库不预置假备案号。 */
export const DOMESTIC_RELAY = {
  /** 例：wss://relay-cn1.<你的已备案域名> */
  url: 'wss://relay-cn1.nochat.example',
  /** 备案号必须可查（05 篇 §7.9：「关于 / 转话站」页须注明"备案号可查"） */
  icp: ''
}

export type RelayRegion = 'cn' | 'global'

export interface RelayPreset {
  url: string
  region: RelayRegion
  /** 境内节点必填；境外为空串 */
  icp: string
  /** 实测国内可达 */
  verified: boolean
  enabled: boolean
  priority: number
}

/** 池子门槛：02 篇 §8.4 / 05 篇 §7.9。 */
export const MIN_RELAY_POOL = 3
export const MIN_DOMESTIC_RELAYS = 1

/**
 * 默认中继清单（顺序即优先序）。
 * 境内条目在 icp 未填时自动 enabled=false —— 宁可少一条，也不让用户连一个"假装已备案"的节点。
 */
export const RELAY_PRESETS: RelayPreset[] = [
  { url: DOMESTIC_RELAY.url, region: 'cn', icp: DOMESTIC_RELAY.icp, verified: false, enabled: DOMESTIC_RELAY.icp.length > 0, priority: 1 },
  { url: 'wss://relay.nostr.info', region: 'global', icp: '', verified: true, enabled: true, priority: 10 },
  { url: 'wss://relay.damus.io', region: 'global', icp: '', verified: true, enabled: true, priority: 20 },
  { url: 'wss://nos.lol', region: 'global', icp: '', verified: true, enabled: true, priority: 30 }
]

/** 实际启用的默认池（≥MIN_RELAY_POOL 条）。 */
export function defaultRelays(): RelayPreset[] {
  return RELAY_PRESETS.filter(r => r.enabled)
}

/** 默认池里是否已有「境内 + 已备案」节点。没填备案号时 false，UI 据此提示「境内线路待上线」。 */
export function hasDomesticRelay(): boolean {
  return defaultRelays().some(r => r.region === 'cn' && r.icp.length > 0)
}

/** 池内 failover：当前节点挂了挑下一个（不重复、不返回自己）。 */
export function nextRelay(currentUrl: string, tried: string[] = []): RelayPreset | null {
  const bad = new Set([currentUrl, ...tried])
  return defaultRelays().find(r => !bad.has(r.url)) || null
}

/**
 * 发版体检：默认池还差什么（空数组 = 达标）。
 *
 * 「≥1 条境内 + ICP 已备案」这条**只能由运维填真实备案号来满足**，代码里不允许编一个假号
 * 蒙混过关。所以这里把它变成一个显式的、可被 CI / 「设置 → 网络」页读到的缺口，
 * 而不是悄悄降级成"看起来达标"。
 */
export function relayPoolGap(): string[] {
  const gaps: string[] = []
  const pool = defaultRelays()
  if (pool.length < MIN_RELAY_POOL) gaps.push(`默认转话站只有 ${pool.length} 条，至少要 ${MIN_RELAY_POOL} 条`)
  const domestic = pool.filter(r => r.region === 'cn' && r.icp.length > 0)
  if (domestic.length < MIN_DOMESTIC_RELAYS) {
    gaps.push(
      DOMESTIC_RELAY.icp
        ? `境内已备案转话站只有 ${domestic.length} 条，至少要 ${MIN_DOMESTIC_RELAYS} 条`
        : '境内转话站还没填备案号（DOMESTIC_RELAY.icp 由运维填真实值），境内线路暂未启用'
    )
  }
  return gaps
}

/** 镜像侧的同款体检：≥3 个入口、≥2 条国内可达。 */
export function mirrorPoolGap(): string[] {
  const gaps: string[] = []
  if (MIRROR_LIST.length < 3) gaps.push(`镜像只有 ${MIRROR_LIST.length} 个，至少要 3 个`)
  if (domesticMirrorCount() < 2) gaps.push(`国内可达镜像只有 ${domesticMirrorCount()} 个，至少要 2 个`)
  if (MIRROR_LIST.every(m => m.url.includes('github'))) gaps.push('GitHub 是唯一入口，被封就断链')
  return gaps
}
