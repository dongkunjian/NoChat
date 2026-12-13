// tweetnacl（ES5 版）类型声明：只声明本项目用到的 API。
// 上游 nacl-fast.js 是 UMD 打包，这里按 ESM default 导出使用。
export interface NaclSignKeyPair {
  publicKey: Uint8Array
  secretKey: Uint8Array
}

export interface NaclSignDetached {
  (message: Uint8Array, secretKey: Uint8Array): Uint8Array
  verify(message: Uint8Array, sig: Uint8Array, publicKey: Uint8Array): boolean
}

export interface Nacl {
  sign: {
    (message: Uint8Array, secretKey: Uint8Array): Uint8Array
    detached: NaclSignDetached
    keyPair: {
      fromSeed(seed: Uint8Array): NaclSignKeyPair
      fromSecretKey(secretKey: Uint8Array): NaclSignKeyPair
    }
  }
  scalarMult: {
    (scalar: Uint8Array, point: Uint8Array): Uint8Array
    base(scalar: Uint8Array): Uint8Array
  }
}

declare const nacl: Nacl
export default nacl
