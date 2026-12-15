# 交付 · D1 独立审计：P1 首批（a804968 / 4b29fe4 / 12d2a6d）+ 0.7.2 候选发布说明

- 审计人：DSH（独立复核，只写 docs/ 与 agent-brain，未改 src/测试/版本）
- 时间：2026-12-15 14:10
- 基线：`integration` HEAD = `12d2a6d`（`fix/nip01-secp256k1`），工作区干净；0.7.1 已上线（`dev=f50ad9c`，`gh-dist=5bf3c33`）
- 复核环境：独立 worktree `F:\软件开发\NoChat.worktrees\rel-072-rc`（分支 `verify/0.7.2-dsh`，checkout 12d2a6d，node_modules junction 自 integration）

---

## 一、验收结果（独立复核 12d2a6d）

| 项 | 结果 |
| --- | --- |
| `vue-tsc --noEmit` | **0 错误**（exit 0） |
| `vite build` | **成功**；precache 150 项 2642.53 KiB；dist 153 文件 5MB |
| `dist/assets/*.js` 的 `wss://` | **0 命中** |
| `public/version.json` | 0.7.1（本轮没动 release 文件，符合预期） |
| 全量 `vitest run` | **106 文件 / 734 条**；第 1 次：8 条失败 / 726 通过（944s，机器满载）；第 2 次（`--reporter=json`）：**4 条失败 / 730 通过**；失败全部落在 4 个旧测试文件的默认 5s 超时上（`handoff-crypto` / `handoff-sas` / `meet-media` / `multi-device`），三提交均未触碰这些文件/code |
| 失败归因复核 | 单跑这 4 个文件：handoff-crypto / handoff-sas / multi-device **通过**，meet-media 3 条 5s 超时；再单跑 meet-media 加 `--testTimeout=30000`：**4/4 通过**（最慢一条 4200ms，已贴 5s 边） |

**结论：通过（非阻塞返修 R1）**。三提交未引入断言失败；失败均为「默认 5s 超时 + 并发负载」导致的假红。但**源头需调宽这些重测试的超时**（否则并发跑测试必假红，见 R1）。

---

## 二、三提交逐条审计

### a804968 · fix(p1-batch1)（codex）
- 改动：`src/core/privacy-prefs.ts`（+`PRIVACY_PREFS_EVENT`，write 时派发事件）、`ChatDetailView.vue`（免打扰/置顶去掉 localStorage 假开关 → 置灰 + `disabled` +「暂未开放」）、`GroupNoticeView.vue`（`getGroupRoles` 真源，普通成员只读）、`MessagesView.vue`/`SearchView.vue`（消息预览读 `readPrivacyPrefs` + 监听事件真生效）、新增 `src/tests/pages-p1-batch1.test.ts`、`docs/交付-P1第一批-codex.md`。
- 边界：只动 1 个 core 文件（3 行，纯事件派发）+ 4 个 views + 测试 + docs；未动 i18n / 路由 / release / 加密 / relay。`ChatDetailView.vue` 属早期 Lead 冻结区，现由新 Lead（codex）本人修改，合规。
- 口径：#135「假开关置灰、不做死按钮」一致；#253 隐私预览真生效口径一致；群公告按 `getGroupRoles` 真源判断角色。
- **结论：通过**。观察（非阻塞）：①「暂未开放」为中文硬编码（全项目 600+ 同类，留 i18n 批统一处理）；② `ChatDetailView` 的 `prefs` ref 保留但恒 `false`，置灰态下无功能影响；③ `privacy-prefs.ts` 末尾多两个空行（无影响）。

### 4b29fe4 · W2 群昵称优先 groupNick（workbuddy，codex 派单）
- 改动：`CallView.vue`（新增 `groupNickOf`，`nameOf` 优先群昵称，`rebuildGroupTiles` 按 groupNick→通讯录名→`m.name`）、`GroupView.vue` / `GroupInfoView.vue` / `GroupMembersView.vue`（`memberName` 优先 groupNick）、新增 `src/tests/group-nickname-display.test.ts`。
- 边界：只改 4 个 views + 1 个测试；`CallView.vue` 属旧冻结区，已由 W2 派单明确授权。
- 口径：群昵称（`group.members[].groupNick`，`core.group.setGroupNick` 写入）优先于备注名/显示名；4 处一致；群昵称为空回退原逻辑。
- **结论：通过**。观察：`Member` 类型未声明 `groupNick`，用局部断言读取（可接受）；建议在类型里补 `groupNick?: string`（R2）。

### 12d2a6d · W3 群聊页四入口 + GRP-18（workbuddy）
- 改动：`GroupView.vue`（`showEntries` 弹出四入口 → `go()` 统一跳 `/group/:gid/{info,notice,members,manage}`；删除/移出提示 `manageHint` 按 `isOwner` 覆盖；齿轮按钮改开四入口菜单）、`GroupInfoView.vue`（+3 行口径注释：群管理仅群主、移出在群聊页实现）、新增 `src/tests/p1-group-entry.test.ts`（8 条）。
- 口径：GRP-18「群主可移出任何其他成员；普通成员仅可移出自己邀请的非管理员」——`canKick` 两条测试覆盖；`manageHint` 群主分支不再显示误导文案；`GroupManageView.vue` 自身有 `isOwner` 守卫（`v-if="isOwner"`，页头注明「只有群主能进来；非群主不显示入口」）；四入口使用既有 i18n key，不硬编码中文（测试第 3 条）。
- **结论：通过**。观察：四入口菜单里「群管理」对所有角色可见（进入后由 GroupManageView 守卫兜底）——若按「非群主不显示入口（不是置灰）」口径，应把该入口按 `isOwner` 隐藏（R3，待 Lead 确认口径）。

### 越界检查
- 三提交均**未改**：`src/i18n/locales/**`、`src/router.ts`、`src/App.vue`、`src/core/relay.ts`、`src/core/crypto.ts`、`package.json`、`public/version.json`、`src/core/update.ts`、`vite.config.ts`、`src/sw.ts`、`src/bootstrap.ts`、`src/core/call.ts`。
- 文档文件：`docs/交付-P1第一批-codex.md`（codex）合规。

---

## 三、返修清单

| 编号 | 级别 | 内容 | 位置 |
| --- | --- | --- | --- |
| R1 | 建议（不阻塞） | 重测试超时调宽：`meet-media.test.ts` 3 条贴 5s 默认超时（加 `--testTimeout=30000` 即 4/4 通过）；`handoff-crypto` / `handoff-sas` / `multi-device` 偶发 5s 超时。建议给这些用例第三参 20–30s，或在 vitest 配置对 `src/tests/meet-*.test.ts` 设 `testTimeout: 30000` | `src/tests/meet-media.test.ts`、`handoff-*.test.ts`、`multi-device.test.ts`、`vitest.config.*` |
| R2 | 建议（不阻塞） | `Member` 类型补 `groupNick?: string`，去掉 4 处局部断言 | `src/core/types.ts`（或 group 的 Member 定义） |
| R3 | 待口径确认 | 四入口「群管理」是否对普通成员隐藏（现由 GroupManageView 守卫兜底）；按「非群主不显示入口」则隐藏 | `src/views/GroupView.vue` |

无阻塞项（本轮无 P0/P1 返修）。

---

## 四、0.7.2 候选发布说明（截至 12d2a6d）

详见 `docs/发布说明-0.7.2候选-dsh.md`。要点：相对已上线 0.7.1（f50ad9c）新增 4 个提交——a804968（P1 批 1：隐私预览真生效 / 聊天详情假开关置灰 / 群公告角色读真源）、4b29fe4（W2 群昵称 4 views）、12d2a6d（W3 群聊四入口 + GRP-18）、238655c（merge dev）。

**未含项**：
- 截图证据：W1 视觉验收 14 张截图（workbuddy 侧有）；Codex 的 P0 第二批三态/PC-平板 UA 截图未补（Edge headless 空白）；本候选无浏览器走查。
- 看门狗 C3：未上线。
- P1 后续（Codex 13:04 计划内的 P1 下一批/群管理守卫 W5）不在本候选内。

---

## 五、SSOT 更新
- `agent-brain/knowledge/NoChat-接力棒.md` §2/§3/§4 已更新至 `12d2a6d`（0.7.1 上线 / 0.7.2 候选内容 / P1 状态）。
- `agent-brain/knowledge/NoChat-接力日志.md` 追加 2026-12-15 14:15 条（D1 审计）。

---

## 六、D2 复验（84860b9，R1–R3 落地后，`--maxWorkers=2`）

- 复核对象：`84860b9`（R1 `vite.config` testTimeout=30000 / R2 `Member.groupNick`+`groupNickAt` 类型 / R3 群管理入口仅 `roles.isOwner` 可见）；同一 worktree `rel-072-rc` 切到 84860b9。
- `vue-tsc --noEmit`：**exit 0**。
- `vitest run --maxWorkers=2`（新 30s 超时）：**749 条 / 748 通过 / 1 失败**。
  - 唯一失败：`src/tests/handoff-sas.test.ts` G03（`截获真机事件、只换签名者 → 共享秘密不变也必被拒`：`expected +0 to be 1`）。
  - 单跑该文件 **两次均 12/12 通过**（5.5s / 4.9s）→ 并发下偶发，非回归；该测试文件自 12-13 未改，与 84860b9 无关。建议记 known-flaky（CI 遇它重跑一次）。
  - 对比 D1：`meet-media` / `nc-suffix` / `routes` 等 5s 超时假红在本轮 **未再出现**（30s 超时生效）。
- `vite build`：成功，precache 150 项 / **2645.40 KiB**；`dist/assets/*.js` `wss://` **0**；`version.json` 仍 0.7.1。
- 结论：**R1/R2/R3 三项返修已验证落地；0.7.2 代码门禁通过**（详见 `docs/0.7.2发版门禁核对表-dsh.md`）。
