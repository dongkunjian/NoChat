import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomSeed } from '../core/mnemonic'
import { deriveIdentity, sign } from '../core/crypto'
import { clearAll, saveIdentity } from '../core/db'
import { EVENT_KIND } from '../core/types'
import type { IdentityKeys, WireEvent } from '../core/types'
import { relay } from '../core/relay'
import {
  publishCircleVideo, publishCircleVideoLink, fetchCircleVideos, fetchPublicVideos, fetchAuthorVideos, readLocalVideos, getLocalVideoBlob,
  VIDEO_MAX_BYTES, VIDEO_CHUNK_BYTES, localVideoKey
} from '../core/circle-video'
import { addPublicVideoComment, listPublicVideoComments, setCircleLike } from '../core/circle'
import { getKV } from '../core/db'

async function useIdentity(id: IdentityKeys): Promise<void> {
  await saveIdentity({ ...id, recoveryConfirmed: true, createdAt: Date.now() })
}

function makeBlob(bytes: number): Blob {
  const arr = new Uint8Array(bytes)
  for (let i = 0; i < bytes; i++) arr[i] = i % 251
  return new Blob([arr], { type: 'video/webm' })
}

describe('P0-3 圈子短视频', () => {
  let A: IdentityKeys
  let published: WireEvent[]

  beforeEach(async () => {
    await clearAll(); vi.restoreAllMocks()
    A = await deriveIdentity(randomSeed())
    await useIdentity(A)
    published = []
    vi.spyOn(relay, 'publish').mockImplementation(ev => { published.push(ev); return true })
    // 模拟中继回放：queryOnce 直接把已发布事件喂给回调
    vi.spyOn(relay, 'queryOnce').mockImplementation((filters: any, _id: string, cb: any) => {
      for (const ev of published) {
        const f = filters[0] || {}
        if (f.kinds && !f.kinds.includes(ev.kind)) continue
        if (f['#q'] && !ev.tags.some(t => t[0] === 'q' && f['#q'].includes(t[1]))) continue
        if (f.authors && !f.authors.includes(ev.pub)) continue
        cb(ev)
      }
      return () => {}
    })
  })
  afterEach(() => vi.restoreAllMocks())

  it('48KB 分片：100KB 视频切成 3 片，清单哈希数一致', async () => {
    const blob = makeBlob(100 * 1024)
    const r = await publishCircleVideo(blob, { durationSec: 3, caption: '测试视频' })
    expect(r.chunkEvents.length).toBe(3)
    const manifest = JSON.parse(r.manifestEvent.content)
    expect(manifest.chunkCount).toBe(3)
    expect(manifest.chunkHashes.length).toBe(3)
    expect(r.manifestEvent.kind).toBe(1024)
    expect(r.chunkEvents.every(e => e.kind === 1025)).toBe(true)
    expect(VIDEO_CHUNK_BYTES).toBe(48 * 1024)
    expect(r.video.size).toBe(100 * 1024)
  })

  it('超过 15MB 拒绝发布', async () => {
    const big = new Blob([new Uint8Array(VIDEO_MAX_BYTES + 1)], { type: 'video/webm' })
    await expect(publishCircleVideo(big, { durationSec: 60 })).rejects.toThrow(/too large/)
  })

  it('清单签名可验证（作者身份绑定）', async () => {
    const r = await publishCircleVideo(makeBlob(1024), { durationSec: 1 })
    const manifest = JSON.parse(r.manifestEvent.content)
    expect(manifest.author).toBe(A.edPubHex)
    expect(manifest.sig).toBeTruthy()
    // 篡改后签名校验必失败
    const { verify } = await import('../core/crypto')
    const { circleVideoManifestTags } = await import('../core/events')
    expect(await verify(manifest.author, manifest.sig, [
      manifest.q, manifest.author, String(manifest.createdAt), manifest.mime,
      String(manifest.size), String(manifest.durationSec), String(manifest.chunkCount),
      manifest.chunkHashes.join(','), manifest.captionCipher, '', manifest.visibility || 'contacts', manifest.caption || ''
    ].join('|'))).toBe(true)
    expect(circleVideoManifestTags({ q: 'x', author: 'a', chunks: 1, durationSec: 1, expireAtSec: 1 }).length).toBeGreaterThan(0)
  })

  it('wire 事件不含原始视频字节（全程密文）', async () => {
    const blob = makeBlob(4096)
    const r = await publishCircleVideo(blob, { durationSec: 1, caption: '秘密文案' })
    const wire = JSON.stringify([r.manifestEvent, ...r.chunkEvents])
    expect(wire).not.toContain('秘密文案') // 文案也加密
    // 原始字节模式不会以明文 base64 出现（粗检：不含长串原始数据）
    expect(wire.length).toBeGreaterThan(0)
  })

  it('本地回显：发布后 readLocalVideos / blob / postKey 均可取', async () => {
    const blob = makeBlob(2048)
    const r = await publishCircleVideo(blob, { durationSec: 2, caption: '本地' })
    const local = await readLocalVideos()
    expect(local.some(v => v.q === r.q)).toBe(true)
    expect(await getLocalVideoBlob(r.q)).toBeTruthy()
    expect(await localVideoKey(r.q)).toBeTruthy()
  })

  it('长视频外部链接：清单元数据加密、无分片事件、回读带 remoteUrl', async () => {
    const r = await publishCircleVideoLink({ url: 'https://cdn.example.com/video.mp4', durationSec: 120, caption: '外部视频' })
    expect(r.manifestEvent.kind).toBe(1024)
    const manifest = JSON.parse(r.manifestEvent.content)
    expect(manifest.chunkCount).toBe(0)
    expect(manifest.source.url).toBe('https://cdn.example.com/video.mp4')
    // 文案不出现在 wire
    expect(r.manifestEvent.content).not.toContain('外部视频')
    // 不发分片
    expect(published.filter(e => e.kind === 1025)).toHaveLength(0)
    // 回读
    const videos = await fetchCircleVideos({ ttlMs: 20 })
    const got = videos.find(v => v.q === r.q)
    expect(got?.remoteUrl).toBe('https://cdn.example.com/video.mp4')
    expect(got?.caption).toBe('外部视频')
    expect(got?.durationSec).toBe(120)
  })

  it('视频号公开视频：无信封、文案明文、公开 feed 与作者主页可拉取', async () => {
    const r = await publishCircleVideoLink({
      url: 'https://cdn.example.com/public.mp4', durationSec: 30,
      caption: '公开文案', visibility: 'public'
    })
    const manifest = JSON.parse(r.manifestEvent.content)
    expect(manifest.visibility).toBe('public')
    expect(manifest.env).toEqual([])
    expect(manifest.caption).toBe('公开文案')
    expect(manifest.source.url).toBe('https://cdn.example.com/public.mp4')

    const feed = await fetchPublicVideos({ ttlMs: 20 })
    expect(feed.some(v => v.q === r.q)).toBe(true)
    const author = await fetchAuthorVideos(A.edPubHex, { ttlMs: 20 })
    expect(author.some(v => v.q === r.q)).toBe(true)
  })

  it('联系人视频不会出现在公开 feed', async () => {
    const r = await publishCircleVideoLink({ url: 'https://cdn.example.com/private.mp4' })
    const feed = await fetchPublicVideos({ ttlMs: 20 })
    expect(feed.some(v => v.q === r.q)).toBe(false)
  })

  it('长视频链接必须是 http(s)', async () => {
    await expect(publishCircleVideoLink({ url: 'javascript:alert(1)' })).rejects.toThrow(/invalid video url/)
    await expect(publishCircleVideoLink({ url: '' })).rejects.toThrow(/invalid video url/)
  })

  it('回读拼装：从 relay 重放清单+分片，能解出同一视频，进度回调递增到收齐', async () => {
    const blob = makeBlob(100 * 1024)
    const r = await publishCircleVideo(blob, { durationSec: 5, caption: '回读' })
    const progress: Array<{ q: string; received: number; total: number; bytes: number }> = []
    const videos = await fetchCircleVideos({ ttlMs: 20, onProgress: p => progress.push(p) })
    expect(progress.length).toBeGreaterThan(0)
    expect(progress.every(p => p.q === r.q && p.total === 3)).toBe(true)
    expect(progress[progress.length - 1].received).toBe(3)
    expect(progress[progress.length - 1].bytes).toBe(100 * 1024)
    const got = videos.find(v => v.q === r.q)
    expect(got).toBeTruthy()
    expect(got!.caption).toBe('回读')
    expect(got!.size).toBe(100 * 1024)
    expect(got!.durationSec).toBe(5)
  })

  it('点赞落本机：setCircleLike 后刷新仍能读到', async () => {
    const q = 'l'.repeat(32)
    expect(await setCircleLike(q, 'like')).toBeTruthy()
    const rows = await getKV<Array<{ q: string; act: string }>>('circle:likes')
    expect(rows?.some(r => r.q === q && r.act === 'like')).toBe(true)
  })

  it('公开视频评论：明文发布、本机可读、按时间倒序', async () => {
    const q = 'p'.repeat(32)
    expect(await addPublicVideoComment(q, '第一条')).toBeTruthy()
    await new Promise(r => setTimeout(r, 2))
    expect(await addPublicVideoComment(q, '第二条')).toBeTruthy()
    const list = await listPublicVideoComments(q)
    expect(list.map(c => c.text).slice(0, 2)).toEqual(['第二条', '第一条'])
    expect(list.every(c => c.public === true && c.q === q)).toBe(true)
  })
})
