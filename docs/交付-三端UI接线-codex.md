# 交付 · 三端 UI 接线（codex · 2026-12-14）

> 依据 `派工单-三端UI接线-给codex-20261214.md`。本轮完成**批次 1（手机端补缺）**；批次 2（三端布局壳）尚未重构，原因与现状见第三节。
> 未提交 git，留给 Lead 复核。

## 一、批次 1 逐项

| # | 项 | 状态 | 说明 |
| --- | --- | --- | --- |
| 1 | 共同好友细条 | 完成增强 | 原 `ChatView` 已有细条，但只有“共同好友 N 人”。现改为“共同好友 3 人：王悦、阿芳、老张”，最多 3 个名字、超出加“等”，无共同好友不显示；点击仍进 `/mutual/:pubkey`。复用 `store.mutualOf(id)`，不重复请求。 |
| 2 | 共同好友块 | 已有 | `FriendProfileView` 已有标题 + 3 个头像 + 查看全部，未重做。 |
| 3 | 新的朋友双 Tab | 完成增强 | 原已有“好友请求/介绍”双 Tab。现 Tab 显示数量“好友请求 2 / 介绍 1”（为 0 不带数字）；同时兼容 `?tab=intro` 与 `?tab=intros`，query 变化会同步切 Tab。 |
| 4 | 遇见隐私弹窗 | 完成 | 新建 `MeetPrivacyModal.vue`：标题“认识新朋友前，先说清楚”+ 三条对勾 + “明白了”。首次进 `/meet` 弹出，`getKV/setKV` 持久化 `meet:privacy-ack='1'`，之后不再弹；不锁页面滚动。 |
| 5 | 我页遇见入口三态 | 已有 | `MeView` 已有未使用/已上线/已到期三态 + 蓝色胶囊角标，未重做。 |
| 6 | 全局通知横幅 | 已有 | `App.vue` 已有 `nc-social-banner`：前台整宽白条、1px 底线、×、3 秒消失；未重复造 `NoticeBanner`。 |
| 7 | 过期态灰条 | 完成 | `MeetProfileView` 名片 24h 到期、`MeetChatView` 临时对话 7 天到期，补浅灰底到期条（1px 上下线、无红点、无红色块、无阴影）；未改原有倒计时阈值。 |

### 硬约束核对

- 无真实姓名/在线状态/精确位置；位置只到区县（沿用现有逻辑）。
- 无红点；底部 Tab 未新增项。
- 头像仍为圆角方形；零阴影零渐变；字号在 11~22 范围。

## 二、验证

- `npx vue-tsc --noEmit`：0 错误。
- 相关测试：`ui-requests`、`ui-meet-profile`、`chat-view-behavior`、`chat-translate-behavior`、`translate-ui` 共 31 条通过；全量 495 条最终全绿。
- 改动文件：`ChatView.vue`、`RequestsView.vue`、`MeetSquareView.vue`、`MeetProfileView.vue`、`MeetChatView.vue`；新增 `MeetPrivacyModal.vue`。

## 三、批次 2（三端布局壳）现状与未做原因

**未在本轮重构**，不是漏做，是风险控制：

- 现状：`App.vue` 已经有一套响应式主壳：手机单栏；≥1024px 变成桌面三栏。但数值是 **导航 220 / 列表 340 / 详情 flex**，与设计稿要求的 **导航轨 64 / 列表 300 / 资料栏 290** 不一致。
- 平板：`/tablet` 是独立整页 `TabletChatView.vue`，不是 `TabletShell + 复用视图` 的结构。
- 如果本轮直接把 `App.vue` 改成 64/300/290 并抽 `PcShell/TabletShell`，会同时动到：App 模板、全局 `theme.css` 的桌面断点、聊天/通讯录/圈子多套列表的宽度假设、`/pc` 与 `/tablet` 兼容路由、以及多设备 UI 测试。属于派工单里 1~2 周级的独立重构，不适合和视频 12 页混在同一批提交。
- 建议下一轮单独开分支做，顺序：
  1. 新建 `src/composables/useLayout.ts`（phone/tablet/pc，按视口宽度，不只看 UA）。
  2. 新建 `PcShell.vue`（rail 64 + list 300 + main + aside 290）与 `TabletShell.vue`（top 70 + list 248 + main）。
  3. 先接 01 消息 / 03 聊天 / 02 通讯录 / 11 我 四族，验证壳稳定后再铺 12 个高频族。
  4. `/pc`、`/tablet` 保留兼容；新统一入口按 `useLayout()` 分流。
- 本轮没有改 `App.vue`、`router.ts`、`theme.css`，避免把视频交付和布局重构绑死。

## 四、未做 / 风险

- 批次 2 全部未做（见上）。
- 共同好友块没有额外加名字行（原设计只要求 3 个头像，已有）。
- 我页入口没有改文案里的“剩余小时”口径，只在原有三态上保留蓝色角标。

---

维护：codex · 2026-12-14
