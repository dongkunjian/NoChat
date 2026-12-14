import { describe, expect, it, beforeEach } from 'vitest'
import { clearAll } from '../core/db'
import {
  getTurnConfig, saveTurnConfig, clearTurnConfig, getIceServers,
  DEFAULT_STUN, type TurnConfig
} from '../core/call-turn'

describe('P0-2 通话真实化 · TURN 配置', () => {
  beforeEach(async () => { await clearAll() })

  it('默认无 TURN 时，iceServers 只有 STUN 池', async () => {
    expect(await getTurnConfig()).toBeNull()
    const servers = await getIceServers()
    expect(servers).toEqual(DEFAULT_STUN)
    expect(servers.length).toBe(3)
  })

  it('保存 TURN 后，iceServers 包含 STUN 池 + TURN', async () => {
    await saveTurnConfig({
      urls: ['turn:turn.example.com:3478', 'turns:turn.example.com:5349?transport=tcp'],
      username: 'testuser',
      credential: 'testpass'
    })
    const servers = await getIceServers()
    expect(servers.length).toBe(4) // 3 STUN + 1 TURN (urls 合并为一条)
    const turn = servers.find(s => s.urls.toString().includes('turn:'))
    expect(turn?.username).toBe('testuser')
    expect(turn?.credential).toBe('testpass')
  })

  it('清除 TURN 后恢复纯 STUN', async () => {
    await saveTurnConfig({ urls: ['turn:a:3478'], username: 'u', credential: 'p' })
    expect(await getTurnConfig()).toBeTruthy()
    await clearTurnConfig()
    expect(await getTurnConfig()).toBeNull()
    expect(await getIceServers()).toEqual(DEFAULT_STUN)
  })

  it('空 URL 列表视为清除', async () => {
    await saveTurnConfig({ urls: [], username: '', credential: '' })
    expect(await getTurnConfig()).toBeNull()
  })

  it('STUN 池包含 Google + Cloudflare + Twilio，不含 Mozilla（已停用）', () => {
    const urls = DEFAULT_STUN.map(s => String(s.urls))
    expect(urls.some(u => u.includes('stun.l.google.com'))).toBe(true)
    expect(urls.some(u => u.includes('stun.cloudflare.com'))).toBe(true)
    expect(urls.some(u => u.includes('stun.twilio.com'))).toBe(true)
    expect(urls.some(u => u.includes('mozilla'))).toBe(false)
  })
})
