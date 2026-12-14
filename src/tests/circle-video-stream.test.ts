import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  canMseStream, pickMseMime, streamCircleVideo,
  type CircleVideoChunkInfo, type CircleVideoStreamDeps, type CircleVideoStreamProgress
} from '../core/circle-video-stream'
import type { CircleVideoManifest } from '../core/circle-video'
import { EVENT_KIND, type WireEvent } from '../core/types'

const Q = 'q'.repeat(32)
const AUTHOR = 'author-pub'

interface FakeChunk {
  cipher: string
  plain: string
}

function b64(s: string): string {
  return btoa(Array.from(new TextEncoder().encode(s), b => String.fromCharCode(b)).join(''))
}

function manifestFor(chunks: FakeChunk[], overrides: Partial<CircleVideoManifest> = {}): CircleVideoManifest {
  return {
    v: 1,
    q: Q,
    author: AUTHOR,
    createdAt: 1,
    mime: 'video/webm',
    size: chunks.reduce((n, c) => n + c.plain.length, 0),
    durationSec: 5,
    chunkCount: chunks.length,
    chunkHashes: chunks.map(c => c.cipher),
    captionCipher: 'caption-cipher',
    env: [],
    sig: 'sig',
    ...overrides
  }
}

function manifestEvent(m: CircleVideoManifest): WireEvent {
  return {
    id: 'manifest-id', pub: m.author, created_at: 1,
    kind: EVENT_KIND.CIRCLE_VIDEO_MANIFEST,
    tags: [['q', m.q], ['o', m.author]],
    content: JSON.stringify(m), sig: 'event-sig'
  }
}

function chunkEvent(index: number, total: number, chunk: FakeChunk): WireEvent {
  return {
    id: `chunk-${index}`, pub: AUTHOR, created_at: 1,
    kind: EVENT_KIND.CIRCLE_VIDEO_CHUNK,
    tags: [['q', Q], ['o', AUTHOR], ['s', `${index}/${total}`], ['h', chunk.cipher]],
    content: chunk.cipher, sig: 'event-sig'
  }
}

interface DepsOptions {
  m: CircleVideoManifest | null
  attempts: WireEvent[][]
  decrypt?: (key: string, cipher: string) => Promise<string>
  verify?: () => Promise<boolean>
  onChunkQuery?: (attempt: number) => void
}

function makeDeps(opts: DepsOptions): Partial<CircleVideoStreamDeps> {
  const plain = new Map<string, unknown>(opts.m ? opts.m.chunkHashes.map((h, i) => [h, i]) : [])
  let chunkAttempt = 0
  return {
    queryOnce: (filters, _subId, onEvent) => {
      const f = filters[0] as { kinds?: number[] }
      if (f.kinds?.includes(EVENT_KIND.CIRCLE_VIDEO_MANIFEST)) {
        if (opts.m) onEvent(manifestEvent(opts.m))
        return () => {}
      }
      if (f.kinds?.includes(EVENT_KIND.CIRCLE_VIDEO_CHUNK)) {
        const events = opts.attempts[Math.min(chunkAttempt, opts.attempts.length - 1)] || []
        chunkAttempt++
        opts.onChunkQuery?.(chunkAttempt)
        for (const ev of events) onEvent(ev)
        return () => {}
      }
      return () => {}
    },
    getIdentity: async () => null,
    decryptFrom: async () => { throw new Error('not used') },
    decryptSym: opts.decrypt || (async (_key, cipher) => {
      if (cipher === 'caption-cipher') return '视频文案'
      if (!plain.has(cipher)) throw new Error('no plaintext for ' + cipher)
      return b64(`plain-${plain.get(cipher)}`)
    }),
    verify: opts.verify || (async () => true),
    sha256Hex: async data => typeof data === 'string' ? data : ''
  }
}

function chunkList(count: number): FakeChunk[] {
  return Array.from({ length: count }, (_, i) => ({
    cipher: `cipher-${i}`,
    plain: `plain-${i}`
  }))
}

function evList(chunks: FakeChunk[], include?: number[]): WireEvent[] {
  const keep = include ? new Set(include) : null
  return chunks
    .map((c, i) => ({ c, i }))
    .filter(x => !keep || keep.has(x.i))
    .map(x => chunkEvent(x.i, chunks.length, x.c))
}

describe('CIRCLE-28 canMseStream / codec 检测', () => {
  const g = globalThis as unknown as Record<string, unknown>
  let oldMediaSource: unknown
  let oldManaged: unknown

  beforeEach(() => {
    oldMediaSource = g.MediaSource
    oldManaged = g.ManagedMediaSource
    delete g.MediaSource
    delete g.ManagedMediaSource
  })
  afterEach(() => {
    if (oldMediaSource === undefined) delete g.MediaSource
    else g.MediaSource = oldMediaSource
    if (oldManaged === undefined) delete g.ManagedMediaSource
    else g.ManagedMediaSource = oldManaged
  })

  it('无 MediaSource / ManagedMediaSource 时固定降级', () => {
    expect(canMseStream('video/webm')).toBe(false)
    expect(pickMseMime('video/webm')).toBeNull()
  })

  it('有 MSE 但 codec 不支持时降级，支持时给出具体 MIME', () => {
    class FakeMediaSource {
      static isTypeSupported(mime: string): boolean {
        return mime.includes('webm') && mime.includes('vp9')
      }
    }
    g.MediaSource = FakeMediaSource
    expect(canMseStream('video/mp4')).toBe(false)
    expect(canMseStream('video/webm')).toBe(true)
    expect(pickMseMime('video/webm')).toContain('vp9')
  })

  it('只有 ManagedMediaSource（Safari）也能识别', () => {
    class FakeManagedMediaSource {
      static isTypeSupported(mime: string): boolean { return mime.startsWith('video/webm') }
    }
    g.ManagedMediaSource = FakeManagedMediaSource
    expect(canMseStream('video/webm')).toBe(true)
  })
})

describe('CIRCLE-28 streamCircleVideo 取片/解密/重试/取消', () => {
  it('乱序到达也严格按 0..n-1 输出，进度字节累计', async () => {
    const chunks = chunkList(3)
    const m = manifestFor(chunks)
    const got: number[] = []
    const progress: CircleVideoStreamProgress[] = []
    const out = await streamCircleVideo(Q, {
      postKey: 'k',
      manifestTtlMs: 5,
      chunkTtlMs: 5,
      retry: { attempts: 1, delayMs: 1 },
      deps: makeDeps({ m, attempts: [evList(chunks, [2, 0, 1])] }),
      onChunk: async (bytes, info: CircleVideoChunkInfo) => {
        await new Promise(r => setTimeout(r, 1))
        got.push(info.index)
        expect(new TextDecoder().decode(bytes)).toMatch(/^plain-/)
      },
      onProgress: p => progress.push(p)
    })

    expect(out.ok).toBe(true)
    expect(out.received).toBe(3)
    expect(out.bytes).toBe(21)
    expect(out.attempts).toBe(1)
    expect(out.caption).toBe('视频文案')
    expect(got).toEqual([0, 1, 2])
    expect(progress.map(p => p.bytes)).toEqual([0, 7, 14, 21])
  })

  it('首轮缺片会重查，已产出片不重复、进度不重置', async () => {
    const chunks = chunkList(3)
    const m = manifestFor(chunks)
    const got: number[] = []
    const progress: CircleVideoStreamProgress[] = []
    let queries = 0
    const out = await streamCircleVideo(Q, {
      postKey: 'k',
      manifestTtlMs: 5,
      chunkTtlMs: 5,
      retry: { attempts: 3, delayMs: 1 },
      deps: makeDeps({
        m,
        attempts: [evList(chunks, [0, 2]), evList(chunks)],
        onChunkQuery: n => { queries = n }
      }),
      onChunk: (_bytes, info) => { got.push(info.index) },
      onProgress: p => progress.push(p)
    })

    expect(queries).toBe(2)
    expect(out.ok).toBe(true)
    expect(out.attempts).toBe(2)
    expect(got).toEqual([0, 1, 2])
    expect(progress.map(p => p.bytes)).toEqual([0, 7, 14, 21])
    expect(progress.filter(p => p.received === 0)).toHaveLength(1)
  })

  it('AbortSignal 取消：停止后续片、返回 canceled 且不触发回退', async () => {
    const chunks = chunkList(3)
    const m = manifestFor(chunks)
    const ctrl = new AbortController()
    const got: number[] = []
    let fallback = false
    const out = await streamCircleVideo(Q, {
      postKey: 'k',
      signal: ctrl.signal,
      manifestTtlMs: 5,
      chunkTtlMs: 5,
      retry: { attempts: 3, delayMs: 1 },
      deps: makeDeps({ m, attempts: [evList(chunks)] }),
      onChunk: (_bytes, info) => { got.push(info.index) },
      onProgress: p => { if (p.received === 1) ctrl.abort() },
      onFallback: () => { fallback = true }
    })

    expect(out.canceled).toBe(true)
    expect(out.fallback).toBe(false)
    expect(out.reason).toBe('aborted')
    expect(got).toEqual([0])
    expect(fallback).toBe(false)
  })

  it('解密失败不输出坏片，重试后仍失败则发出 fallback', async () => {
    const chunks = chunkList(1)
    const m = manifestFor(chunks)
    const out = await streamCircleVideo(Q, {
      postKey: 'k',
      manifestTtlMs: 5,
      chunkTtlMs: 5,
      retry: { attempts: 2, delayMs: 1 },
      deps: makeDeps({
        m,
        attempts: [evList(chunks)],
        decrypt: async (_key, cipher) => {
          if (cipher === 'caption-cipher') return '字幕'
          throw new Error('bad key')
        }
      })
    })

    expect(out.ok).toBe(false)
    expect(out.fallback).toBe(true)
    expect(out.reason).toBe('decrypt-failed')
    expect(out.received).toBe(0)
    expect(out.attempts).toBe(2)
  })

  it('外部链接/公开视频清单不是分片，明确回退', async () => {
    const m = manifestFor([], {
      chunkCount: 0, chunkHashes: [], size: 0,
      source: { type: 'url', url: 'https://example.com/v.mp4' }
    })
    const out = await streamCircleVideo(Q, {
      manifestTtlMs: 5,
      deps: makeDeps({ m, attempts: [] })
    })
    expect(out.ok).toBe(false)
    expect(out.fallback).toBe(true)
    expect(out.reason).toBe('not-chunked')
  })

  it('清单找不到或验签失败时回退', async () => {
    const chunks = chunkList(1)
    const m = manifestFor(chunks)
    const out = await streamCircleVideo(Q, {
      manifestTtlMs: 5,
      deps: makeDeps({ m, attempts: [], verify: async () => false })
    })
    expect(out.fallback).toBe(true)
    expect(out.reason).toBe('manifest-missing')
  })
})


