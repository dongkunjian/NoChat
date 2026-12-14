# 交付 · 收尾批次（codex 代管 DSH 车道 + 剩余可代码收尾项）

> 时间：2026-12-14 19:20 ｜ 代码库：`F:\软件开发\NoChat.worktrees\integration`（dev）
> 基线：`604360b`（codex 三端布局）+ `25f7568`（DSH 遇见图片压缩/进度/重试）+ 功能总览 416 条。
> 本批把 DSH 未完成的 CIRCLE-29 / MEET-35 真分片，以及总览里可代码收尾的 MSG-25 / GRP-18 一并做完。

## 一、DSH 车道收尾

### 1. CIRCLE-29 视频号本地排序
- 新增 `src/core/video-feed-sort.ts::sortVideoFeed()`：
  - `latest`：发布时间倒序，同秒按 q 稳定排序；
  - `hot`：**本机点赞数**倒序，其次时间倒序，再按 q。
  - 纯本地函数，不请求服务端、不上传行为数据。
- `src/views/VideoFeedView.vue`：
  - 顶部加「最新 / 最热」分段按钮；
  - 排序偏好存本机 `getKV/setKV('video:feed-sort')`；
  - 切换排序重置滚动到第一条；点赞统计加载后重排（仅热榜）。
- 测试：`src/tests/video-sort.test.ts` 5 条（最新、最热、同值稳定、不修改输入、空列表）。

### 2. MEET-35 遇见图片真分片（方案 A）
- 事件号：`MEET_MEDIA_MANIFEST = 1065`、`MEET_MEDIA_CHUNK = 1066`（`src/core/types.ts`）。
- 参数：`MEET_IMAGE_MAX_BYTES = 10MiB`、`MEET_IMAGE_CHUNK_BYTES = 32KiB`、`MEET_MEDIA_TTL = 10min`；小图（≤512KiB）继续走单条 DM，老端兼容。
- 发送（`src/core/meet.ts`）：
  - 清单：`{v,cid,mime,size,width,height,chunkCount,chunkHashes,ts}`，逐片 SHA256 前 16 hex，`encryptFor(对方 xpub)` 后签名；
  - 分片：`{v,cid,seq,total,data}`，32KiB 明文片 base64 后 `encryptFor`，标签 `p=对方临时公钥 / q=cid / s=seq`；
  - 进度按已发片数报 `percent`；
  - 任一片失败：整批（清单+分片）进 outbox；`retryMeetMessage` 整批重投，接收端按 `cid/seq` 与清单 event id 去重。
- 接收：
  - `receiveMeetMediaManifest()`：验签 → p/q 校验 → 解密校验 → 建本机缓冲（重复清单保留已收片）；
  - `receiveMeetMediaChunk()`：验签/解密 → 逐片 SHA256 → 收齐后按 seq 重组、校验总字节 → 仅产出一条图片消息；
  - 缺片不收；`pruneExpired()` 10 分钟清缓冲；`endMeetChat/forgetMeetPerson` 连带清理。
- 分发：`src/stores/app.ts` 增加 1065/1066 分支；`MeetChatView.vue` 压缩预算提到 10MiB、显示发送百分比。
- 兼容：小图单 DM 路径与接收校验完全保留；超 10MiB 拒绝。
- 测试：`src/tests/meet-media.test.ts` 4 条（分片发送/重投整批后组装/收齐去重/缺片与过期清理）；`meet-image.test.ts` 更新为 >10MiB 拒绝。

## 二、其余可代码收尾项

### 3. MSG-25 已读回执
- 事件号：`MSG_READ = 1038`（**1034 已被 `SHARD_REQ` 占用**，按总览复核意见改号；1039 仍空）。
- 新增 `src/core/read-receipts.ts`：本机 kv `msg-read:<convId>` 按读者记录 `{upTo,msgTs,ts}`，`applyReadReceipt` 只接受更新的 msgTs（乱序/重复幂等）。
- `src/core/chat.ts`：
  - `sendReadReceipt(convId, upTo)`：单聊加密给对方 xpub、群聊用群钥匙；只回执收到的消息（单聊拒绝回执自己发的）；publish 1038；
  - `receiveReadReceipt(ev)`：验签 → 单聊联系人/群成员校验 → upTo 必须是本机会话真实存在的消息 → 写已读表；单聊只能回执我发出的消息；
  - `receiveEvent` 在“自己发的丢弃”前拦截 1038，不产生消息。
- `src/views/ChatView.vue`：
  - 打开会话/收到新消息时，前台自动回执最新一条对方消息；
  - 自己最后一条消息下方显示「已读/未读」；群聊显示「N 人已读」（排除自己）；
  - 收到 `nochat:read-receipt` 事件即时刷新。
- 未做：跨设备已读同步（SELF_SYNC 二次同步）未接；当前每台设备各自接收 1038，状态一致，但“我在 A 设备读了”不会主动推给同号 B 设备。
- 测试：`src/tests/read-receipts.test.ts` 5 条（单聊、乱序幂等、伪造/不存在 upTo、群聊 2 人、旧端忽略）。

### 4. GRP-18 群主可踢任何成员（裁决 8）
- `src/core/chat.ts::kickFromGroup`：通过 `getGroupRoles` 判断群主；群主可踢除自己外任何成员；普通成员仍只能踢自己邀请的人。
- `src/views/GroupMembersView.vue`、`src/views/GroupView.vue` 的 `canKick` 同步口径。
- 测试：`src/tests/group-kick.test.ts` 2 条（群主踢非自己邀请成员；普通成员不能踢群主/自己）。

## 三、验证（2026-12-14 19:20）

- `npx vue-tsc --noEmit`：0 错误
- `pnpm test`：**78 文件 / 564 条全绿**（基线 74 / 548 + 本批 16 条）
- `npx vite build`：成功
- `dist/assets/*.js` 的 `wss://`：0

## 四、仍未做（需要在总览里保留）

- ENG-03 / ENG-05：PC/平板其余 38 族布局（本批未铺）。
- CALL-28 多人通话、CIRCLE-28 加密分片流式播放、SEC-22 好友互备、SEC-23 读即中转、RELAY-18 互助转话站生产化：协议/多端/服务器级工程，需单独立项与真机验收。
- CIRCLE-30 / ENG-21：workbuddy 画布侧视频号 UI。
- 14 条真机验证项（通话/推送/打洞/iOS 旧机型/扫码相机）。
- 已裁决不做 / 待外部条件项保持原状态。

---
维护：codex · 2026-12-14
