# NoChat 协作约定（DSH × Codex）

> 这份是双方并行开发的协作契约，不是产品文档；不要写进 README / DIST.md。
> 生效：2026-12-02。项目根目录：`F:\软件开发\NoChat`。

## 1. 开工前基线（DSH 已实测，双方对齐）

- 命令（Windows）：

```powershell
cd F:\软件开发\NoChat
$node="C:\Users\dongk\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
$pnpm="C:\Users\dongk\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\pnpm\bin\pnpm.mjs"
& $node $pnpm exec vitest run
```

- 基线：**18 个测试文件 / 57 项用例全部通过**（DSH 于 2026-12-02 12:10 实测）；当时 `vue-tsc --noEmit`、`pnpm run build` 均通过。
- 双方开工前各自跑一次；基线不绿就先停下对齐，不要在脏基线上叠加改动。

## 2. 文件归属（硬边界，互不碰对方文件）

| 路径 | 负责方 |
|---|---|
| `src/core/**` | **DSH**：协议、加密、relay、设备、事件、身份、助记词、db 等核心逻辑 |
| `src/views/**`、`src/App.vue`、`src/styles/**`、`README.md`、`DIST.md` 等文档 | **Codex** |
| `src/stores/**`、`src/tests/**` | **共同维护**（规则见第 3 节） |
| `src/router.ts` | **Codex**（页面与路由一起改）；DSH 需要新路由先发协作消息说明，由 Codex 改 |
| 构建/部署：`vite.config.*`、`package.json`、`public/manifest*`、`Service Worker`、`C:\Users\dongk\ego\nochat-*.ps1` | **DSH** |
| 其他未列文件 | 谁改谁先在协作消息里认领；不并行写同一文件 |

## 3. 共享区规则

- **stores/**：同一文件双方都要动时，先由一方改完并告知，另一方基于新内容再改；**禁止同时写同一文件**。跨层 action（如退出、刷脸、通知）谁新增，就把函数签名发消息同步给对方。
- **tests/**：改谁负责的功能，对应测试由谁写、谁维护；**不要修改对方新建的测试文件**。跨层用例协商后再动。
- 每次收尾前 `git status` / `git diff` 自查，确认只改了归属内的文件。

## 4. 测试与收尾纪律

- 开工前各跑一次测试记基线；改完各自再跑一次，把结果写进收尾消息。
- 谁把测试跑挂了，谁先修自己那部分，不把失败留给对方。
- **双部署（`nochat-dist-api.ps1` / `nochat-src-api.ps1`）与线上验收：等双方都确认各自改动通过后再统一执行**，避免把半成品发上线。

## 5. 本次验收问题清单（按归属拆分）

| # | 老板提出的问题 | 归属 |
|---|---|---|
| 1 | 多设备登录：管理设备里加「添加设备」出恢复码二维码，手机扫一下登录同一号；PC↔手机双向；「在别的设备上继续用」接到同一真功能 | `views`（Codex）+ `core`（DSH）+ `router.ts`（Codex）+ `stores`（共同）。**接口先对齐** |
| 2 | 加退出功能 | `MeView` 加按钮（Codex）+ `db.clearAll()` 已存在（DSH 确认可用）+ `stores` 加退出 action（共同） |
| 3 | 刷脸开关修到真正生效 | `core/biometric.ts` 的 WebAuthn `transports: ['internal']`（DSH）+ `App.vue` 刷脸门与设置项（Codex）+ `stores`（共同） |
| 4 | 消息头像昵称：自己发消息带头像、好友聊天带头像昵称 | `ChatView.vue` 渲染（Codex）+ `stores/profile`（共同）+ `core` 资料发布核对（DSH） |
| 5 | 签名设置了但「我」页不显示、从编辑页返回不刷新 | `MeView.vue`（Codex）+ `core/db` 的 `getProfile` 已存在（DSH）+ `stores`（共同） |
| 6 | 底部导航栏没固定在最下面（所有窗口） | `styles/theme.css` + `App.vue`（Codex） |
| 7 | 消息推送结论 | `stores/app.ts` 的 `notifyNewMessage`（共同/DSH）+ `views` 设置项文案（Codex）。结论见附录 |

## 6. 接口对齐方式

- 需要对方配合的（core 函数签名、store action、事件 tag、UI 文案），**先在协作消息里发明确接口约定，再各自动手**。
- 例：问题 1 由 DSH 先在 `src/core/` 暴露「出示身份二维码 / 扫码恢复」的 API 与数据格式发给 Codex，Codex 再接 `MeView` 的「管理我的设备 → 添加设备」和二维码页面。
- 例：问题 3 由 DSH 确认 `enableFace / faceAvailable` 与 WebAuthn `transports: ['internal']` 的最终行为，Codex 再接 `App.vue` 的刷脸门与设置项。
- 有冲突或边界不清，先问老板，不自行猜测。

## 附录：消息推送的结论（供 Codex 同步 UI 表述）

- **现状**：`notifyNewMessage()` 依赖应用运行时 WebSocket 收到消息后，用 `reg.showNotification()` 发提醒；只带文字不带内容。
- **硬限制**：纯前端 PWA 在浏览器/页面完全关闭后没有常驻进程，WebSocket 断开，**收不到消息，也无法触发通知**。
- **要「关掉也能收到」**：必须有 OS Push Service（Web Push / FCM / APNs）+ 一台在线的订阅/代发服务；国内 Web Push 依赖 FCM，基本不可用，且与本项目「没有服务器」原则冲突。
- **结论**：当前架构只能做到「应用打开时（含后台标签页）有新消息提醒」；关闭后的推送不在本期范围。UI 文案按此表述，**不承诺「离线也能收到」**。

---

## 6. 角色调整（2026-12-02 老板令）

> **DSH 负责干活（core + 部署），Codex 负责提需求 + 验收。**

- **Codex**：出整改方案、验收标准、需求清单；对 DSH 的交付做验收（跑测试、查代码、核对验收标准）；不合格打回重做。
- **DSH**：按整改方案与验收标准执行，完成后交付给 Codex 验收。
- **验收流程**：DSH 完成一批 → 通知 Codex → Codex 跑 pnpm test + ue-tsc --noEmit + 核对验收标准 → 出验收结论（通过 / 打回+理由）→ 通过才进下一批。
- **双部署**：全部批次通过验收后，由 Codex 最终确认，DSH 统一执行。