// HKDF-SHA256（RFC 5869）——只依赖 WebCrypto HMAC-SHA256。
//
// 为什么不用 @noble/hashes：
//  · @noble/hashes v2 与 curves 共用 sha2 实现，其模块顶层同样有 BigInt 常量；
//    只要被主包静态 import，iOS 12/13 就会白屏。
//  · WebCrypto 的 HMAC-SHA256 从 iOS 11 起就可用（比 X25519/Ed25519 早得多），
//    HKDF 本身只是若干次 HMAC，用原生实现既无 BigInt 也更快。
//
// 与旧实现的字节一致性：RFC 5869 是确定性的，同 salt/info/长度必得同输出；
// 单测 crypto-noble.test.ts 的 edSeed/xSeed 基线就是逐字节对照。
const enc = new TextEncoder()

async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const k = await crypto.subtle.importKey('raw', key as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data as BufferSource)) as Uint8Array<ArrayBuffer>
}

/**
 * HKDF-SHA256 extract+expand，返回 len 字节（len ≤ 255*32）。
 * 与 @noble/hashes hkdf(sha256, ikm, salt, info, len) 语义一致。
 */
export async function hkdfSha256(
  ikm: Uint8Array,
  salt: Uint8Array,
  info: Uint8Array,
  len: number,
): Promise<Uint8Array> {
  // RFC 5869 §2.2：salt 未提供（零长度）时用 HashLen 个 0 字节；
  // WebCrypto HMAC 不接受零长度 key，这里显式补零，与 noble 行为一致。
  const realSalt = salt.length === 0 ? new Uint8Array(32) : salt
  // extract：PRK = HMAC(salt, ikm)
  const prk = await hmacSha256(realSalt, ikm)
  // expand：T(i) = HMAC(PRK, T(i-1) || info || i)
  const out = new Uint8Array(len) as Uint8Array<ArrayBuffer>
  let prev: Uint8Array<ArrayBuffer> = new Uint8Array(0)
  let offset = 0
  let counter = 1
  while (offset < len) {
    const input = new Uint8Array(prev.length + info.length + 1)
    input.set(prev, 0)
    input.set(info, prev.length)
    input[input.length - 1] = counter
    prev = await hmacSha256(prk, input)
    const take = Math.min(prev.length, len - offset)
    out.set(prev.subarray(0, take), offset)
    offset += take
    counter += 1
  }
  return out
}

export { enc as hkdfTextEncoder }
