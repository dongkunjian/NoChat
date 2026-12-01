// 设备控制权。
// 关键约束：所有配对设备共享同一个「身份」，所以不能用 ev.pub 区分是谁发的设备事件；
// 必须用事件里的 deviceId 标签。控制权靠一把独立的控制密钥（只在主设备/手机本地）。
// - 主设备（手机）：持控制私钥，能广播「撤销某设备」和「扫码授权登录」。
// - 副设备（PC/平板）：配对时记下控制公钥，只验签、不签名；没私钥就伪造不了撤销。
// - 被踢的副设备：本地标记 revoked，开机只显示登录码；手机扫码发授权，验签通过后解锁。
// 应用内信任约定，无中心服务器强制；普通用户场景下有效。
import {
  getIdentity, getControlKey, saveControlKey, getDeviceId, saveDeviceId,
  listDevices, saveDevices, getProfile, getTrustedControlPub, saveTrustedControlPub,
  isRevoked, setRevoked, getLoginNonce, saveLoginNonce, deleteControlKey
} from './db'
import { sign, verify, pubFromEdSeed, toHex } from './crypto'
import { buildSignedEvent } from './events'
import { EVENT_KIND } from './types'
import type { WireEvent, DeviceInfo } from './types'
import { relay } from './relay'

function deviceType(): DeviceInfo['type'] {
  const ua = navigator.userAgent
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'tablet'
  if (/Android|iPhone|iPod|Mobile/i.test(ua)) return 'phone'
  return 'desktop'
}

async function waitRelay() {
  for (let i = 0; i < 15 && !relay.hasConnection(); i++) await new Promise(r => setTimeout(r, 200))
}

// 本机启动：分配设备标识；若本机还没有控制密钥则生成一把（本机成为主设备种子）。
export async function initMyDevice(): Promise<{ id: string; isMain: boolean }> {
  let id = await getDeviceId()
  if (!id) { id = toHex(crypto.getRandomValues(new Uint8Array(16))); await saveDeviceId(id) }
  let ctrl = await getControlKey()
  if (!ctrl) {
    const seed = toHex(crypto.getRandomValues(new Uint8Array(32)))
    const pub = await pubFromEdSeed(seed)
    ctrl = { seedHex: seed, pubHex: pub }
    await saveControlKey(ctrl)
  }
  return { id, isMain: true }
}

export async function iAmMain(): Promise<boolean> { return !!(await getControlKey()) }

// 配对信息（写进「在新设备上打开」的二维码）：恢复码 + 控制公钥（只给公钥）。
export async function pairingInfo(phrase: string): Promise<{ phrase: string; controlPub: string }> {
  const ctrl = await getControlKey()
  return { phrase, controlPub: ctrl?.pubHex || '' }
}

export async function myControlPub(): Promise<string> {
  const ctrl = await getControlKey()
  return ctrl?.pubHex || ''
}

// 副设备扫码配对后调用：丢掉本机自动生成的管理密钥，只留主设备公钥——从此本机无权踢人。
export async function becomeSecondary(mainControlPub: string) {
  await deleteControlKey()
  if (mainControlPub) await saveTrustedControlPub(mainControlPub)
}

// 副设备扫码后记下主设备的控制公钥；没有私钥，永远签不了撤销。
export async function trustControlPub(pubHex: string) {
  if (pubHex) await saveTrustedControlPub(pubHex)
}

// 手机扫码配对成功后接管控制权：生成新控制私钥，广播控制权转移（用身份私钥签，副设备认新公钥）。
export async function takeControl(): Promise<void> {
  const id = await getIdentity()
  if (!id) return
  const seed = toHex(crypto.getRandomValues(new Uint8Array(32)))
  const pub = await pubFromEdSeed(seed)
  await saveControlKey({ seedHex: seed, pubHex: pub })
  await waitRelay()
  const body = JSON.stringify({ controlPub: pub, ts: Date.now() })
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.DEVICE_ROTATE,
    [['p', id.edPubHex], ['v', '1']], body)
  relay.publish(ev)
}

// 上线广播：主设备看到有哪些设备配过对。用身份私钥签（能进订阅），body 带控制公钥。
export async function announceDevice(): Promise<void> {
  const id = await getIdentity()
  if (!id) return
  await initMyDevice()
  await waitRelay()
  const deviceId = (await getDeviceId())!
  const profile = await getProfile(id.edPubHex)
  const body = JSON.stringify({
    deviceId, type: deviceType(), name: profile?.displayName || '设备',
    controlPub: (await getControlKey())?.pubHex || ''
  })
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.DEVICE_ANNOUNCE,
    [['p', id.edPubHex], ['d', deviceId], ['v', '1']], body)
  relay.publish(ev)
}

export async function pairedDevices(): Promise<DeviceInfo[]> { return listDevices() }

// 主设备「踢」设备：控制私钥签名撤销声明，副设备用公钥验签，伪造不出。
export async function revokeDevice(targetDeviceId: string): Promise<boolean> {
  const id = await getIdentity()
  const ctrl = await getControlKey()
  if (!id || !ctrl) return false // 没有控制私钥就不是主设备，无权踢
  await waitRelay()
  const ts = Date.now()
  const claim = JSON.stringify([id.edPubHex, targetDeviceId, ts])
  const controlSig = await sign(ctrl.seedHex, claim)
  const body = JSON.stringify({ targetDeviceId, ts, controlSig, controlPub: ctrl.pubHex })
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.DEVICE_REVOKE,
    [['p', id.edPubHex], ['d', targetDeviceId], ['v', '1']], body)
  const ok = relay.publish(ev)
  if (ok) await saveDevices((await listDevices()).filter(d => d.id !== targetDeviceId))
  return ok
}

// 被踢设备显示「登录码」：一个一次性二维码 URL，手机扫了给授权。
export async function myLoginCode(): Promise<string> {
  const id = await getDeviceId()
  const nonce = toHex(crypto.getRandomValues(new Uint8Array(12)))
  await saveLoginNonce(nonce)
  const origin = import.meta.env.BASE_URL || '/'
  return `${location.origin}${origin}#/grant?d=${id}&n=${nonce}`
}

// 主设备扫登录码后授权：控制私钥签名 [身份, 目标设备, 一次性码, 时间]。
export async function grantLogin(targetDeviceId: string, nonce: string): Promise<boolean> {
  const id = await getIdentity()
  const ctrl = await getControlKey()
  if (!id || !ctrl) return false
  await waitRelay()
  const ts = Date.now()
  const claim = JSON.stringify([id.edPubHex, targetDeviceId, nonce, ts])
  const controlSig = await sign(ctrl.seedHex, claim)
  const body = JSON.stringify({ targetDeviceId, nonce, ts, controlSig, controlPub: ctrl.pubHex })
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.DEVICE_GRANT,
    [['p', id.edPubHex], ['d', targetDeviceId], ['v', '1']], body)
  return relay.publish(ev)
}

// 收到设备事件：广播→记录设备；撤销→验签后自锁；授权→验签+一次性码后解锁；转移→更新信任公钥。
// 注意：所有设备共享身份公钥，不能用 ev.pub === myPub 过滤——靠 deviceId 标签区分自己发的。
export async function handleDeviceEvent(ev: WireEvent): Promise<'device' | 'revoked' | 'granted' | 'control' | null> {
  const id = await getIdentity()
  if (!id) return null
  const myId = await getDeviceId()
  const dTag = ev.tags.find(t => t[0] === 'd')?.[1]

  if (ev.kind === EVENT_KIND.DEVICE_ROTATE) {
    try {
      const body = JSON.parse(ev.content)
      if (!body.controlPub || !(await verify(id.edPubHex, ev.sig, ev.content))) return null
      await saveTrustedControlPub(body.controlPub)
      return 'control'
    } catch { return null }
  }

  if (ev.kind === EVENT_KIND.DEVICE_ANNOUNCE) {
    try {
      const body = JSON.parse(ev.content)
      if (!body.deviceId || body.deviceId === myId) return null
      const list = (await listDevices()).filter(d => d.id !== body.deviceId)
      list.push({ id: body.deviceId, type: body.type || 'desktop', name: body.name || '设备', ts: Date.now() })
      await saveDevices(list)
      return 'device'
    } catch { return null }
  }

  if (ev.kind === EVENT_KIND.DEVICE_REVOKE) {
    if (!dTag || dTag !== myId) return null
    try {
      const body = JSON.parse(ev.content)
      if (body.targetDeviceId !== myId) return null
      const pub = body.controlPub || await getTrustedControlPub()
      if (!pub) return null
      const claim = JSON.stringify([ev.pub, myId, body.ts])
      if (!(await verify(pub, body.controlSig, claim))) return null // 控制签名验不过→伪造的，忽略
      await setRevoked(true)
      return 'revoked'
    } catch { return null }
  }

  if (ev.kind === EVENT_KIND.DEVICE_GRANT) {
    if (!dTag || dTag !== myId) return null
    try {
      const body = JSON.parse(ev.content)
      if (body.targetDeviceId !== myId || body.nonce !== await getLoginNonce()) return null
      const pub = body.controlPub || await getTrustedControlPub()
      if (!pub) return null
      const claim = JSON.stringify([ev.pub, myId, body.nonce, body.ts])
      if (!(await verify(pub, body.controlSig, claim))) return null
      await setRevoked(false)
      return 'granted'
    } catch { return null }
  }
  return null
}

export async function amIRevoked(): Promise<boolean> { return isRevoked() }
