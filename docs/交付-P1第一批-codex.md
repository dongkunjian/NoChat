# P1 第一批交付 — Codex lead · 2026-12-15

## 范围
1. 隐私预览开关真实覆盖：
   - `core/privacy-prefs.ts`：写偏好时派发 `nochat:privacy-prefs-changed` 事件。
   - `MessagesView.vue`：监听事件即时刷新 `previewEnabled`；关闭预览时自聊摘要脱敏、消息搜索结果不再返回正文。
   - `SearchView.vue`：监听事件即时刷新；关闭预览时聊天记录不参与匹配/展示（联系人、群聊仍可搜）。
2. `ChatDetailView.vue`：消息免打扰/置顶聊天两个未接核心逻辑的开关，不再写 `nochat-chat-prefs` 假本地表；置灰并标注「暂未开放」。
3. `GroupNoticeView.vue`：群角色改读 `core/group.getGroupRoles(gid, store.myPub)`，不再读 localStorage `nochat-group-roles` 假群主表；仅真实群主显示编辑入口。

## 验收
- `npx vue-tsc --noEmit`：退出 0。
- 目标测试：`pages-p1-batch1.test.ts`（3 条）+ `pages-p0-batch2.test.ts`（8 条）+ `privacy-prefs.test.ts`（4 条）+ `group-role.test.ts`（4 条）全绿。
- 全量 `pnpm test`：**104 文件 / 715 条全绿**（含新增 pages-p1-batch1 3 条）。
- `vite build`：成功；`dist/assets/*.js` 中 `wss://` 命中 **0**。 

## 文件
- src/core/privacy-prefs.ts
- src/views/MessagesView.vue
- src/views/SearchView.vue
- src/views/ChatDetailView.vue
- src/views/GroupNoticeView.vue
- src/tests/pages-p1-batch1.test.ts

