// RS(5,8) 纠删码（05 规格 §5.1/§5.2）：GF(256) 上的系统码。
//
// 数值钉死：k=5 / n=8；分片 ≤32 KiB；单帖明文 ≤160 KiB（= k×32 KiB）。
// 任意 k 片可还原；k-1 片必然失败。编码后 8 片约 256 KiB（含冗余）。
//
// 说明：本模块只做字节层 RS 编解码，不加密、不落库、不删除任何数据。
// 标签里的 epoch 必须写 `["ep", n]`，不得写成 `["e", ...]`（e 保留给 NIP-01 事件引用）。
import { ERASURE_K, ERASURE_N, SHARD_MAX_BYTES, POST_PLAINTEXT_MAX_BYTES } from './distributed-constants'

export { ERASURE_K, ERASURE_N, SHARD_MAX_BYTES, POST_PLAINTEXT_MAX_BYTES }

// GF(256)：本原多项式 0x11d，生成元 2。
const EXP = new Uint8Array(512)
const LOG = new Uint8Array(256)
;(function initGf() {
  let x = 1
  for (let i = 0; i < 255; i++) {
    EXP[i] = x
    LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]
})()

function gmul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0
  return EXP[LOG[a] + LOG[b]]
}
function gpow(a: number, n: number): number {
  if (n === 0) return 1
  return EXP[(LOG[a] * n) % 255]
}
type Matrix = number[][]

function matMul(a: Matrix, b: Matrix): Matrix {
  const rows = a.length, inner = b.length, cols = b[0].length
  const out: Matrix = Array.from({ length: rows }, () => new Array<number>(cols).fill(0))
  for (let i = 0; i < rows; i++)
    for (let t = 0; t < inner; t++) {
      if (a[i][t] === 0) continue
      for (let j = 0; j < cols; j++) out[i][j] ^= gmul(a[i][t], b[t][j])
    }
  return out
}

/** GF(256) 高斯-约当求逆；输入必须可逆（Vandermonde 的前 k 列在 k≤8 时恒可逆）。 */
function matInv(m: Matrix): Matrix {
  const n = m.length
  const a = m.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))])
  for (let col = 0; col < n; col++) {
    let pivot = col
    while (pivot < n && a[pivot][col] === 0) pivot++
    if (pivot === n) throw new Error('RS(5,8): 矩阵不可逆，分片不足或损坏')
    ;[a[col], a[pivot]] = [a[pivot], a[col]]
    const inv = EXP[255 - LOG[a[col][col]]]
    for (let j = 0; j < 2 * n; j++) a[col][j] = gmul(a[col][j], inv)
    for (let r = 0; r < n; r++) {
      if (r === col || a[r][col] === 0) continue
      const f = a[r][col]
      for (let j = 0; j < 2 * n; j++) a[r][j] ^= gmul(f, a[col][j])
    }
  }
  return a.map(row => row.slice(n))
}

/** 系统码生成矩阵 G(k×n)：列 i 取 GF(256) 中互不相同的非零 x_i = α^(i-1)，
 *  行 j 取 x_i^j（j=0..k-1）。前 k 列经行变换化为单位阵，故前 k 片就是原始数据块。
 *  注意：GF(256) 中只有 255 个非零元，x_i 不能从 0 开始（否则 Vandermonde 退化）。 */
function generator(k: number, n: number): Matrix {
  const v: Matrix = Array.from({ length: k }, (_, row) =>
    Array.from({ length: n }, (_, col) => gpow(EXP[col], row)))
  return matMul(matInv(v.map(row => row.slice(0, k))), v)
}

function checkParams(k: number, n: number): void {
  if (!Number.isInteger(k) || !Number.isInteger(n) || k < 1 || n < k || n > 255)
    throw new Error(`RS 参数非法：k=${k}, n=${n}`)
}

/**
 * 把一段明文切成 k 个数据块并算出 n-k 个校验块（默认 RS(5,8)）。
 * 每片等长 = ceil(len/k)，因此单片 ≤ SHARD_MAX_BYTES 当且仅当 len ≤ POST_PLAINTEXT_MAX_BYTES。
 * 超过上限直接抛错——上层必须把内容拆成多条帖子，禁止把超限内容硬塞进 8 片。
 */
export function encodeShards(data: Uint8Array, k = ERASURE_K, n = ERASURE_N): Uint8Array[] {
  checkParams(k, n)
  if (data.byteLength > POST_PLAINTEXT_MAX_BYTES)
    throw new Error(`单帖明文 ${data.byteLength}B 超过 ${POST_PLAINTEXT_MAX_BYTES}B（160 KiB），请拆成多条帖子`)
  const size = Math.ceil(data.byteLength / k)
  if (size > SHARD_MAX_BYTES) throw new Error(`分片 ${size}B 超过 ${SHARD_MAX_BYTES}B（32 KiB）`)
  const blocks: Uint8Array[] = Array.from({ length: n }, () => new Uint8Array(size))
  for (let i = 0; i < k; i++) blocks[i].set(data.subarray(i * size, Math.min((i + 1) * size, data.byteLength)))
  const g = generator(k, n) // G ∈ GF(256)^(k×n)，G[src][col] = 原始块 src 对分片 col 的系数
  for (let col = k; col < n; col++) {
    const dst = blocks[col]
    for (let src = 0; src < k; src++) {
      const coef = g[src][col]
      if (coef === 0) continue
      const s = blocks[src]
      for (let b = 0; b < size; b++) dst[b] ^= gmul(coef, s[b])
    }
  }
  return blocks
}

/**
 * 从任意 k 片还原完整数据块（含末尾补齐的 0；调用方按原长度裁剪）。
 * 少于 k 片 / 索引越界 / 长度不一致 → 直接抛错，**绝不返回半成品**。
 * originalLength 可选：传入则按原长度裁剪，便于内容指纹校验。
 */
export function decodeShards(
  shards: Array<Uint8Array | undefined>,
  k = ERASURE_K,
  n = ERASURE_N,
  originalLength?: number
): Uint8Array {
  checkParams(k, n)
  const present = shards
    .map((s, i) => ({ s, i }))
    .filter((x): x is { s: Uint8Array; i: number } => !!x.s && x.i < n)
  if (present.length < k) throw new Error(`RS(5,8): 只有 ${present.length} 片，至少需要 ${k} 片`)
  const size = present[0].s.byteLength
  if (size > SHARD_MAX_BYTES) throw new Error(`分片 ${size}B 超过 ${SHARD_MAX_BYTES}B（32 KiB）`)
  if (present.some(x => x.s.byteLength !== size)) throw new Error('RS(5,8): 分片长度不一致')
  const g = generator(k, n)
  const picked = present.slice(0, k)
  // M[r][c] = 原始块 c 对分片 picked[r] 的系数 = G[c][picked[r].i]
  const m: Matrix = picked.map(x => Array.from({ length: k }, (_, c) => g[c][x.i]))
  const inv = matInv(m)
  const dataBlocks: Uint8Array[] = Array.from({ length: k }, () => new Uint8Array(size))
  for (let i = 0; i < k; i++) {
    const dst = dataBlocks[i]
    for (let j = 0; j < k; j++) {
      const coef = inv[i][j]
      if (coef === 0) continue
      const s = picked[j].s
      for (let b = 0; b < size; b++) dst[b] ^= gmul(coef, s[b])
    }
  }
  const full = new Uint8Array(size * k)
  for (let i = 0; i < k; i++) full.set(dataBlocks[i], i * size)
  if (originalLength === undefined) return full
  if (!Number.isInteger(originalLength) || originalLength < 0 || originalLength > full.byteLength)
    throw new Error('RS(5,8): 原长度非法')
  return full.subarray(0, originalLength)
}

/** §5.2 分片头部：4B 版本 + 4B 序号 + 4B 原长度（共 12B）。放在事件 content 里，不计入分片字节上限。 */
export function shardHeader(postId: string, idx: number, k: number, n: number, contentHash: string): Uint8Array {
  if (idx < 0 || idx >= n) throw new Error(`分片序号 ${idx} 不在 0..${n - 1}`)
  const h = new Uint8Array(12)
  const dv = new DataView(h.buffer)
  dv.setUint32(0, 1, false)          // 版本
  dv.setUint32(4, idx, false)        // 序号
  dv.setUint32(8, k, false)          // 还原阈值（与 n 一起供校验）
  // postId / contentHash 由调用方写进事件标签（o/ep/h/s/k），避免头部膨胀分片。
  void postId; void contentHash
  return h
}
