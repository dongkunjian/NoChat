// 层 2：安卓原生壳通话桥。
//
// 原理：WebView 收到 WebRTC offer → 通知原生 → 原生用 ConnectionService 弹系统级来电界面
// → 用户点接听/拒接 → 原生发事件回 WebView → JS 完成 WebRTC 接听 / 发 bye。
// 原生不碰媒体、不碰加密；一切通话逻辑仍在 Web 端。
import { Capacitor, registerPlugin } from '@capacitor/core'
import type { PluginListenerHandle } from '@capacitor/core'

interface CallKeepPluginInterface {
  reportIncomingCall(options: { sid: string; fromName: string; video: boolean }): Promise<{ ok: boolean }>
  stopRinging(): Promise<void>
  isNative(): Promise<{ value: boolean }>
  addListener(eventName: 'call-answered', listenerFunc: (data: { sid: string }) => void): Promise<PluginListenerHandle>
  addListener(eventName: 'call-rejected', listenerFunc: (data: { sid: string }) => void): Promise<PluginListenerHandle>
}

const CallKeep = registerPlugin<CallKeepPluginInterface>('CallKeepPlugin')

/** 是否运行在安卓原生壳里（PWA 里返回 false，桥接自动降级为普通来电浮层）。 */
export function callkeepAvailable(): boolean {
  try {
    return Capacitor.isNativePlatform()
  } catch { return false }
}

/** WebView 收到 offer 时调用：原生弹系统级来电界面 + 响铃。 */
export async function callkeepReportIncoming(opts: { sid: string; fromName: string; video: boolean }): Promise<void> {
  if (!callkeepAvailable()) return
  try { await CallKeep.reportIncomingCall(opts) } catch { /* 原生侧失败不影响 Web 浮层兜底 */ }
}

/** 接听/拒接/超时后停铃声（Web 侧主动调用）。 */
export async function callkeepStopRinging(): Promise<void> {
  if (!callkeepAvailable()) return
  try { await CallKeep.stopRinging() } catch { /* noop */ }
}

export function onCallAnswered(cb: (sid: string) => void): Promise<PluginListenerHandle | null> {
  if (!callkeepAvailable()) return Promise.resolve(null)
  return CallKeep.addListener('call-answered', data => cb(data.sid)).catch(() => null)
}

export function onCallRejected(cb: (sid: string) => void): Promise<PluginListenerHandle | null> {
  if (!callkeepAvailable()) return Promise.resolve(null)
  return CallKeep.addListener('call-rejected', data => cb(data.sid)).catch(() => null)
}
