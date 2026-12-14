// 应用内升级（2026-12-14 老板手机实测后新增）
//
// 现场问题：手机上点「新版本 0.6.x」后跳到了外部浏览器，那个浏览器是另一份存储、没有身份，
// 于是直接落到「创建身份」，看着像升级失败或身份丢了。
// 铁律：**升级不许开外部浏览器**——一律在本 App 内完成：
//   1) 让 Service Worker 立刻去服务器拉新的 sw.js（我们会 skipWaiting + clientsClaim）；
//   2) 清掉一次性的缓存守卫标记（升级后允许守卫再跑一次）；
//   3) 同源重载，新包接管，页面还在 App 里，身份、消息全在。
// 如果环境不支持 SW（file:// 离线种子），退化成带时间戳的同源重载，也不会跳出 App。

const GUARD_FLAG = 'nochat:cache-guard-reloaded'

export async function upgradeInPlace(waitMs = 1200): Promise<void> {
  try { sessionStorage.removeItem(GUARD_FLAG) } catch { /* 隐私模式 */ }
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration()
      await reg?.update()
    }
  } catch { /* 拉不到就local重载，至少不会跑旧包跑到天荒地老 */ }
  await new Promise<void>(resolve => setTimeout(resolve, waitMs))
  try {
    const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '/')
    location.replace(`${base}?u=${Date.now()}`)
  } catch {
    try { location.reload() } catch { /* ignore */ }
  }
}
