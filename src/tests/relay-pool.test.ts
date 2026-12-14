import { describe, it, expect, beforeEach } from 'vitest'
import {
  RELAY_PRESETS, defaultRelays, nextRelay, hasDomesticRelay,
  relayPoolGap, MIN_RELAY_POOL, DOMESTIC_RELAY
} from '../core/config'
import { DEFAULT_RELAYS, listRelays, putRelay, clearAll } from '../core/db'

// 修复「中继站连接不上」：默认池从 3 条全球节点扩充为 10+ 条真实公开中继。
// 只验证 config 数据层的契约；连接层（并发建连 / 指数退避 / switchRelay）由 relay-resilience.test.ts 覆盖。
describe('默认中继池 · 真实公开中继扩充', () => {
  const pool = defaultRelays()

  it('总数 10~30 条，且全部 enabled（默认池即全量预置）', () => {
    expect(RELAY_PRESETS.length).toBeGreaterThanOrEqual(10)
    expect(RELAY_PRESETS.length).toBeLessThanOrEqual(30)
    expect(RELAY_PRESETS.length).toBeGreaterThanOrEqual(MIN_RELAY_POOL)
    expect(pool.length).toBe(RELAY_PRESETS.length)
    for (const r of pool) expect(r.enabled).toBe(true)
  })

  it('每条 url 均为 wss://，无重复、无空白', () => {
    for (const r of RELAY_PRESETS) {
      expect(r.url.startsWith('wss://')).toBe(true)
      expect(r.url).toMatch(/^wss:\/\/[A-Za-z0-9.-]+/)
      expect(r.url).not.toMatch(/\s/)
    }
    expect(new Set(RELAY_PRESETS.map(r => r.url)).size).toBe(RELAY_PRESETS.length)
  })

  it('字段合法：region / icp / verified / enabled / priority', () => {
    for (const r of RELAY_PRESETS) {
      expect(['cn', 'global']).toContain(r.region)
      expect(typeof r.icp).toBe('string')
      expect(typeof r.verified).toBe('boolean')
      expect(typeof r.enabled).toBe('boolean')
      expect(Number.isInteger(r.priority)).toBe(true)
      expect(r.priority).toBeGreaterThanOrEqual(0)
    }
  })

  it('含任务点名的全部真实公共中继（非全部占位）', () => {
    const urls = RELAY_PRESETS.map(r => r.url)
    const required = [
      'wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.nostr.band',
      'wss://nostr.wine', 'wss://relay.nostr.info', 'wss://offchain.pub',
      'wss://nostr.bitcoiner.social', 'wss://relay.snort.social'
    ]
    for (const url of required) expect(urls).toContain(url)
    // 14 条真实域名 + 1 条自建 .example 占位
    expect(RELAY_PRESETS.filter(r => !r.url.includes('.example')).length).toBeGreaterThanOrEqual(10)
    expect(RELAY_PRESETS.filter(r => r.url === DOMESTIC_RELAY.url).length).toBe(1)
  })

  it('2026-12-13 扩充：实测全通的近场节点入池，NIP-42 AUTH 死节点出池', () => {
    const urls = RELAY_PRESETS.map(r => r.url)
    // 新节点：WSS 握手 + REQ 回帧 + EVENT OK:true 三测全通过
    expect(urls).toContain('wss://relay.nostr.wirednet.jp')
    // 被替换的 diggoo：握手可通但 REQ/EVENT 均要求 AUTH，匿名加好友走不通 → 不得回流
    expect(urls).not.toContain('wss://relays.diggoo.com')
    const added = RELAY_PRESETS.find(r => r.url === 'wss://relay.nostr.wirednet.jp')!
    expect(added.region).toBe('cn')
    expect(added.icp).toBe('')
    expect(added.enabled).toBe(true)
    expect(added.verified).toBe(true)
  })

  it('verified=true 只标三测全通节点；被墙 / AUTH / 白名单节点一律不标', () => {
    const verifiedUrls = RELAY_PRESETS.filter(r => r.verified).map(r => r.url)
    for (const url of [
      'wss://relay.siamstr.com', 'wss://relay.nostr.wirednet.jp',
      'wss://relay.minibolt.info', 'wss://relay.highlighter.com',
      'wss://relay.nostr.net', 'wss://relay.nostr.info'
    ]) expect(verifiedUrls).toContain(url)
    // 2026-12-14 转话站扩池：verified 节点数随扩池增长（15 条），断言下限而非固定数
    expect(verifiedUrls.length).toBeGreaterThanOrEqual(6)
    expect(verifiedUrls).not.toContain('wss://relays.diggoo.com')
    // 2026-12-14 扩池复检：relay.primal.net 三测已通过，不再列入"未验证"名单
    expect(verifiedUrls.every(u => !u.includes('.example'))).toBe(true)
  })

  it('国内优先 + 全球兜底：两种 region 都有，cn 排在最前', () => {
    expect(hasDomesticRelay()).toBe(true)
    const cnCount = RELAY_PRESETS.filter(r => r.region === 'cn').length
    const globalCount = RELAY_PRESETS.filter(r => r.region === 'global').length
    expect(cnCount).toBeGreaterThanOrEqual(1)
    expect(globalCount).toBeGreaterThanOrEqual(10)
    expect(RELAY_PRESETS[0].region).toBe('cn')
  })

  it('priority 非递减，failover 顺序确定', () => {
    for (let i = 1; i < RELAY_PRESETS.length; i++) {
      expect(RELAY_PRESETS[i].priority).toBeGreaterThanOrEqual(RELAY_PRESETS[i - 1].priority)
    }
  })

  it('nextRelay 依次遍历所有节点后返回 null（连接失败自动切下一个）', () => {
    // 2026-12-14 按可达性重排池后：占位符不再在队首，断言必须与顺序无关（nextRelay 跳过 .example）
    const all = pool.map(r => r.url).filter(u => !u.includes('.example'))
    const tried: string[] = []
    const seen = new Set<string>()
    let current = all[0]
    for (let i = 0; i < all.length; i++) {
      const next = nextRelay(current, tried)
      if (!next) break
      expect(seen.has(next.url)).toBe(false)
      seen.add(next.url)
      tried.push(current)
      current = next.url
    }
    expect(seen.size).toBe(all.length - 1)
    expect(nextRelay(current, tried)).toBeNull()
  })

  it('发版体检无缺口', () => {
    expect(relayPoolGap()).toEqual([])
  })
})

// 真正修「连接不上」的关键：store.configureRelay() 用的是 db.listRelays()，
// 不是 config.defaultRelays()。必须验证运行时连接池确实拿到了扩充后的池。
describe('运行时连接池 · 真实连接 = UI 展示池同源', () => {
  beforeEach(async () => { await clearAll() })

  it('DEFAULT_RELAYS 从 config 派生：13 条真实 wss://，无 .example 占位', () => {
    const real = defaultRelays().filter(r => !r.url.includes('.example'))
    expect(DEFAULT_RELAYS).toEqual(real.map(r => ({ url: r.url, enabled: r.enabled })))
    expect(DEFAULT_RELAYS.length).toBeGreaterThanOrEqual(10)
    for (const r of DEFAULT_RELAYS) {
      expect(r.url.startsWith('wss://')).toBe(true)
      expect(r.url).not.toContain('.example')
    }
  })

  it('新用户（空库）listRelays() 返回扩充后的池', async () => {
    const list = await listRelays()
    expect(list.map(r => r.url).sort()).toEqual(DEFAULT_RELAYS.map(r => r.url).sort())
  })

  it('老用户旧默认库自动补入新线路（迁移触发）', async () => {
    for (const url of [
      'wss://relay.nostr.info', 'wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.nostr.band'
    ]) await putRelay({ url, enabled: true })

    const list = await listRelays()
    expect(list.length).toBe(DEFAULT_RELAYS.length)
    expect(list.some(r => r.url === 'wss://relay.snort.social')).toBe(true)
    expect(list.some(r => r.url === 'wss://relay.primal.net')).toBe(true)
  })

  it('用户自定义中继优先保留，不会被默认池覆盖', async () => {
    await putRelay({ url: 'wss://my.nas.example/relay', enabled: true })
    const list = await listRelays()
    expect(list.some(r => r.url === 'wss://my.nas.example/relay')).toBe(true)
  })
})
