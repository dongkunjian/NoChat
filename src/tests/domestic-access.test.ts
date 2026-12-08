import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  MIRROR_LIST, MIRRORS, suggestedMirrors, domesticMirrorCount, failoverMirror,
  seedUpgradeUrls, installUrl, DEFAULT_ORIGIN,
  RELAY_PRESETS, MIN_RELAY_POOL, MIN_DOMESTIC_RELAYS, defaultRelays, hasDomesticRelay, nextRelay,
  DOMESTIC_RELAY, relayPoolGap, mirrorPoolGap
} from '../core/config'

// 国内可达 = 分布式自主解决（老板铁律 2026-12-08：项目无主人、不属于任何个人）：
//   · 没有官方中继、没有 ICP 门槛、没有任何主体办备案的义务；
//   · 人人都是分发点：每个 fork 用户有自己的镜像入口，另有离线种子、P2P/WebRTC 直连、
//     用户自助添加的中继 / 公共种子中继共同构成可达网；
//   · ICP 只是个别节点的可选展示信息，绝不是启用开关——这是本测试要锁住的核心口径，
//     防止以后有人把「没填 ICP 就禁用」的中心化错误逻辑改回来。
describe('镜像清单 · 人人都是分发点', () => {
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

  it('suggestedMirrors 把 verified 的排前面，但未验证的也保留', () => {
    const list = suggestedMirrors()
    expect(list).toHaveLength(MIRROR_LIST.length)
    const firstUnverified = list.findIndex(m => !m.verified)
    const lastVerified = list.map(m => m.verified).lastIndexOf(true)
    if (firstUnverified !== -1 && lastVerified !== -1) expect(lastVerified).toBeLessThan(firstUnverified)
  })

  it('境内镜像是分布式占位模板（.example），不是官方节点、不编真域名骗用户', () => {
    for (const m of MIRROR_LIST.filter(x => x.region === 'cn')) {
      expect(m.url).toMatch(/\.example\/?$/)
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

describe('中继默认池 · 分布式多路由冗余 ≥3（无 ICP 门槛）', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('默认池 ≥3 条（多路由冗余，不设 ICP 门槛）', () => {
    expect(defaultRelays().length).toBeGreaterThanOrEqual(MIN_RELAY_POOL)
    expect(MIN_RELAY_POOL).toBe(3)
  })

  it('池子里有境内/近场节点占位（region=cn），不是纯境外', () => {
    expect(RELAY_PRESETS.some(r => r.region === 'cn')).toBe(true)
  })

  it('铁律锁死：ICP 为空也照常启用，绝不因为没备案就禁用节点', () => {
    // 这是老板点名纠正的中心化错误逻辑：以前 enabled = icp.length>0，没备案就禁用。
    // 现在所有预置节点默认启用，ICP 与启用无关。
    expect(DOMESTIC_RELAY.icp).toBe('')
    const cn = RELAY_PRESETS.filter(r => r.region === 'cn')
    expect(cn.length).toBeGreaterThanOrEqual(MIN_DOMESTIC_RELAYS)
    for (const r of cn) {
      expect(r.icp).toBe('')
      expect(r.enabled).toBe(true)
      expect(defaultRelays()).toContain(r)
    }
    expect(hasDomesticRelay()).toBe(true)
  })

  it('hasDomesticRelay 只看 region + enabled，不再查 ICP', () => {
    expect(hasDomesticRelay()).toBe(true) // ICP 全空也应为 true
    for (const r of defaultRelays()) {
      expect(r.region === 'cn' || r.region === 'global').toBe(true)
    }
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

describe('发版体检 · 分布式口径不查 ICP', () => {
  it('镜像侧体检通过（≥3 入口、≥2 境内、GitHub 不是唯一）', () => {
    expect(mirrorPoolGap()).toEqual([])
  })

  it('中继池体检通过：只查路由冗余，绝不报「备案号未填」伪缺口', () => {
    const gaps = relayPoolGap()
    expect(gaps).toEqual([])
    // 核心回归断言：任何"备案"字样的缺口都不该再出现
    expect(gaps.some(g => g.includes('备案'))).toBe(false)
  })
})
