<script setup lang="ts">
// CIRCLE-28：MSE 播放器内核。只负责「边收边播」的 video + SourceBuffer 生命周期，
// 外层 VideoPlayerFull 继续复用原有暂停/点赞/进度 UI。失败时 emit fallback，由外层切全量 Blob。
import { onBeforeUnmount, onMounted, ref } from 'vue'
import {
  canMseStream, createMseMediaSource, pickMseMime, streamCircleVideo,
  type CircleVideoStreamProgress
} from '../core/circle-video-stream'

const props = withDefaults(defineProps<{
  q: string
  /** 可选的容器提示；真实 codec 以 1024 清单里的 mime 为准。 */
  mime?: string
  autoplay?: boolean
}>(), { mime: '', autoplay: true })

const emit = defineEmits<{
  (e: 'ready', video: HTMLVideoElement): void
  (e: 'fallback', reason: string): void
  (e: 'stream-progress', progress: CircleVideoStreamProgress): void
  (e: 'loadedmetadata'): void
  (e: 'timeupdate'): void
  (e: 'play'): void
  (e: 'pause'): void
  (e: 'ended'): void
}>()

const videoEl = ref<HTMLVideoElement | null>(null)
let mediaSource: MediaSource | null = null
let sourceBuffer: SourceBuffer | null = null
let objectUrl = ''
let controller: AbortController | null = null
let watchdog = 0
let disposed = false
let failed = false

onMounted(() => { void start() })
onBeforeUnmount(() => {
  disposed = true
  controller?.abort()
  cleanup()
})

function cleanup(): void {
  if (watchdog) { clearTimeout(watchdog); watchdog = 0 }
  const video = videoEl.value
  if (video) {
    try { video.pause() } catch { /* 已卸载 */ }
    try { video.removeAttribute('src'); video.load() } catch { /* 老 Safari */ }
  }
  if (objectUrl) {
    try { URL.revokeObjectURL(objectUrl) } catch { /* 已失效 */ }
    objectUrl = ''
  }
  mediaSource = null
  sourceBuffer = null
}

function armWatchdog(): void {
  if (watchdog) return
  // 有些非分片 MP4/WebM 能被 SourceBuffer 接收但永远不出帧；超时按失败回退，避免黑屏卡死。
  watchdog = window.setTimeout(() => {
    if (!disposed && !failed && (videoEl.value?.readyState || 0) < 2) fail('mse-no-playable-data')
  }, 10000)
}

function fail(reason: string): void {
  if (disposed || failed) return
  failed = true
  try { controller?.abort() } catch { /* 已取消 */ }
  emit('fallback', reason)
}

function waitForSourceOpen(media: MediaSource): Promise<void> {
  if (media.readyState === 'open') return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    if (disposed) { reject(new Error('disposed')); return }
    let timer = 0
    const done = (err?: Error) => {
      clearTimeout(timer)
      media.removeEventListener('sourceopen', onOpen)
      media.removeEventListener('sourceended', onEnd)
      media.removeEventListener('sourceclose', onClose)
      if (err) reject(err)
      else resolve()
    }
    const onOpen = () => done()
    const onEnd = () => done(new Error('MediaSource ended before open'))
    const onClose = () => done(new Error('MediaSource closed before open'))
    media.addEventListener('sourceopen', onOpen)
    media.addEventListener('sourceended', onEnd)
    media.addEventListener('sourceclose', onClose)
    timer = window.setTimeout(() => done(new Error('MediaSource open timeout')), 10000)
  })
}

function waitForUpdateEnd(buffer: SourceBuffer): Promise<void> {
  if (!buffer.updating) return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    let timer = 0
    const done = (err?: Error) => {
      clearTimeout(timer)
      buffer.removeEventListener('updateend', onEnd)
      buffer.removeEventListener('error', onError)
      buffer.removeEventListener('abort', onAbort)
      if (err) reject(err)
      else resolve()
    }
    const onEnd = () => done()
    const onError = () => done(new Error('SourceBuffer append failed'))
    const onAbort = () => done(new Error('SourceBuffer append aborted'))
    buffer.addEventListener('updateend', onEnd)
    buffer.addEventListener('error', onError)
    buffer.addEventListener('abort', onAbort)
    // 某些机型的 updateend 会因解码器卡死而永不触发；超时交回上层回退全量播放。
    timer = window.setTimeout(() => done(new Error('SourceBuffer append timeout')), 8000)
  })
}

async function appendChunk(chunk: Uint8Array): Promise<void> {
  if (disposed) throw new Error('disposed')
  const buffer = sourceBuffer
  if (!buffer) throw new Error('SourceBuffer not ready')
  if (mediaSource?.readyState !== 'open') throw new Error('MediaSource not open')
  await waitForUpdateEnd(buffer)
  if (disposed) throw new Error('disposed')
  buffer.appendBuffer(chunk as unknown as BufferSource)
  await waitForUpdateEnd(buffer)
}

async function endStream(): Promise<void> {
  if (disposed || !mediaSource) return
  if (sourceBuffer) await waitForUpdateEnd(sourceBuffer)
  if (!disposed && mediaSource.readyState === 'open') {
    try { mediaSource.endOfStream() } catch { /* 已自然结束 */ }
  }
}

async function start(): Promise<void> {
  if (!props.q) { emit('fallback', 'missing-q'); return }
  // 先做一次能力探测：无 MediaSource（iOS PWA）或连通用候选都不支持时不创建任何对象。
  if (!canMseStream(undefined)) { emit('fallback', 'unsupported'); return }

  const media = createMseMediaSource()
  if (!media) { emit('fallback', 'unsupported'); return }
  mediaSource = media
  const video = videoEl.value
  if (!video) { emit('fallback', 'no-video-element'); return }

  try {
    objectUrl = URL.createObjectURL(media)
    video.src = objectUrl
  } catch {
    emit('fallback', 'mse-init-failed')
    return
  }

  try {
    await waitForSourceOpen(media)
  } catch (err) {
    emit('fallback', err instanceof Error ? err.message : 'mse-open-failed')
    return
  }
  if (disposed) return

  controller = new AbortController()
  let setupReason = ''

  try {
    const result = await streamCircleVideo(props.q, {
      signal: controller.signal,
      onManifest: async (manifest) => {
        const chosen = pickMseMime(manifest.mime || props.mime)
        if (!chosen) {
          setupReason = 'unsupported-codec'
          controller?.abort()
          return
        }
        try {
          sourceBuffer = media.addSourceBuffer(chosen)
          sourceBuffer.addEventListener('error', () => fail('sourcebuffer-error'))
        } catch {
          setupReason = 'sourcebuffer-init-failed'
          controller?.abort()
        }
      },
      onChunk: chunk => {
        armWatchdog()
        return appendChunk(chunk)
      },
      onProgress: progress => emit('stream-progress', progress),
      onFallback: reason => { if (!setupReason) setupReason = reason }
    })

    if (disposed) return
    if (setupReason) { fail(setupReason); return }
    if (result.ok) {
      await endStream()
      if (props.autoplay && videoEl.value?.paused) {
        videoEl.value.play().catch(() => { /* 外层会显示暂停按钮，用户可点 */ })
      }
      return
    }
    if (result.canceled) return
    fail(result.reason || 'stream-failed')
  } catch (err) {
    if (!disposed) fail(err instanceof Error ? err.message : 'stream-failed')
  }
}

function onVideoError(): void {
  if (!disposed && !failed) fail('media-element-error')
}

function onLoadedMetadata(): void {
  if (watchdog) { clearTimeout(watchdog); watchdog = 0 }
  emit('ready', videoEl.value as HTMLVideoElement)
  emit('loadedmetadata')
}
</script>

<template>
  <video
    ref="videoEl"
    class="mse-video"
    playsinline
    preload="auto"
    :autoplay="autoplay"
    @loadedmetadata="onLoadedMetadata"
    @timeupdate="emit('timeupdate')"
    @play="emit('play')"
    @pause="emit('pause')"
    @ended="emit('ended')"
    @error="onVideoError"
  ></video>
</template>

<style scoped>
.mse-video {
  width: 100%;
  height: 100%;
  min-height: 0;
  display: block;
  object-fit: contain;
  background: #000;
}
</style>
