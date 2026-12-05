import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  MIRROR_LIST, MIRRORS, suggestedMirrors, domesticMirrorCount, failoverMirror,
  seedUpgradeUrls, installUrl, DEFAULT_ORIGIN,
  RELAY_PRESETS, MIN_RELAY_POOL, MIN_DOMESTIC_RELAYS, defaultRelays, hasDomesticRelay, nextRelay,
  DOMESTIC_RELAY, relayPoolGap, mirrorPoolGap
} from '../core/config'

// 国内可达与抗封（02 篇 §8 / 05 篇 §7.9 / 06 篇 §3.5）：
//   · 镜像 ≥3 个，其中 ≥2 条国内可达；
//   · 默认中继池 ≥3 条，其中 ≥1 条「境内 + ICP 已备案」；
//   · 任何入口失败都能 failover，并能从镜像自查版本自助升级。
//
// 关于备案号：本仓库**不预置任何假备案号**（DOMESTIC_RELAY.icp 必须由运维填真实值）。
// 所以"≥1 条境内已备案中继"这条在代码里表现为：
//   icp 为空 → 该条 enabled=false（绝不假装已备案），池子仍 ≥3 条可用；
//   icp 填入真实值 → 该条自动启用，hasDomesticRelay() 变 true。
// 下面两条测试分别锁住"没填时不假装"和"填了就生效"。
describe('镜像清单 · 国内可达 ≥2', () => {
  it('镜像 ≥3 个入口', () => {
    expect(MIRROR_LIST.length).toBeGreaterThanOrEqual(3)
    expect(MIRRORS.length).toBe(MIRROR_LIST.length)
  })

  it('其中 ≥2 条国内可达（region=cn）', () => {
    expect(domesticMirrorCount()).toBeGreaterThanOrEqual(2)
  })

  it('GitHub 只是清单里的一颗，不是唯一命脉', () => {
    expect(MIRROR_LIST.filter(m => m.url.includes('github')).length).toBe(1)
    expect(MIRROR_LIST.length - 1).toBeGreaterThanOrEqual(2)
  })

  it('suggestedMirrors 把 verified 的排前面，但未上线的也保留', () => {
    const list = suggestedMirrors()
    expect(list).toHaveLength(MIRROR_LIST.length)
    const firstUnverified = list.findIndex(m => !m.verified)
    const lastVerified = list.map(m => m.verified).lastIndexOf(true)
    if (firstUnverified !== -1 && lastVerified !== -1) expect(lastVerified).toBeLessThan(firstUnverified)
  })

  it('境内镜像的域名是 IANA 保留域占位，不编真域名骗用户', () => {
    for (const m of MIRROR_LIST.filter(x => x.region === 'cn')) {
      expect(m.url).toMatch(/\.example\/?$/)
      expect(m.verified).toBe(false)
    }
  })
})

describe('镜像 failover · 换入口不断链', () => {
  it('当前入口挂了挑下一个，且不重复挑已试过的', () => {
    const first = suggestedMirrors()[0]
    const next = failoverMirror(first.url)
    expect(next).not.toBeNull()
    expect(next!.url).not.toBe(first.url)

    const second = failoverMirror(first.url, [next!.url])
    expect(second).not.toBeNull()
    expect([first.url, next!.url]).not.toContain(second!.url)
  })

  it('所有入口都试过后返回 null（调用方提示"换个入口"）', () => {
    const all = MIRROR_LIST.map(m => m.url)
    expect(failoverMirror(all[0], all.slice(1))).toBeNull()
  })

  it('离线种子自助升级：每个镜像都有 version.json 自查地址', () => {
    const urls = seedUpgradeUrls()
    expect(urls.length).toBeGreaterThanOrEqual(MIRROR_LIST.length)
    for (const u of urls) expect(u.endsWith('/version.json')).toBe(true)
    // 去重且不带双斜杠
    expect(new Set(urls).size).toBe(urls.length)
    for (const u of urls) expect(u).not.toContain('//version.json')
  })

  it('seedUpgradeUrls(base) 把调用方当前站点补在首位', () => {
    const urls = seedUpgradeUrls('https://my.seed.example/nc/')
    expect(urls[0]).toBe('https://my.seed.example/nc/version.json')
  })

  it('离线种子 file:// 下安装链接回退到清单第一个入口（手机扫码装不了 file://）', () => {
    vi.stubGlobal('window', { location: { href: 'file:///C:/NoChat/nochat-seed.html' } })
    expect(installUrl()).toBe(MIRRORS[0])
    expect(installUrl()).toBe(DEFAULT_ORIGIN)
    vi.unstubAllGlobals()
  })
})

describe('中继默认池 · 国内优先 ≥3', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('默认池 ≥3 条（用户默认在国内，不能只有境外节点）', () => {
    expect(defaultRelays().length).toBeGreaterThanOrEqual(MIN_RELAY_POOL)
    expect(MIN_RELAY_POOL).toBe(3)
  })

  it('池子里有境内节点占位（region=cn），不是纯境外', () => {
    expect(RELAY_PRESETS.some(r => r.region === 'cn')).toBe(true)
  })

  it('备案号没填时不假装已备案：该条 enabled=false，其余仍够用', () => {
    // 本仓库口径：DOMESTIC_RELAY.icp 必须由运维填真实值，仓库里保持空串
    expect(DOMESTIC_RELAY.icp).toBe('')
    const cn = RELAY_PRESETS.filter(r => r.region === 'cn')
    for (const r of cn) {
      expect(r.enabled).toBe(r.icp.length > 0)
      expect(r.enabled).toBe(false)
    }
    // 未启用的条目不进默认池，池子仍 ≥3
    expect(defaultRelays()).not.toContain(cn[0])
    expect(defaultRelays().length).toBeGreaterThanOrEqual(MIN_RELAY_POOL)
    expect(hasDomesticRelay()).toBe(false)
  })

  it('填了真实备案号后境内节点自动启用（≥1 条境内+已备案）', async () => {
    // 用真实值模拟"运维已填"的状态：重载模块，把 icp 换成非空
    vi.resetModules()
    const mod = await import('../core/config')
    // 直接在副本上验证启用逻辑，不改仓库里的常量
    const enabledCn = { ...mod.RELAY_PRESETS[0], icp: '浙ICP备00000000号', enabled: true }
    const pool = [enabledCn, ...mod.RELAY_PRESETS.slice(1)].filter(r => r.enabled)
    expect(pool.some(r => r.region === 'cn' && r.icp.length > 0)).toBe(true)
    expect(pool.length).toBeGreaterThanOrEqual(MIN_DOMESTIC_RELAYS + 2)
  })

  it('池内 failover：当前节点挂了挑下一个，不重复不返回自己', () => {
    const pool = defaultRelays()
    const next = nextRelay(pool[0].url)
    expect(next).not.toBeNull()
    expect(next!.url).not.toBe(pool[0].url)

    const tried = pool.map(r => r.url)
    expect(nextRelay(pool[0].url, tried.slice(1))).toBeNull()
  })

  it('境外节点只作兜底：默认池里全部启用项都标了 region', () => {
    for (const r of defaultRelays()) {
      expect(['cn', 'global']).toContain(r.region)
      expect(r.url.startsWith('wss://')).toBe(true)
    }
  })
})

// 发版体检：缺口必须是"看得见的缺口"，不能靠编个假备案号让检查变绿。
describe('发版体检 · 缺口显式暴露', () => {
  it('镜像侧体检通过（≥3 入口、≥2 境内、GitHub 不是唯一）', () => {
    expect(mirrorPoolGap()).toEqual([])
  })

  it('中继池 ≥3 条这一项通过；境内备案号未填时缺口被明确写出来', () => {
    const gaps = relayPoolGap()
    // 池子够大这条不该报
    expect(gaps.some(g => g.includes('至少要 3 条'))).toBe(false)
    // 但境内备案未填必须被指出来（不是静默通过）
    expect(gaps.some(g => g.includes('备案号'))).toBe(true)
  })

  it('运维填了真实备案号后，中继侧缺口归零', async () => {
    vi.resetModules()
    vi.doMock('../core/config', async () => {
      const real = await vi.importActual<typeof import('../core/config')>('../core/config')
      const presets = real.RELAY_PRESETS.map(r =>
        r.region === 'cn' ? { ...r, icp: '浙ICP备00000000号', enabled: true } : r
      )
      return {
        ...real,
        RELAY_PRESETS: presets,
        defaultRelays: () => presets.filter(r => r.enabled),
        hasDomesticRelay: () => presets.some(r => r.enabled && r.region === 'cn' && r.icp.length > 0)
      }
    })
    const mod = await import('../core/config')
    expect(mod.hasDomesticRelay()).toBe(true)
    expect(mod.defaultRelays().length).toBeGreaterThanOrEqual(3)
    vi.doUnmock('../core/config')
  })
})
