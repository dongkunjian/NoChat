// 纯 ES5 椭圆曲线后端：tweetnacl（公有领域）。
// 上游：TweetNaCl 20140427 by Daniel J. Bernstein 等；JS 移植 Dmitry Chestnykh / Devi Mandiri。
//
// 为什么自带而不是 npm 依赖：
//  · iOS 12/13 Safari 没有 BigInt，@noble/curves v2 在模块顶层用 BigInt(...) 初始化常量，
//    主包一解析就 ReferenceError → 白屏。
//  · tweetnacl 是 2014 年的 ES5 代码（var/function/Float64Array），零 BigInt、零箭头函数、
//    零可选链，iOS 12 可直接跑；Ed25519/X25519 与 noble 逐字节一致（见 compat 单测）。
//  · 不引新依赖、不动 package.json/pnpm-lock，避免锁文件与构建链风险。
//
// 本文件只做一层包装：收敛成 crypto.ts 需要的函数，并在验签处补 S 规范性检查
// （tweetnacl 原版接受 S+L 变造签名，noble zip215:false 拒绝；事件 id 是内容哈希，
// 变造签名不改 id，但保持与旧实现同等严格更稳妥）。
import nacl from './vendor/nacl-fast.es5.js'

/** Ed25519 曲线阶 L（小端 32 字节，即签名 S 必须 < L）。 */
const L_LE = new Uint8Array([
  0xed, 0xd3, 0xf5, 0x5c, 0x1a, 0x63, 0x12, 0x58, 0xd6, 0x9c, 0xf7, 0xa2, 0xde, 0xf9, 0xde, 0x14,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10,
])

/** 32 字节小端比较：a < b 返回 -1，相等 0，大于 1。只用于公开签名值。 */
function cmpLE(a: Uint8Array, b: Uint8Array): number {
  for (let i = 31; i >= 0; i--) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1
  }
  return 0
}

export function ed25519PublicKey(seed: Uint8Array): Uint8Array {
  return nacl.sign.keyPair.fromSeed(seed).publicKey
}

export function ed25519Sign(message: Uint8Array, seed: Uint8Array): Uint8Array {
  return nacl.sign.detached(message, nacl.sign.keyPair.fromSeed(seed).secretKey)
}

/**
 * Ed25519 验签。与 noble `{ zip215: false }` 同口径：
 *  · tweetnacl 已拒绝非规范公钥编码、小阶公钥伪造；
 *  · 额外要求 S < L（拒绝 S+L 变造签名）。
 */
export function ed25519Verify(sig: Uint8Array, message: Uint8Array, publicKey: Uint8Array): boolean {
  if (sig.length !== 64 || publicKey.length !== 32) return false
  if (cmpLE(sig.subarray(32), L_LE) >= 0) return false
  try {
    return nacl.sign.detached.verify(message, sig, publicKey)
  } catch {
    return false
  }
}

export function x25519PublicKey(seed: Uint8Array): Uint8Array {
  return nacl.scalarMult.base(seed)
}

export function x25519SharedSecret(seed: Uint8Array, peerPublicKey: Uint8Array): Uint8Array {
  return nacl.scalarMult(seed, peerPublicKey)
}
