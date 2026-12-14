# 交付 · 视觉对账 15 项必改（codex 车道）· 0.6.4

日期：2026-12-14
依据：`F:\AI智能体团队\2026-12-14\f-nochat\outputs\视觉对账-结论-20261214.md`（832 帧对账，15 条代码里 0 处的必改）

## 一、逐条落地

| # | 项 | 落点 | 说明 |
|---|---|---|---|
| 1 | 找回身份全过程状态 | `src/views/RecoveryView.vue` + `zh-CN.ts` `recovery.state.*` | 14 态状态机投影改为设计稿文案：尚未开始找回 / 等待旧设备扫码交接 / 派生 / 广播中 / 收集中（等待其他设备回传）/ 合并中 / 部分完成 / 完成 / 暂未找到数据，但身份可用 / 设备离线，无法连接网络 / 网络中没有找到你的备份；新增状态徽标（可进入·30% / 失败·0% / 部分完成·85%）与「重试」出口 |
| 2 | 隐私页三项可见性开关 | `src/views/PrivacyView.vue` + `src/core/privacy-prefs.ts` + `zh-CN.ts` | 按设计稿重排两组：谁能找到我（通过 NC 号加我 / 通过二维码加我 / 在遇见广场被看到）+ 消息（显示消息内容预览 / 发送已读回执 / 接收离线消息）；开关持久化到 `nochat-privacy-prefs`；读回执开关真的决定 `ChatView.maybeSendReadReceipt()` 是否发送；预览开关真的决定 `MessagesView.summary()` 是否显示正文 |
| 3 | NC 号加好友三类错误态 | `src/views/AddFriendNoView.vue` + `zh-CN.ts` `friend.nc.*` | 格式错（号码只能含字母或数字，长度 6-20 位 / 请检查后重新输入 / 重新输入）、查无结果（未找到该号码 / 可能是号输错或对方关闭了被搜索 / 重新输入）、网络异常（网络异常，暂时无法查询 / 连接失败 / 请检查网络后重试 / 重试） |
| 4 | 添加设备-身份码核对态 | `src/views/AddDeviceView.vue` | 新设备收到批准载荷后显示 12 词身份码网格 + 核验码 + 指纹，文案：已发出请求，等待旧设备确认 / 旧设备上会出现同样的 12 词身份码 / 12 词身份码·两端必须完全一致 / 接下来（两端的 12 词身份码必须一模一样；任何一项不对，就点取消；请不要关闭这台设备）/ 一致，接入此设备 / 不一致，取消操作 / 扫码不等于授权……；老设备批准页同样摆出 12 词身份码 |
| 5 | 清除数据过程态 | `src/views/ClearDataView.vue` + `zh-CN.ts` | 读取失败态（读取身份码失败 / 可稍后再试 / 重试 / 回到入口）、清除中（清除中·正在清除本机数据…，按钮禁用防连点）、清除成功（清除成功 / 已清除本机全部数据 / 返回身份入口） |
| 6 | 我的资料提示 | `src/views/MyProfileView.vue` | 顶部「这些信息只有你的好友能看到。」+ NC 号下「点击号码即可复制」 |
| 7 | 我的身份码显示态 | `zh-CN.ts` `phrase.show.*` | 「这 12 个词就是你的身份，按顺序抄到纸上。离开或隐藏后需再次验证才能查看。」/「身份码丢失后无法找回，NoChat 也帮不了你；不要截图或发给任何人。」/「请妥善保存」/「立即隐藏」 |
| 8 | 群公告编辑 | `src/views/GroupNoticeEditView.vue` | 「群公告最多 300 个字，群成员都能看到。」 |
| 9 | PC/平板批准设备页三点主张 | `src/views/AddDeviceView.vue`（approve 态） | 分布式中继 无官方服务器 / 数据存本地 安全自己决定 / 永远不封号 去中心化设计 / 人人可维护 代码永远开源；勾选「我已核对上述信息，确认是本人操作」，按钮「添加」「不是我的设备」 |
| 10 | PC 欢迎入口「接入已有身份 / 登录码接入」 | `src/views/InstallView.vue` | 扫码卡片补「登录码接入：…」；「接入已有身份」由 `identity.import.title` 出现在身份码接入页 |
| 11 | 通讯录空态 | `zh-CN.ts` `contacts.empty.desc` | 「这里还不提供查找。请先添加你认识的人。」 |
| 12 | 我的二维码安全提示 | `zh-CN.ts` `qr.tip` + `src/views/MyQrView.vue` | 「他人扫描此码仅可查看我的 NC号名片；添加好友须经本人同意。」（去掉 `<br />` 拆分） |
| 13 | 群资料端到端提示 | `src/views/GroupInfoView.vue` | 底部补「群聊内容端到端加密，NoChat 看不到。」 |
| 14 | 加好友-已发出 | `zh-CN.ts` `friend.wait.desc` | 「等对方同意后，会出现在你的通讯录里。请耐心等待。」 |
| 15 | 消息搜索计数标签 | `src/views/SearchView.vue`、`src/views/MessagesView.vue` | 搜索页：联系人（N）/ 群聊（N）/ 聊天记录（N）；消息页内联搜索：单聊 / 群聊 / 聊天内容（N） |

## 二、验收
- `npx vue-tsc --noEmit`：0 错误
- `pnpm test`：**92 文件 / 665 条全绿**（新增 `src/tests/privacy-prefs.test.ts` 4 条；修复 `src/tests/routes.test.ts` 里沿用过时的落地路由断言，加回 `install`）
- `npx vite build`：成功；`dist/assets/*.js` + `dist/index.html` + `dist/sw.js` 的 `wss://` **0 命中**
- Edge headless（本地 dist + CDP）实测 PC 欢迎页：三点主张、扫码 / 输入身份码、登录码接入全部可见；点「扫码 / 出登录码」正确进入 `/add-device?role=new` 出码页（截图 `work/e2e4-welcome.png`、`work/e2e4-scan.png`）
- 版本：0.6.4（`package.json`、`public/version.json`、`src/core/update.ts`、画布 `NoChat v0.6.4`、`scripts/sync-version.mjs` 同步）

## 三、未做 / 风险
- 仍待真机验证的 14 条（`verify` 状态）未在本轮复测；本轮只做代码层 + 桌面 headless 验证。
- 新文案除既有 i18n key 的 zh-CN 值调整外，均按约定直接中文；10 个语言包只同步了结构（key/占位符不变），未为新增硬编码文案补译。
- 老设备批准页的 12 词身份码展示依赖本机取回身份（`getIdentity` + `bytesToPhrase`），无身份时该区域为空，不影响核验码流程。
