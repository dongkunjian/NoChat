# 交付 · 接活批次 1–3（codex · 2026-12-14）

> 依据《接活文档-消息与三端布局-codex-20261214.md》。
> 本轮交付：批次 1 消息能力包、批次 2 圈子首帧封面 + 相册识码、批次 3 分发文档与 APK 校验工具。
> 批次 1.5（MSG-25 已读回执）只出设计，等 Lead 批 1034；批次 4/5 三端布局下一轮开。
> 未 commit：工作区仍有外部发布线改动，留给 Lead 分开复核提交。

## 一、批次 1：消息能力包

| 条目 | 做了什么 | 验收怎么点 |
| --- | --- | --- |
| MSG-12 撤回 | `chat.ts` 新增 `recallMessage(msg)`：仅本人、`<=120s`；发 `MSG_RECALL=1030`（`e` 指向原消息，DM 带 `p`、群聊带 `g`），本机标记 `recalled=true` 并持久化；`receiveEvent` 新增 1030 分支，验签、校验路由与原发送者，幂等标记撤回并清空原文/媒体。 | 发消息 2 分钟内长按→撤回，气泡变“你撤回了一条消息”；对端同步变“对方撤回了一条消息”；超过 2 分钟置灰提示；重复撤回不重复插入。 |
| MSG-21 多选 | 长按菜单“多选”；气泡左侧复选框；顶部“已选 N 条 / 全选 / 取消全选”；底部“删除 / 转发 / 取消”；选择态有透明点击层，不触发翻译/播放。 | 进入多选后点气泡不翻译；全选/取消；退出后恢复原交互。 |
| MSG-22 转发 | 单条/批量转发；会话选择器复用 `store.contactList / groupList`；逐条 `store.send`，带 `forwarded=true`、`forwardFrom`；气泡显示“转发”标 + 原作者摘要；失败逐条汇总，不回滚已成功项。 | 长按→转发，选单聊/群聊；多条顺序正确；断网时失败条数有提示。 |
| MSG-23 引用 | 长按“引用”，输入框上方引用条（发送者+摘要+×）；发送带 `replyTo`；接收端写入 `Message.replyTo`；气泡上方引用块，点击滚到原消息；原消息撤回显示“原消息已撤回”。 | 引用后发送；取消引用；引用一条随后撤回的消息。 |
| MSG-24 删除单条 | 长按“删除”→二次确认（明确“仅删除本机记录，对方仍可见”）；只删本机 `store.messages` + IndexedDB，不发事件。 | 删除后消息消失，刷新/重进不恢复；对方端消息仍在。 |

### 协议字段

- `MessageBody` 新增：`replyTo?: string`、`forwarded?: boolean`、`forwardFrom?: string`。
- `Message` 新增：`recalled?: boolean`、`replyTo?: string`、`forwarded?: boolean`、`forwardFrom?: string`。
- `sync.ts` 已同步透传 `replyTo / forwarded / forwardFrom` 到自我的其他设备（SELF_SYNC 副本）。
- 撤回沿用 `EVENT_KIND.MSG_RECALL=1030` 与 `recallTags`，无新事件号。

### 测试

- 新增 `src/tests/message-actions.test.ts`：5 条（2 分钟边界、重复撤回幂等、接收端替换、引用/转发元数据往返、删除单条）。
- `message-actions` + `chat-view-behavior` + `sync-merge` 共 22 条通过。

## 二、批次 2：圈子首帧 + 相册识码

| 条目 | 做了什么 | 验收 / 边界 |
| --- | --- | --- |
| CIRCLE-13 首帧封面 | 新建 `src/core/video-cover.ts`：隐藏 video（muted/playsinline/crossOrigin=anonymous）→ metadata 后 seek 0.1s → canvas 截帧 → JPEG（宽≤480，质量 0.7）；内存 Map + KV `video:covers:{hash}` 双层缓存；并发复用同一 Promise。`CircleView` 为每个视频异步取封面传给 `PostVideoCard.poster`。 | 本地视频卡出现首帧；外链 CORS/超时/加载失败统一返回空串，保留深色纯色块，不伪造封面、不阻断播放。 |
| ADD-14 相册导入二维码 | `FriendScanView` 新增“从相册选择”（44px 按钮）；`<input type=file accept=image/*>`；大图缩到长边 1280 后交给本地 `vendor/jsQR.esm.js`；成功走现有 `onCode(text)`，失败提示“这张图里没有二维码”并恢复取景。 | 设备登录码/好友名片码/无码图分别验证；重复选同一张可再次触发。 |

- 新增 `src/tests/video-cover.test.ts`：5 条通过。
- 未真机验证：iOS 相册、外链 CORS 实际表现需真机走查。

## 三、批次 3：分发文档

| 条目 | 文件 | 说明 |
| --- | --- | --- |
| DIST-18 | `TRADEMARK.md` | 名称/Logo 使用边界、非官方 fork 必须标注、禁止冒充/暗示背书/抢注；注明非法律意见。 |
| DIST-19 | `DISCLAIMER.md` | 第三方镜像/非官方分发风险、无担保、身份码与数据自持、合规责任。 |
| DIST-21 | `CHANGELOG.md`、`.github/release-template.md` | Keep a Changelog；补 0.6.0/0.6.1 + Unreleased；发布检查清单（版本/协议、tsc、test、build、wss 0、relay-seed、APK 校验、回滚）。 |
| DIST-24（部分） | `docs/发布流程-APK直发.md`、`scripts/apk-checksum.mjs` | APK 直发流程、命名、SHA256 公示模板、校验脚本；**不含签名 APK**（keystore 不在仓库）。 |

脚本验证：`node scripts/apk-checksum.mjs --help` 退出 0；无参数打印用法退出 0；临时文件验证大小/SHA256/JSON 正确且不改原文件。

## 四、批次 1.5：MSG-25 已读回执（仅设计）

- `docs/设计-MSG-25已读回执-20261214.md`：新增 `MSG_READ=1034`，会话密钥加密 `{convId, upTo, ts}`，单聊“已读/未读”、群聊“N 人已读”，本机 KV + SELF_SYNC，测试计划 6 条。
- **未写代码**：等 Lead 批准 1034 事件号后再做。

## 五、验证

- `npx vue-tsc --noEmit`：0 错误。
- `pnpm test`：全量 72 文件通过（最终数字见交付回报）。
- `npx vite build`：成功；`dist/assets/*.js` 中 `wss://` 命中 0。
- 改动文件（本轮新增）：
  - `src/views/ChatView.vue`、`src/core/chat.ts`、`src/core/events.ts`、`src/core/types.ts`、`src/core/sync.ts`
  - `src/core/video-cover.ts`、`src/views/FriendScanView.vue`、`src/views/CircleView.vue`
  - `src/tests/message-actions.test.ts`、`src/tests/video-cover.test.ts`
  - `TRADEMARK.md`、`DISCLAIMER.md`、`CHANGELOG.md`、`.github/release-template.md`、`docs/发布流程-APK直发.md`、`scripts/apk-checksum.mjs`、`docs/设计-MSG-25已读回执-20261214.md`

## 六、未完成 / 风险

1. **MSG-25 未实现**：等 1034 事件号批准。
2. **MSG-24 只删本机**：聊天协议没有墓碑事件，不谎称对端同步删除。
3. **转发/引用的跨设备副本**已透传；但撤回事件在旧客户端上会被忽略（旧端仍显示原文），升级后一致。
4. **真机未走查**：相册识码、外链封面 CORS、iOS 播放。
5. **批次 4/5 三端布局未开工**：下一轮按接活文档开始 `useLayout + PcShell/TabletShell`。
6. **未提交 git**：外部发布线改动仍在工作区，需 Lead 分开复核。

---

维护：codex · 2026-12-14
