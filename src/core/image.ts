// 图片发送前本地压缩：大图缩到最大边 1280、JPEG 质量 0.72，避免超过中继事件大小限制。
// 压缩在本地完成，不上传任何服务。
//
// MEET-35（遇见图片）：在 compressImage 之上补「按预算自适应压缩」——
// 一条事件塞整张图时，先按阶梯（边 × 质量）逐级压，命中预算即停，压不动就把 overBudget 交回调用方；
// 分片上传需要新协议/新事件号，方案见 agent-brain `NoChat-接力日志-dsh.md`，本文件不做协议改动。
export async function compressImage(file: File | Blob, maxEdge = 960, quality = 0.68): Promise<{ dataUrl: string; mime: string }> {
  const src = await blobToDataUrl(file)
  const img = await loadImage(src).catch(() => null)
  if (!img) return { dataUrl: src, mime: file.type || 'image/*' } // 失败则原样
  return { dataUrl: drawToJpeg(img, maxEdge, quality), mime: 'image/jpeg' }
}

/** 压缩阶梯：边从大到小，最小边额外降质量；总步数 ≤7，避免手机上白压十几次。 */
export interface CompressStep { edge: number; quality: number }

export function compressLadder(maxEdge = 1280, minEdge = 480, quality = 0.72): CompressStep[] {
  const hi = Math.max(64, Math.round(maxEdge))
  const lo = Math.max(64, Math.min(hi, Math.round(minEdge)))
  const q = clampQuality(quality)
  const edges: number[] = []
  for (const e of [hi, 1024, 800, 640, lo]) {
    const v = Math.max(lo, Math.min(hi, Math.round(e)))
    if (!edges.includes(v)) edges.push(v)
  }
  edges.sort((a, b) => b - a)
  const steps: CompressStep[] = edges.map(edge => ({ edge, quality: q }))
  for (const lower of [0.6, 0.5]) {
    if (lower < q) steps.push({ edge: lo, quality: lower })
  }
  return steps
}

/** dataURL 里 base64 段的解码字节数（不真解码；非 base64 的 dataURL 按原文长度算）。 */
export function dataUrlBytes(dataUrl: string): number {
  if (typeof dataUrl !== 'string') return 0
  const comma = dataUrl.indexOf(',')
  if (comma < 0) return 0
  const meta = dataUrl.slice(0, comma)
  const body = dataUrl.slice(comma + 1)
  if (!/;base64/i.test(meta)) return body.length
  const len = body.length
  if (!len) return 0
  let pad = 0
  if (body.endsWith('==')) pad = 2
  else if (body.endsWith('=')) pad = 1
  return Math.max(0, Math.floor(len * 3 / 4) - pad)
}

export interface CompressBudgetResult {
  dataUrl: string
  mime: string
  bytes: number
  width: number
  height: number
  attempts: number
  /** true = 压到阶梯最后一档仍超预算，调用方应拒绝发送并提示用户。 */
  overBudget: boolean
}

export interface CompressBudgetOptions {
  maxEdge?: number
  minEdge?: number
  quality?: number
  /** dataURL 字符预算（base64 长度）；0/未传 = 不设预算，只压一档。 */
  budgetBytes?: number
  onProgress?: (percent: number, info: { attempt: number; edge: number; quality: number; bytes: number }) => void
}

/** 按预算自适应压缩：命中预算即停；压不动返回最后一档并标 overBudget。 */
export async function compressImageToBudget(file: File | Blob, opts: CompressBudgetOptions = {}): Promise<CompressBudgetResult> {
  const maxEdge = Math.max(64, Math.round(opts.maxEdge ?? 1280))
  const minEdge = Math.max(64, Math.round(opts.minEdge ?? 480))
  const quality = clampQuality(opts.quality ?? 0.72)
  const budget = opts.budgetBytes && opts.budgetBytes > 0 ? Math.floor(opts.budgetBytes) : 0
  const src = await blobToDataUrl(file)
  const img = await loadImage(src).catch(() => null)
  if (!img) {
    // 无 DOM / 解码失败：原样交回，至少让消息有机会发出去，超预算由调用方判断。
    const bytes = dataUrlBytes(src)
    opts.onProgress?.(100, { attempt: 1, edge: maxEdge, quality, bytes })
    return {
      dataUrl: src, mime: file.type || 'image/*', bytes,
      width: 0, height: 0, attempts: 1, overBudget: budget > 0 && bytes > budget
    }
  }
  const ladder = compressLadder(maxEdge, minEdge, quality)
  let last: CompressBudgetResult | null = null
  for (let i = 0; i < ladder.length; i++) {
    const step = ladder[i]
    const dataUrl = drawToJpeg(img, step.edge, step.quality)
    const bytes = dataUrlBytes(dataUrl)
    const { width, height } = scaledSize(img, step.edge)
    last = { dataUrl, mime: 'image/jpeg', bytes, width, height, attempts: i + 1, overBudget: false }
    opts.onProgress?.(Math.round(((i + 1) / ladder.length) * 100), { attempt: i + 1, edge: step.edge, quality: step.quality, bytes })
    if (!budget || bytes <= budget) return last
  }
  return { ...last!, overBudget: !!budget && last!.bytes > budget }
}

function clampQuality(q: number): number {
  if (!Number.isFinite(q)) return 0.72
  return Math.min(0.95, Math.max(0.2, q))
}

function scaledSize(img: HTMLImageElement, maxEdge: number): { width: number; height: number } {
  const w = img.naturalWidth || img.width || 1
  const h = img.naturalHeight || img.height || 1
  const scale = Math.min(1, maxEdge / Math.max(w, h))
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) }
}

function drawToJpeg(img: HTMLImageElement, maxEdge: number, quality: number): string {
  const { width, height } = scaledSize(img, maxEdge)
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img, 0, 0, width, height)
  // 透明 PNG 转 JPEG 会变黑底，统一用 JPEG（照片类为主）
  return canvas.toDataURL('image/jpeg', quality)
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('图片解码失败'))
    img.src = src
  })
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error('读取失败'))
    r.readAsDataURL(blob)
  })
}
