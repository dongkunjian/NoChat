# 交 codex：彻底修复 multi-device 全量 flaky（T8）+ 自检 iOS 守卫

> 派发：2026-12-13 15:20 ｜ Lead ｜ 分支 `codex/ios-guard`（沿用你的 worktree，HEAD `f84c029`）
> 背景：你的 `f84c029` 已合入 dev。Lead 合流后跑**全量** `vitest run`：
> `Test Files 1 failed | 51 passed (52)` / `Tests 1 failed | 397 passed (398)`，
> 失败正是你声称已修的 `multi-device.test.ts` T8（`getMaxSeq` 期望 3 实得 0，L233）。
> 但 Lead 单独重跑 T8 **连续 3 次全过**（每次 ~2.9s）。结论：**不是断言逻辑错，是全量并行下的跨用例异步污染残留**，你的 settle/waitFor 方向对但还没封死。

## 任务 1（P0）：全量 3 连绿才算修好

1. 定位 T8 在全量跑时为何 `receiveEvent(copy)` 后 `getMaxSeq` 仍是 0：重点看你新加的 `settle(minMs,quietTicks,timeoutMs)` 的"静默判定"是否会被别的用例后台任务打乱；`beforeEach` 的 `settle(600,10,6000)` 是否真能排空上一个用例的 fire-and-forget。
2. 修到 **连续 3 次全量** `node_modules\.bin\vitest.cmd run` 全绿（52 文件 / 398 tests，0 failed）。**不接受"单独跑 T8 过"**——必须全量 3 连绿。
3. 若根因在产品代码（core 的 seq/去重/同步队列）而非测试，直接修 core 并在报告里说清改了什么、为什么；不要只靠加等待糊弄。
4. 冻结区铁律：你 owns `src/tests/**` 与 core 同步相关文件；**不要碰** `src/core/call.ts`、`src/views/CallView.vue`、`ChatDetailView.vue`、`src/App.vue`、`src/router.ts`（Lead 冻结），也不要碰 `docs/design/**`（workbuddy）、`src/i18n/**`、`src/core/config.ts`（已合流）。

## 任务 2（P1）：iOS 守卫自检（顺手，别花太久）

你的 `boot-guard.ts` 用纯 ES5 兜底 iOS 12/13。确认 `src/core/curve-es5.ts` / `nacl-fast.es5.js` 生产包里**无顶层 BigInt、无 ES2020 语法**进入主 chunk；`vite.config.ts` 的 dynamic import 分包在 `vite build` 后确实把 noble 隔离到单独 chunk。跑一次 `vite build` 验证产物，报告里给出 chunk 列表证据。

## 交付
- 两个任务都完成后 commit 到 `codex/ios-guard`，报告：commit 号、全量 3 连绿的 3 次输出摘要、改动文件清单、是否动过 core、chunk 证据。
- Lead 收到后合流 dev → 全量复验 → 部署上线。

## 验证命令（Windows，项目根 `F:\软件开发\NoChat.worktrees\codex-ios`）
```
node_modules\.bin\vitest.cmd run
node_modules\.bin\vue-tsc.cmd --noEmit
node_modules\.bin\vite.cmd build
```
新 worktree 若无 node_modules，junction 到 `integration\node_modules`。
