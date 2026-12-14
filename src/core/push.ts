// Web Push 客户端（层 1）：订阅/退订推送网关。
//
// 链路：浏览器 pushManager.subscribe → 注册到网关 → 网关监听中继 #p 事件 → RFC 8291 加密推送。
// 隐私：payload 只有类型和事件 id，不含任何明文。
import { getKV, setKV, getIdentity } from './db'
import { sign } from './crypto'
import { buildSignedEvent } from './events'
import { EVENT_KIND, TAGS } from './types'

export interface PushGatewayInfo {
  vapid_public_key: string
  version: string
}

export interface PushSubscriptionInfo {
  endpoint: string
  keys: { p256dh: string; auth: string }
  relays: string[]
}

const GATEWAY_KEY = 'push-gateway'
const SUBSCRIPTION_KEY = 'push-subscription'

/** 网关默认地址：与 NoChat 公共部署同源（可由用户在设置里改）。 */
export const DEFAULT_GATEWAY = 'https://push.nochat.app'

export async function getPushGateway(): Promise<string> {
  return (await getKV<string>(GATEWAY_KEY)) || DEFAULT_GATEWAY
}
export async function setPushGateway(url: string): Promise<void> {
  await setKV(GATEWAY_KEY, String(url || '').trim().replace(/\/$/, ''))
}

export async function isPushEnabled(): Promise<boolean> {
  return !!(await getKV<PushSubscriptionInfo>(SUBSCRIPTION_KEY))
}

/** 查询网关的 VAPID 公钥。 */
export async function fetchGatewayInfo(url?: string): Promise<PushGatewayInfo | null> {
  const gw = url || await getPushGateway()
  try {
    const res = await fetch(`${gw}/info`)
    if (!res.ok) return null
    const data = await res.json()
    if (!data?.vapid_public_key) return null
    return { vapid_public_key: String(data.vapid_public_key), version: String(data.version || '1') }
  } catch { return null }
}

/** base64url → Uint8Array（applicationServerKey 格式转换）。 */
function b64urlToUint8(base64: string): ArrayBuffer {
  const padding = '='.repeat((4 - base64.length % 4) % 4)
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(b64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out.buffer as ArrayBuffer
}

/** 通知权限是否已授权。 */
export function notificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof Notification === 'undefined') return 'unsupported'
  return Notification.permission
}

/** 检查是否具备订阅条件（SW + pushManager + 权限）。 */
export function pushAvailable(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator
    && typeof PushManager !== 'undefined'
    && typeof Notification !== 'undefined'
}

/**
 * 订阅推送：
 * 1. 向浏览器请求通知权限
 * 2. pushManager.subscribe（绑定网关 VAPID key）
 * 3. 把 subscription 注册到网关（带 NIP-98 风格签名鉴权）
 */
export async function subscribePush(): Promise<{ ok: boolean; reason?: string }> {
  if (!pushAvailable()) return { ok: false, reason: 'unsupported' }

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return { ok: false, reason: 'permission-denied' }

  const gw = await getPushGateway()
  const info = await fetchGatewayInfo(gw)
  if (!info) return { ok: false, reason: 'gateway-unreachable' }

  const reg = await navigator.serviceWorker.ready
  const existing = await reg.pushManager.getSubscription()
  // 同一 origin 只能有一个 subscription；先退旧的再建新的（换网关时必须）。
  if (existing) await existing.unsubscribe()

  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: b64urlToUint8(info.vapid_public_key)
  })
  const raw = sub.toJSON()
  if (!raw.endpoint || !raw.keys?.p256dh || !raw.keys?.auth) {
    return { ok: false, reason: 'subscription-invalid' }
  }

  // NIP-98 风格鉴权：用户私钥对「网关注册 URL」签名，证明是本人。
  const id = await getIdentity()
  if (!id) return { ok: false, reason: 'no-identity' }
  const url = `${gw}/subscription/${id.edPubHex}`
  const authEv = await buildSignedEvent(id.edSeedHex, id.edPubHex, 27235,
    [[TAGS.event, url], ['method', 'PUT']], '')
  const authHeader = 'Nostr ' + btoa(JSON.stringify(authEv))

  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'Authorization': authHeader },
    body: JSON.stringify({
      endpoint: raw.endpoint,
      keys: { p256dh: raw.keys.p256dh, auth: raw.keys.auth },
      relays: []
    })
  })
  if (!res.ok) return { ok: false, reason: `gateway-${res.status}` }

  await setKV(SUBSCRIPTION_KEY, {
    endpoint: raw.endpoint,
    keys: { p256dh: raw.keys.p256dh, auth: raw.keys.auth },
    relays: []
  } satisfies PushSubscriptionInfo)
  return { ok: true }
}

/** 退订推送：删网关注册 + 退浏览器订阅。 */
export async function unsubscribePush(): Promise<boolean> {
  const saved = await getKV<PushSubscriptionInfo>(SUBSCRIPTION_KEY)
  const id = await getIdentity()
  const gw = await getPushGateway()

  if (id && saved) {
    try {
      const url = `${gw}/subscription/${id.edPubHex}`
      const authEv = await buildSignedEvent(id.edSeedHex, id.edPubHex, 27235,
        [[TAGS.event, url], ['method', 'DELETE']], '')
      const authHeader = 'Nostr ' + btoa(JSON.stringify(authEv))
      await fetch(url, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', 'Authorization': authHeader },
        body: JSON.stringify({ endpoint: saved.endpoint })
      })
    } catch { /* 网关不可达也要继续本地退订 */ }
  }

  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    if (sub) await sub.unsubscribe()
  } catch { /* noop */ }

  await setKV(SUBSCRIPTION_KEY, undefined as any)
  return true
}

/** 发一条测试推送（设置页「测试」按钮）：走 DM 通道，由网关自然触发。 */
export async function testPush(): Promise<boolean> {
  // 简单做法：向自己发一条 DM（p=自己），网关监听到后自然会推。
  // 这样测试的是全链路（中继→网关→厂商推送→设备）。
  const id = await getIdentity()
  if (!id) return false
  const gw = await getPushGateway()
  try {
    // 直接调网关的测试端点（如果有）；否则返回 false 让 UI 提示手动测试。
    const res = await fetch(`${gw}/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pubkey: id.edPubHex })
    })
    return res.ok
  } catch { return false }
}
