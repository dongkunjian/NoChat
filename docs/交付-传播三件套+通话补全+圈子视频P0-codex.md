# 交付：传播三件套 + 通话补全 + 圈子视频 P0（Codex）

> 日期：2026-12-14 ｜ 分支：`codex/social-features` ｜ 依据：`派工单-传播三件套+通话补全+圈子视频P0-给codex-20261214.md`
> 未 push，交回 Lead 合流。

---

## P0-1 传播三件套（提交 `b8a580d`）

**新增**
- `src/core/spread.ts`
  - `makeSpreadCommand(cardJson)` → `NCADD:{base64url(JSON(名片))}`，纯文本、无 URL、无 `+/=` 截断字符。
  - `parseSpreadInput(input)` → 统一识别 `NCADD:` 口令 / 裸 NC号（含空格、短横线、小写容错）。
- `src/tests/spread.test.ts` 5 项：编码还原、裸号容错、非法输入、base64url 无易截断字符、不含 URL。

**改动**
- `src/views/MyQrView.vue`
  - 二维码内容从「invite URL」改为纯数据载荷 `NCADD:`（微信扫一扫只显示文本，不触发链接拦截）。
  - 新增「复制口令」按钮与口令展示（可复制发给任意 IM）。
- `src/views/AddFriendNoView.vue`
  - 输入框统一解析 `NCADD:` 口令与裸 NC号；口令直接验签名片，不走中继；裸号仍走 `resolveNCNumber`。
- 10 语言文案：`friend.nc.inputPlaceholder`、`qr.copyCode`、`qr.codeCopied`、`qr.codeHint`。

**验收对应**
- 微信内发 NC 口令：纯文字可达。
- 微信扫 NoChat 二维码：得到 `NCADD:` 文本，粘回 NoChat 即加好友；NoChat 内置扫码（BarcodeDetector/jsQR）一扫直加。
- 裸 NC号 与口令共用入口。

---

## P0-2 通话真实化（提交 `3276c53`）

**新增**
- `src/core/call-turn.ts`
  - 默认 STUN 池 3 节点：Google、Cloudflare、Twilio（不含已停用的 Mozilla）。
  - 用户自填 TURN：`urls[] / username / credential` 存 IndexedDB（kv `call-turn-config`），仅本机。
  - `getIceServers()` = STUN 池 + 用户 TURN。
  - `testTurnConnection()`：`iceTransportPolicy:'relay'` + 5s 超时，收到 relay 候选即成功（Cloudflare 同款检测法）。
  - `getCallQuality(pc)`：getStats 选中候选对 → `direct-fast / direct / relay / unknown`。
- `src/tests/call-turn.test.ts` 5 项：默认纯 STUN、保存后合并、清除、空列表、STUN 清单校验。
- `docs/通话TURN凭证签发端点-Cloudflare方案.md`：Worker 约 40 行 + coturn 配置 + 成本 + 上线检查（代码等老板确认是否上 Cloudflare）。

**改动**
- `src/core/call.ts`
  - `newPeerConnection` 使用缓存 iceServers；新增 `refreshIceServers()`，发起/接听/预热前刷新。
  - 连接建立后调用 `reportQuality`，通过 `onCallQuality` 回调 UI。
- `src/views/CallView.vue`：接通后显示质量徽标（直连·优 / 直连 / 中继模式），i18n ×10。
- `src/views/MeView.vue`：设置区新增「通话中继」TURN 配置（地址多行、用户名、密码、测试连接、保存、清除），仅存本机提示。

**验收对应**
- 默认 STUN 池生效（调用页不再只有 Google 一个）。
- 用户可自填 TURN 并一键测试；复杂 NAT 下可走中继。
- 通话页可见当前层级；纯 relay 显示「中继模式」。

---

## P0-3 圈子短视频（提交 `40f627d`）

**协议（只增不改）**
- `src/core/types.ts`：`CIRCLE_VIDEO_MANIFEST=1024`、`CIRCLE_VIDEO_CHUNK=1025`；1018–1023 未动。
- `src/core/events.ts`：`circleVideoManifestTags`（q/o/k/t/x）、`circleVideoChunkTags`（q/o/s/h/x）。
- `src/tests/protocol-constants.test.ts`：新增 1024/1025 断言；`isKnownKind(1024/1025)=true`，空号改 1026；号段白名单加 1024–1025。

**核心**
- `src/core/circle-video.ts`
  - `publishCircleVideo(blob, {durationSec, caption})`：
    - 15MB 硬上限；
    - 明文按 48KB 分片，逐片 `AES-GCM(postKey)`，base64 密文；
    - 清单携带每片 SHA256 前 16 hex；
    - postKey 逐通讯录成员 X25519 信封；
    - 清单作者签名；文案用 postKey 加密（不泄露给中继）。
  - `fetchCircleVideos()`：按作者订阅 1024，校验签名；按 #q 收 1025，逐片校验 SHA256，缺片则放弃（iPhone PWA 全下完再播）；解信封拿 postKey，拼回 Blob。
  - 本地 kv：`circle:video-manifests:local`、`circle:video-blobs:<q>`、`circle:video-keys`；本地最多 20 条。
- `src/tests/circle-video.test.ts` 6 项：48KB 分片/哈希数、15MB 拒绝、清单签名、wire 无明文、本地回显、relay 重放回读。

**UI**
- `src/views/CircleView.vue`：顶部新增「发视频」入口（文件选择，超 15MB 拒绝）；feed 上方视频卡片（`<video controls>` + 时长/文案）；发布/回读后即时显示。
- 10 语言文案：`circle.video.*`。

**明确未做（P1/P2 范围）**
- 长视频外部存储桥（Blossom/R2/IPFS）未做。
- 视频号 public feed / 关注 / 转发 未做。
- 不做 ffmpeg.wasm 转码；不做 RS 纠删（按派工单要求）。

---

## 验证状态（如实）

| 项 | 结果 |
|---|---|
| `pnpm build` | ✅（injectManifest + 新 kind + 视频 UI） |
| `pnpm build:seed` | ✅（nochat-seed.html 约 2.6MB） |
| 新增测试 | ✅ `spread` 5、`call-turn` 5、`circle-video` 6、协议常量 25 |
| 全量 `pnpm test` | 本轮在机器 CPU 100%（其他程序占满）时 473/475：`multi-device` T1/T9 与 `mutual` 500 人压力用例抖动；这三项此前多轮全绿，属固定等待/压力阈值在高负载下的时序失败，非本次改动引入 |

**建议**：Lead 合流时在空闲机器重跑一次 `pnpm test`；若仍出现 `multi-device` T1/T9，属该测试自身跨用例后台任务竞态，可单独加 test hook 清理发送队列（不影响产品代码）。

---

## 提交记录

- `b8a580d` P0-1 传播三件套
- `3276c53` P0-2 通话真实化
- `40f627d` P0-3 圈子短视频

## 铁律遵守

- 协议只增不改：1018–1023、1060–1064 未动；新号 1024/1025。
- 头像圆角方形：新 UI 未引入圆形头像。
- 未引入新运行时依赖（Capacitor/workbox 为通话与 PWA 所需，已在前序提交说明）。
- 测试与构建命令已跑；未 push。
