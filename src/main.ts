// 应用入口：先跑启动守卫（纯 ES5，零依赖），再动态加载主应用。
//
// 为什么要动态 import：
//  · 老浏览器（如 iOS 12/13 若缺 BigInt）一旦静态 import 到含 BigInt 的模块，
//    模块解析阶段就 ReferenceError → 白屏，守卫根本没机会执行。
//  · 所以 main.ts 顶层只 import 守卫（纯 ES5），主应用全部放进 bootstrap.ts，
//    用 import('./bootstrap') 延迟加载；守卫拦下时这行根本不执行。
import { runBootGuard } from './core/boot-guard'

const guard = runBootGuard()
if (guard.ok) {
  // 手机端禁用双指缩放：iOS Safari 忽略 viewport 的 user-scalable=no，
  // 用 gesturestart 兜底（双指捏合会触发该事件，阻止默认行为即可固定缩放）。
  document.addEventListener('gesturestart', (e) => e.preventDefault())
  document.addEventListener('gesturechange', (e) => e.preventDefault())
  void import('./bootstrap')
}
