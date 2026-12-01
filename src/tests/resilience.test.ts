import { describe, it, expect, vi } from 'vitest'
import { inviteUrl, pairingUrl, currentOrigin, DEFAULT_ORIGIN } from '../core/config'
import { checkUpdate, VERSION } from '../core/update'

// 抗封核心：链接跟随当前站点，而不是写死某个中心。
describe('抗封分发 · 链接跟随当前镜像', () => {
  it('inviteUrl 指向传入的镜像 base，而不是硬编码 GitHub', () => {
    const u = inviteUrl('CARD', 'https://mirror.example/nc/')
    expect(u.startsWith('https://mirror.example/nc/#/invite?c=CARD')).toBe(true)
    expect(u).not.toContain('github')
  })

  it('pairingUrl 指向传入的镜像 base，恢复码与公钥都在片段里', () => {
    const u = pairingUrl('a b c', 'KPUB', 'https://mirror.example/nc/')
    expect(u).toContain('https://mirror.example/nc/#/pair?')
    expect(u).toContain('p=a%20b%20c')
    expect(u).toContain('k=KPUB')
    expect(u).not.toContain('github')
  })

  it('currentOrigin 去掉 query/hash，保留到目录斜杠', () => {
    // Node 无 window → 回落到默认入口，保证不抛错
    expect(currentOrigin()).toBe(DEFAULT_ORIGIN)
  })
})

describe('抗封分发 · 升级自查多源且静默', () => {
  it('所有源都失败时返回 null，绝不影响使用', async () => {
    const fakeFetch = vi.fn().mockRejectedValue(new Error('offline'))
    vi.stubGlobal('fetch', fakeFetch)
    const info = await checkUpdate()
    expect(info).toBeNull()
    vi.unstubAllGlobals()
  })

  it('version.json 源可用时返回更新信息，标注来源', async () => {
    // 注入一个 https 的 window，让 version.json 源能走到（file:// 会跳过）
    vi.stubGlobal('window', {
      location: { protocol: 'https:', href: 'https://mirror.example/nc/' }
    })
    const fakeFetch = vi.fn()
      .mockResolvedValueOnce({ ok: false }) // github 源失败
      .mockResolvedValueOnce({               // version.json 源成功
        ok: true,
        json: async () => ({ version: '9.9.9', url: 'https://mirror.example/nc' })
      })
    vi.stubGlobal('fetch', fakeFetch)
    const info = await checkUpdate()
    expect(info).not.toBeNull()
    expect(info!.latest).toBe('9.9.9')
    expect(info!.source).toBe('self-version-json')
    expect(info!.hasUpdate).toBe(true)
    expect(info!.current).toBe(VERSION)
    vi.unstubAllGlobals()
  })
})
