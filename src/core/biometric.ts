// 刷脸/指纹解锁（本机门禁，不是身份来源）。
// 重要口径：脸/指纹只负责「打开这台设备上的 NoChat」，不参与身份生成。
// 身份仍然来自当初的身份码或跨设备配对——所以换设备/丢设备时，靠的是另一台设备扫码授权，
// 而不是靠脸算出一个号（脸是公开的，拿脸算号等于把钥匙挂门口，绝不能做）。
// 这里用平台验证器（Face ID / Windows Hello 人脸 / 指纹），userVerification:'required' 要求活体，
// 照片、视频、面具都过不了。
import { toB64, fromB64 } from './crypto'

const CRED_KEY = 'biometric-credential'

function b64urlToBuf(s: string): ArrayBuffer {
  const u = fromB64(s.replace(/-/g, '+').replace(/_/g, '/'))
  return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer
}
function bufToB64url(buf: ArrayBuffer): string { return toB64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }

// 浏览器/设备是否支持本机生物验证（平台验证器）。
export async function biometricAvailable(): Promise<boolean> {
  try {
    if (!window.PublicKeyCredential || !navigator.credentials) return false
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch { return false }
}

function rpId(): string { return location.hostname }

// 开启刷脸：在本机注册一个平台凭证，只把凭证 ID 存在本地（不含任何身份信息）。
export async function enableBiometric(): Promise<boolean> {
  if (!(await biometricAvailable())) throw new Error('这台设备不支持刷脸，用身份码或另一台设备配对')
  const challenge = crypto.getRandomValues(new Uint8Array(32))
  const userId = crypto.getRandomValues(new Uint8Array(16))
  const pub: PublicKeyCredentialCreationOptions = {
    challenge,
    rp: { name: 'NoChat', id: rpId() },
    user: { id: userId.buffer, name: 'nochat-local', displayName: 'NoChat 本机' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
    timeout: 60000,
    attestation: 'none'
  }
  const cred = await navigator.credentials.create({ publicKey: pub })
  if (!cred) return false
  localStorage.setItem(CRED_KEY, bufToB64url((cred as PublicKeyCredential).rawId))
  return true
}

export function biometricEnabled(): boolean { return !!localStorage.getItem(CRED_KEY) }

export function disableBiometric() { localStorage.removeItem(CRED_KEY) }

// 刷脸解锁：平台验证器做活体人脸/指纹核验，通过才返回 true。
// 注意：这是本机门禁，不解密身份——身份本来就在本机，门禁只决定要不要把界面亮出来。
export async function unlockWithBiometric(): Promise<boolean> {
  const raw = localStorage.getItem(CRED_KEY)
  if (!raw) return false
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32))
    const pub: PublicKeyCredentialRequestOptions = {
      challenge,
      rpId: rpId(),
      // 关键：只允许本机平台验证器（Windows Hello / Face ID / 指纹）。
      // 不限制 transports 时，浏览器会启用跨设备验证（hybrid），弹出「用手机摄像头刷脸」——
      // 但其它设备并没有这个本机凭证，于是永远卡死。必须显式钉死 internal。
      allowCredentials: [{ id: b64urlToBuf(raw), type: 'public-key', transports: ['internal'] }],
      userVerification: 'required',
      timeout: 60000
    }
    const assertion = await navigator.credentials.get({ publicKey: pub })
    return !!assertion
  } catch { return false }
}
