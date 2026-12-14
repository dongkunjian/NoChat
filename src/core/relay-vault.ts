// P1 转话站加密库（公共接口）。
//
// 所有中继地址 AES-GCM 加密存 IndexedDB（实现见 core/db.ts 的 relay-vault）。
// 对外 UI 只暴露条数；地址仅内部解密后交给 relay.configure 使用。
// 诚实的边界：加密防"翻本地存储/抓静态包"，防不了 F12 看运行时 WebSocket URL——
// 浏览器建立连接必须知道地址，这一点不要虚假宣传。
import {
  listRelays, putRelay, delRelay, migrateRelaysToVault, relayVaultCount, clearRelayVault
} from './db'
import type { RelayConfig } from './types'

export { migrateRelaysToVault, clearRelayVault }

/** 已配置（启用）的转话站条数——设置页唯一可见信息。 */
export async function getRelayCount(): Promise<number> {
  return relayVaultCount()
}

/** 内部使用：解密后的中继列表（绝不在 UI 渲染 URL）。 */
export async function loadRelayVault(): Promise<RelayConfig[]> {
  return listRelays()
}

/** 进阶设置：手动添加一个中继（同样只存密文，添加后列表不显示地址）。 */
export async function addRelay(url: string): Promise<boolean> {
  const u = String(url || '').trim()
  if (!/^wss?:\/\/[^\s]+$/i.test(u)) return false
  await putRelay({ url: u, enabled: true })
  return true
}

export async function removeRelay(url: string): Promise<void> {
  await delRelay(url)
}
