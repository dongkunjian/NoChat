# 交付 · 遇见图片（MEET-35）· DSH 车道

> 车道：DSH ｜ 代码库：`F:\软件开发\NoChat.worktrees\integration`（dev）
> 起点基线：`62daa7f`；交付时最新 commit：`604360b`（codex 三端布局壳，非本车道改动）
> 时间：2026-12-14 18:20 ｜ 关联日志：`agent-brain\knowledge\NoChat-接力日志-dsh.md`

---

## 0. 一句话结论

**真分片（跨事件切图）必须改协议，按双线规则只交方案、没动协议**；本轮落地的是 MEET-35 验收里**不需要协议**的那一半——本地按预算自适应压缩 + 投递进度 + 失败重试（可跨刷新、可重投同一事件）。分片方案见 §2，等 Lead/老板批。

---

## 1. 现状链路（读代码结论）

| 环节 | 位置 | 现状 |
| --- | --- | --- |
| 选图 | `src/views/MeetChatView.vue` `onImage()` | `<input type=file accept="image/*">` |
| 压缩 | `src/core/image.ts` `compressImage(file)` | 固定最大边 960 / JPEG 0.68，一步到位 |
| 发送 | `src/core/meet.ts` `sendMeetMessage()` | **单条 `EVENT_KIND.DM(1001)`**：`content = encryptFor(对方xpub, {v:'1',from,type:'image',media:{mime,dataUrl},text,ts})`，`relay.publish()` 一次布尔返回 |
| 限制 | 同上 | `dataUrl.length > 3MiB` 直接 `return null`（发送/接收同值） |
| 接收 | `receiveMeetMessage()` | 整包校验 mime 前缀 + ≤3MiB，直接进 kv `meet-chats:<tempPub>`，按 `ev.id` 去重 |

**全仓没有「图片分片管道」**：现有分片只有圈子视频（`CIRCLE_VIDEO_MANIFEST=1024` + `CIRCLE_VIDEO_CHUNK=1025`，48KB/片、逐片 SHA256、postKey 对称加密 + 逐人信封）和圈子 RS(5,8) 碎片（`CIRCLE_CHUNK=1019`，片 ≤32KiB、单帖明文 ≤160KiB）。遇见是「一条事件塞整张图」→ 超限直接拒、失败只能整条重来、无任何进度。

---

## 2. 为什么真分片要改协议（停手点，未动代码）

两条路都越过「不改协议」红线：

**方案 A（推荐）· 新事件号**
- `1065 MEET_MEDIA_MANIFEST`：`{v:'1', cid, mime, size, width, height, chunkCount, chunkHashes[], ts, sig}`，临时身份签名；标签 `p=对方临时公钥`、`v=1`。
- `1066 MEET_MEDIA_CHUNK`：`{v:'1', cid, seq, total, data}`，`encryptFor(对方 xpub, …)`；标签 `p=对方临时公钥`、`c=cid`、`n=seq`。
- 片大小建议 32KiB（与 RS 片一致，中继友好）；逐片 SHA256 前 16 hex 进清单，收齐后整图校验。

**方案 B（不动 kind）· 复用 1001 的 payload v2 信封**
- `{v:'2', cid, seq, total, chunk}` 走 `EVENT_KIND.DM`；接收端加重组状态机。
- 好处：不加事件号；代价：改了 wire 语义，老端会当成非法 payload 丢弃（`v!=='1'` 直接 return），兼容面要单独评估。

**两案共同待办（都要写测试）**
1. 接收端重组缓冲：kv `meet-media:<cid>`，乱序/缺片/重复片处理，超时（建议 10 分钟）清理。
2. 进度口径：已发片数 / 总片数（现在只有「压缩 %」和「已投递/失败」）。
3. 上限重定：分片后单图上限是否从 3MiB 提到 10MiB（要同时改发送与接收口径）。
4. 生命周期：会话结束/遗忘/7 天清理要连带清 `meet-media:*` 与 outbox。

> 按 `NoChat-接力棒.md` §0.1 规则 3 与老板本轮话术：**以上只交方案，等批**。

---

## 3. 本轮实际改了什么（不需要协议的部分）

### 3.1 `src/core/image.ts`
- 新增 `compressImageToBudget(file, {maxEdge=1280, minEdge=480, quality=0.72, budgetBytes, onProgress})`
  - 阶梯：边 1280→1024→800→640→480，最小边再试 0.6 / 0.5 质量；**命中预算即停**（最多 7 档）。
  - 返回 `{dataUrl, mime, bytes, width, height, attempts, overBudget}`；压到最后一档仍超预算 → `overBudget=true`，由调用方拒绝并提示。
  - 无 DOM / 解码失败时原样返回（不让消息发不出去）。
- 新增纯函数 `compressLadder(maxEdge, minEdge, quality)`、`dataUrlBytes(dataUrl)`（base64 解码字节数，不真解码）。
- **`compressImage` 签名、默认值、失败兜底全部保持不变** → `ChatView.vue`（codex 车道）零改动、零影响。

### 3.2 `src/core/meet.ts`
- 新常量：`MEET_IMAGE_EVENT_MAX_BYTES = 3MiB`（**原值不变**，发送/接收同值，注释写明「改它等于改协议」）、`MEET_IMAGE_TARGET_BYTES = 512KiB`（发送端压缩预算）、`MEET_OUTBOX_KEY`、`MEET_OUTBOX_MAX = 20`。
- `sendMeetMessage(tempPub, text, opts)`：`opts` 扩为 `MeetSendOptions`（`type/media/onProgress`，旧调用方式完全兼容），投递阶段报 `{phase:'upload'|'done', percent}`；失败把**已签名事件**存进本机 outbox。
- 新增 `retryMeetMessage(tempPub, msgId, {onProgress})` → `'sent' | 'failed' | 'missing'`：取回同一份 `WireEvent` 原样重发，**event id 不变**，接收端按 id 去重 → 即使上次其实已到达也不会多气泡。
- 新增 `listMeetOutbox()`；`pruneExpired()` 顺带清过期/会话已删的 outbox；`endMeetChat()` / `forgetMeetPerson()` 清该人的 outbox。
- 接收侧逻辑零改动（只把 3MiB 字面量换成同名常量）。

### 3.3 `src/views/MeetChatView.vue`
- 发图：`compressImageToBudget(..., budgetBytes: 512KiB)` → 进度条显示「压缩中 x%」→「发送中…」。
- 压不动：直接提示「图片太大，压到最小仍超过上限」，不再发出去必然失败的大包。
- 失败气泡：`时间 · 失败 [重试]`，点击调 `retryMeetMessage`，成功后刷新会话并提示「已重新发送」。

### 3.4 `src/tests/meet-image.test.ts`（新增 11 条）
`dataUrlBytes` 补位算术 / `compressLadder` 单调性与降质量位置 / 预算常量口径 / 成功进度 `upload→done` 且不留队列 / 失败入队 + 重投同一 event id + 状态回 sent + 队列清空 / 重投再失败 attempts 累加 / 别人的 id 与不存在 id 一律 `missing` / 文本消息同样入队 / 超 3MiB 与非法 dataUrl 照旧拒绝 / 结束对话清 outbox / 接收端解密入库 + 按 id 去重 / 无临时身份不发送不入队。

---

## 4. 为什么这样设计是安全的

1. **wire 一个字节没变**：事件仍是 `EVENT_KIND.DM(1001)` + `{v:'1'}` payload，没有新 kind、没有新 tag、没有新字段。
2. **重投幂等**：复用同一份已签名事件，接收端 `chat.messages.some(m => m.id === ev.id)` 天然去重。
3. **outbox 只在本机**：kv 存储，不上行、不同步、不参与协议；跟会话 TTL 走，最多 20 条，结束/遗忘即清。
4. **不泄露**：压缩纯本地；测试断言 outbox 与 wire 的 `content` 都不含 `data:image` 明文。
5. **不动别人的文件**：`App.vue`/`router.ts`/`theme.css`/`layouts/`/`useLayout.ts`/`ChatView.vue`/`CircleView.vue`/`stores/app.ts`/`i18n` 全部未改（新文案按规则中文直写，不加 i18n key）。

---

## 5. 验收怎么点（手工）

1. 两个浏览器（或两部手机）互加遇见临时对话。
2. 发一张 3–5MB 的原图：应看到「压缩中 x%」→「发送中…」→ 对方收到图片（压缩后）。
3. 断网（或关掉中继）再发图：气泡显示「失败 · 重试」；恢复网络点「重试」→ 变「已发送」，对方**只收到一张**。
4. 发一张极端大图（压到 480/0.5 仍 >512KiB，例如超高噪点图）：提示「图片太大」，不产生失败气泡。
5. 刷新页面后重试仍可用（outbox 落 kv）；「结束对话」后该人不再有可重试记录。

---

## 6. 没做什么 / 风险

- **分片（跨事件）未做**：等批 §2 的方案（推荐 A：1065/1066）。
- **无自动重试**：只在用户点「重试」时重投。自动补发需要「重连钩子 + 队列泵」，可后续在 meet 内做（chat.ts 有现成 `RETRY_DELAYS` 思路可借）。
- **进度不含上传字节**：单事件投递只有「发出/未发出」两态，进度条在发送阶段是「进行中」而非真实百分比；真实分片进度要等 §2 落地。
- **压缩是固定档位**，不是二分搜索：优先「够小就停」，不追求画质最优。
- **真机项未测**：iOS PWA 上 5MB 原图的解码/压缩耗时（未上真机）。

---

## 7. 验证结果（本机实跑）

| 命令 | 结果 |
| --- | --- |
| `npx vue-tsc --noEmit` | **0 错误** |
| `npx vitest run` | **74 文件 / 548 条全绿**（基线 72/506 + codex 布局 31 + 本单 11） |
| `npx vite build` | 成功（含 PWA injectManifest） |
| `dist/assets/*.js` 里 `wss://` | **0** |

---

## 8. 待批（给 Lead / 老板）

1. MEET-35 分片走 **A（新事件号 1065/1066）** 还是 **B（1001 payload v2）**？**推荐 A**（语义干净、老端忽略未知 kind 不会误判）。
2. 若批 A：片大小取 **32KiB**（与 RS 片一致）还是 48KiB（与视频片一致）？**推荐 32KiB**。
3. 分片后单图上限是否从 3MiB 提到 **10MiB**？
4. 另：`CIRCLE-29`（视频号本地排序）仍等「允许本地排序、不做服务端推荐」的确认，本单未动。
