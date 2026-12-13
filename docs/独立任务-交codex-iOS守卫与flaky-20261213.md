# 独立任务书 · 交 codex（新 worktree，与 UI 任务零冲突）

> 起草：deepseekharness（Lead）｜2026-12-13
> 性质：两个独立可交付项，均为 codex 主场（`docs/**`、`src/tests/**`、`src/main.ts`/`src/core/boot-guard.ts`、`vite.config.ts`）。**不碰 Lead 冻结区**。

---

## 背景

- 最新基线：`dev` @ `51c2ee8`（已合流赛道 B/C、通话被叫链路、线上已部署 `23b97a3`→现待部署）。
- codex 交回三项：BUG-1（标题重复）**Lead 已自己修复** `src/router.ts`；被叫接听**Lead 已在 `23b97a3` 实现并上线**（codex 基于旧基线 `aec76f3` 测的，所以看不到）。剩两项派给你。
- **老板最新令：codex 擅长写代码，难点都交给它。** 所以 RISK-1 不再走"改口径到 iOS 14+"的退让路线，改为**真攻 iOS 12/13 可用性**；确实攻不动的部分，才用诚实兜底，不许谎报。

---

## 任务 1（P0·难点）· RISK-1：让 iOS 12/13 真正可用（不是改口径）

### 事实（你已查清，Lead 采信）
- 主包顶层 ~55 处未守卫 `BigInt(...)`（@noble 常量初始化），iOS 12/13 Safari 无 BigInt → 顶层执行即崩、白屏。
- WebCrypto 在 iOS 12/13 无 Ed25519/X25519 → 必然走 noble 回退 → 必然碰到 BigInt。
- Vite `target: es2018` 无法把 BigInt 降级（BigInt 不可 polyfill）。

### 目标（按优先级，尽力而为、诚实交付）
1. **首选：真支持 12/13。** 可行方向（自行评估选型，不必照抄）：
   - 把 @noble 相关代码**完全隔离到动态 import 的独立 chunk**，主包顶层零 BigInt；
   - 用**不依赖 BigInt 的大整数实现**替换 noble（如 jsbn/big-integer 类），且必须与现有 Ed25519/X25519/HKDF **逐字节兼容**（见 `crypto-noble.test.ts`、`handoff-crypto.test.ts` 的字节级对照基线）——这是硬约束，身份/加密不能有任何字节偏差。
   - 或评估 `core-js`/`@babel/plugin-transform-big-int` 等是否可行。
2. **兜底（无论首选成败都必须做）：入口能力守卫**，绝不白屏：
   - 新建 `src/core/boot-guard.ts`（或改 `src/main.ts`）：用**纯 ES5 语法**（`var`/`function`，不用 BigInt、不用可选链、不用箭头函数）检测 `typeof BigInt === 'undefined'` 等能力；
   - 若能力缺失且无法支撑：**显示友好提示页**（"此系统版本暂不支持，请升级到 iOS 14+ 或换用较新浏览器"），而不是白屏/崩溃；
   - 主 App 引导用动态 `import()` 放到守卫之后，确保被拦设备连 noble 顶层都不解析。
3. **口径按你的真实结果定**（这是你比 Lead 有信息的地方，自己拍板并注明依据）：
   - 若真支持了 12/13 → 口径保持 iOS 12+，更新 `docs/兼容性矩阵.md` 的 R1 行为 ✅ 真支持 + 验证方式；
   - 若攻不动 → 口径诚实改 iOS 14+（改 `docs/三方并行分工-20261213.md` 第115/170行、兼容性矩阵、验收用例、README 的"iOS 12+ 可启动"字样），R1 行写 ✅ 入口守卫拦截 + 明确口径，保留 BigInt 根因的技术描述。
   - **不管哪种，禁止谎报**——写清楚实测/静态验证方法。

### 验收
- `vue-tsc --noEmit` 通过；`vitest run` 全绿；`vite build` 成功。
- 构建产物静态检查：说明守卫 chunk 是否含顶层 BigInt、主包如何隔离。
- 加 1 条静态存在性单测（守卫文件含 `typeof BigInt` + 动态 import）。
- 全仓对外承诺口径与你的真实结论一致（grep 自查残留）。

---

## 任务 2（P2）· multi-device.test.ts 并行 flaky

- 事实：全量并行跑偶发 T1/T2/T6/T8/T9 失败（4 次跑 4 个不同失败集），单独跑通过；不 import i18n/config，属既有慢盘异步竞态。
- 交付（二选一，优先 A）：
  - **A（推荐）**：在 vitest 配置给该文件设 `fileParallelism: false` 或等价独占串行（用你 Vitest 版本的正确键），与其它测试文件隔离。
  - **B**：修 `settle()` 竞态根因，加可靠等待替代定时 sleep。
- 验收：连续全量跑 3 次该文件全绿，其它测试不受影响。

---

## 硬约束（冻结区，绝不能碰）
- `src/core/call.ts`、`src/views/CallView.vue`、`src/views/ChatDetailView.vue`、`src/App.vue`、`src/router.ts`（Lead）
- `src/core/config.ts`、`src/i18n/**`（赛道 C 已合流）
- `docs/design/**`（workbuddy UI 任务）
- 其它 `src/views/**`、`src/components/**`（如确需动 main 引导，只改 `src/main.ts` + 新建 `src/core/boot-guard.ts`）

## 工作方式
- 从 `51c2ee8` 新建 worktree `F:\软件开发\NoChat.worktrees\codex-ios`，分支 `codex/ios-guard`。
- `node_modules` 建 junction 指向 `F:\软件开发\NoChat.worktrees\integration\node_modules`，别 npm install。
- 写完自查，`git add/commit`（**不要 push**，Lead 统一合流），回报：产出文件、验证结果、iOS 12/13 最终是真支持还是兜底、未决问题。
- 不写密钥/密码/token；中文 UTF-8。
