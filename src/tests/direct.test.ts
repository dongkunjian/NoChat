import { describe, it, expect } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity, encryptFor, decryptFrom } from '../core/crypto'

// 直连信令（SDP）加密给「自己」：同一身份的另一台设备解的开，别人解不开。
// 这样中继只看到密文，连接信息不会泄露给外部。
describe('直连信令保密', () => {
  it('同一身份的另一台设备能解出连接信息', async () => {
    const seed = randomSeed()
    const phone = await deriveIdentity(seed)
    const pc = await deriveIdentity(seed)
    const sdp = JSON.stringify({ t: 'offer', sdp: 'v=0...host 192.168.1.5...' })
    const cipher = await encryptFor(phone.xPubHex, sdp)
    expect(cipher).not.toContain('192.168')
    expect(await decryptFrom(pc.xSeedHex, cipher)).toBe(sdp)
  })

  it('无关身份解不开连接信息', async () => {
    const me = await deriveIdentity(randomSeed())
    const stranger = await deriveIdentity(randomSeed())
    const cipher = await encryptFor(me.xPubHex, 'offer-sdp')
    await expect(decryptFrom(stranger.xSeedHex, cipher)).rejects.toThrow()
  })

  it('大文件分块可无损重组（直连 DataChannel 语义）', () => {
    const size = 100 * 1024 // 100KB 足够验证分块边界，测试要快
    const buf = new Uint8Array(size)
    for (let i = 0; i < size; i++) buf[i] = i % 251
    const CHUNK = 16 * 1024
    const chunks: Uint8Array[] = []
    for (let off = 0; off < buf.byteLength; off += CHUNK) chunks.push(buf.slice(off, Math.min(off + CHUNK, buf.byteLength)))
    const out = new Uint8Array(size)
    let p = 0
    for (const c of chunks) { out.set(c, p); p += c.byteLength }
    expect(p).toBe(size)
    expect(out).toEqual(buf)
  })
})
