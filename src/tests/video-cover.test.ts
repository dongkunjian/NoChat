import { afterEach, describe, expect, it, vi } from 'vitest'
import { captureVideoCover, videoCoverCacheKey } from '../core/video-cover'

type Handler = () => void

function makeDom(opts: { emitMetadata: boolean; drawThrows?: boolean }) {
  const listeners = new Map<string, Handler[]>()
  const video: any = {
    muted: false,
    playsInline: false,
    preload: '',
    crossOrigin: '',
    videoWidth: 640,
    videoHeight: 360,
    duration: 8,
    currentTime: 0,
    style: {},
    _src: '',
    setAttribute() {},
    removeAttribute() { this._src = '' },
    addEventListener(type: string, fn: Handler) {
      const list = listeners.get(type) || []
      list.push(fn)
      listeners.set(type, list)
    },
    emit(type: string) { for (const fn of listeners.get(type) || []) fn() },
    pause() {},
    remove() {},
    load() {
      if (!opts.emitMetadata || !this._src) return
      setTimeout(() => this.emit('loadedmetadata'), 0)
    },
    set src(value: string) { this._src = value },
    get src() { return this._src }
  }
  // currentTime 写入后派发 seeked，模拟浏览器 seek 完成。
  let currentTime = 0
  Object.defineProperty(video, 'currentTime', {
    get: () => currentTime,
    set: (value: number) => {
      currentTime = value
      setTimeout(() => video.emit('seeked'), 0)
    }
  })

  const canvas: any = {
    width: 0,
    height: 0,
    getContext: () => ({
      drawImage() { if (opts.drawThrows) throw new DOMException('tainted', 'SecurityError') }
    }),
    toDataURL: () => 'data:image/jpeg;base64,ZmFrZQ=='
  }

  const documentMock = {
    createElement(tag: string) {
      return tag === 'video' ? video : canvas
    },
    body: {
      appendChild() {},
      removeChild() {}
    }
  }

  return { video, canvas, documentMock }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('CIRCLE-13 视频首帧封面', () => {
  it('缓存 key 稳定、带固定前缀、不同 src 不撞 key', () => {
    const a = videoCoverCacheKey('https://cdn.example.com/a.mp4')
    const b = videoCoverCacheKey('https://cdn.example.com/a.mp4')
    const c = videoCoverCacheKey('https://cdn.example.com/b.mp4')
    expect(a).toBe(b)
    expect(a).not.toBe(c)
    expect(a).toMatch(/^video:covers:[0-9a-f]{8}$/)
    expect(videoCoverCacheKey('  ')).toBe(videoCoverCacheKey(''))
  })

  it('metadata + seek 后截出 jpeg dataURL', async () => {
    const dom = makeDom({ emitMetadata: true })
    vi.stubGlobal('document', dom.documentMock)

    const cover = await captureVideoCover('https://cover-test.example.com/ok.mp4', { timeoutMs: 1000 })
    expect(cover).toBe('data:image/jpeg;base64,ZmFrZQ==')
    expect(dom.video.currentTime).toBe(0.1)
    expect(dom.canvas.width).toBe(480)
    expect(dom.canvas.height).toBe(270)
  })

  it('超时返回空串，不抛错', async () => {
    const dom = makeDom({ emitMetadata: false })
    vi.stubGlobal('document', dom.documentMock)

    const started = Date.now()
    const cover = await captureVideoCover('https://cover-test.example.com/timeout.mp4', { timeoutMs: 40 })
    expect(cover).toBe('')
    expect(Date.now() - started).toBeLessThan(1000)
  })

  it('canvas 被跨域污染时返回空串（卡片保留深色块）', async () => {
    const dom = makeDom({ emitMetadata: true, drawThrows: true })
    vi.stubGlobal('document', dom.documentMock)

    const cover = await captureVideoCover('https://cover-test.example.com/cors.mp4', { timeoutMs: 1000 })
    expect(cover).toBe('')
  })

  it('空 src 直接返回空串，不创建 video', async () => {
    const create = vi.fn()
    vi.stubGlobal('document', { createElement: create })
    expect(await captureVideoCover('')).toBe('')
    expect(create).not.toHaveBeenCalled()
  })
})
