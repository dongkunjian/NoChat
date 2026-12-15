# P0 第二批交付（A1 / A2 / B / C）— Codex · 2026-12-15

依据：DeepSeekHarness #135 任务单（承接 #126）；《页面审查》§2 顺序（说法与行为不一致 → 假开关 → 消费端越权）。
基线：`dev=25ef1e9`（0.7.0）；工作树 `F:\软件开发\NoChat.worktrees\integration`。

## A1 · 恢复备份/找回不再合并消息（最高优先）

### 行为口径（已落地）
- **找回（/recovery）**：只恢复身份与关系（联系人/群）；`applyBackupPayload` 直接忽略旧 v2 包里的 `messages`，返回值 `messages` 恒为 0；1031 `want` 只请求 `['contacts','groups']`，不再请求 `posts`/`messages`。
- **恢复备份（/identity/input、/add-device 确认接入 调用的 `store.restoreBackup()`）**：`restoreBackupFromRelay → applyLatest` 改为取 `ts` 最新一份备份**覆盖**本机：先清空本机 messages / contacts / groups，再写入备份里的联系人/群；**旧会话消息不并入、旧备份里的 messages 兼容忽略**。
- `publishBackup` 不再写入 `messages` 字段（聊天记录留在原设备，不进自备份）；`v=1`。
- 相关文案：`zh-CN` 的 `recovery.state.merging` / `recovery.state.complete` 改为「整理关系 / 不含历史消息」；页面不再显示「消息 N」。

### 改动文件
- `src/core/recovery.ts`：移除 messages 合并；Progress 改真实计数；`want` 改 `contacts,groups`。
- `src/core/backup.ts`：`publishBackup` 只备份联系人/群；`applyLatest` 最新备份覆盖（`replaceWithBackupPayload`）。
- `src/core/db.ts`：新增 `clearContacts / clearGroups / clearMessages`。
- `src/i18n/locales/zh-CN.ts`：找回状态文案改口径。

## A2 · /recovery 真实阶段进度（不出现假百分比/假阶段，失败可重试）

- `RecoveryHooks.onProgress` 改为 `RecoveryProgress { stage, roundsSent, responsesReceived, contacts, groups }`（删除 `PERCENT` 静态百分比映射与 messages/posts 假计数）。
- `RecoveryView`：
  - 顶部三态徽标：**进行中 / 成功 · 已完成 / 失败**（不再出现 `30% / 85%` 等假百分比）。
  - 5 步阶段条：派生身份 → 广播请求 → 收集回传 → 整理关系 → 完成；当前阶段由真实 `recoverState` 驱动。
  - 真实计数摘要：`已广播 N/3 轮 · 已收到 M 份回传 · 联系人 +X · 群 +Y`。
  - 失败态保留 `retryRecovery` 重试按钮；状态文案逐项对应实现。

## B · 假开关清零（逐项说明）

| 开关 | 处置 | 说明 |
|---|---|---|
| 隐私：通过 NC 号加我 `byNC` | **置灰 + 标注「暂未开放」** | 只是本地偏好，核心无对应过滤逻辑；不再写假开关 |
| 隐私：通过二维码加我 `byQR` | **置灰 + 标注「暂未开放」** | 同上 |
| 隐私：在遇见广场被看到 `inPlaza` | **置灰 + 标注「暂未开放」** | 同上 |
| 隐私：接收离线消息 `offlineMsg` | **置灰 + 标注「暂未开放」** | 同上 |
| 隐私：显示消息内容预览 `preview` | **保持真接线** | ChatView/MessagesView 已读取 |
| 隐私：发送已读回执 `readReceipt` | **保持真接线** | ChatView 已读取 |
| 账号与安全：新设备接入需验证 | **置灰 + 标注「暂未开放」** | 核心新设备接入固定走扫码 + SAS 校验，无用户可切换开关；移除 `nochat-newdevice-verify` 的 localStorage 写入 |

- `src/core/privacy-prefs.ts`：新增 `PRIVACY_UNSUPPORTED_KEYS`、`isPrivacyToggleWired()`；`PrivacyView.toggle` 对未接线项直接 return。
- `src/views/PrivacyView.vue`：四项 `:disabled="true"` + `.pv-soon`「暂未开放」。
- `src/views/AccountSecurityView.vue`：删除 `VERIFY_KEY` localStorage 读写与 `toggleVerify`，开关 `:disabled="true"` + 「暂未开放」。

## C · 消费端越权（PC/平板一律拦截或降级「请在手机上操作」）

- `/me`（`MeView.vue`）：扫一扫行加 `v-if="isPhone"`（`deviceType() === 'phone'`）。
- `/me/qr`（`MyQrView.vue`）：顶栏扫一扫按钮、底部「扫一扫」按钮均加 `v-if="isPhone"`。
- `/add-friend/scan`（`FriendScanView.vue`）：PC/平板 UA 进入时 `blocked=true`，`onMounted` 不启动相机，显示「请在手机上操作」+ 返回。
- `/recovery`（`RecoveryView.vue`）：PC/平板 UA 进入时 `blocked=true`，`onMounted` 不启动找回状态机，显示「请在手机上操作」+ 返回。

## 验收记录

| 项 | 结果 |
|---|---|
| `npx vue-tsc --noEmit` | 退出 0 |
| `pnpm test` | **103 文件 / 712 条全绿**（含新增 `src/tests/pages-p0-batch2.test.ts` 8 条） |
| `npx vite build` | 成功，PWA 预缓存 150 项 |
| `dist/assets/*.js` 中 `wss://` | **0** 命中 |
| 截图 | 本轮未产出可用截图：Edge headless 截图为空白（疑似预览服务渲染环境问题）；已用单测 + 静态守卫覆盖行为，待补真实浏览器/真机截图 |

## 新增测试（`src/tests/pages-p0-batch2.test.ts`，8 条）

- A1：找回忽略 payload.messages；恢复备份取最新覆盖、清空本机旧消息、不恢复备份 messages；静态守卫 backup/recovery 不再合并 messages。
- A2：onProgress 只报告真实阶段与计数（无 percent/messages）；RecoveryView 无假百分比、含阶段条/三态/重试。
- B：隐私四项未接线 + 暂未开放置灰；preview/readReceipt 保持接线；AccountSecurity 不再写假开关。
- C：PC/平板隐藏扫一扫入口；扫描页/找回页降级「请在手机上操作」。

## 风险 / 待补

- A1 口径：`恢复备份` 现在会清空本机旧 contacts/groups/messages 后用最新备份覆盖；若产品希望保留本机已有联系人，需要另行确认（当前严格按 #135「用备份覆盖本机身份与数据，旧会话消息不并入」实现）。
- DSH 的「三态截图」与 C 的「PC/平板 UA 实测截图」待补；不影响代码与单测验收。
- 未发版、未 push（等 Lead 统一发 0.7.1）；integration 工作树当前基于 `25ef1e9`。
