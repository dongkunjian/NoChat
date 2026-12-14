# 交付 · 未开始 5 项代码收尾（codex + 4 路并行）

> 时间：2026-12-14 20:30 ｜ 基线：`6faaac7` ｜ 全部为 `impl`（本地 dev 已实现，未部署）

## 一、CALL-28 多人通话（mesh 2–4 人）
- `src/core/call-group.ts`：每远端一个 RTCPeerConnection、localStream/remoteStreams Map、join/leave、逐对 offer/answer/ICE、30s 超时清理、最多 4 人；复用 `CALL_SIGNAL(1050)`，payload 带 groupId/from/to/kind，仍 `encryptFor` 对方 xpub。
- `src/views/CallView.vue`：convId 命中群记录时进群通话网格（语音/视频、群名人数、计时、静音/挂断）；非群会话走原 1:1。
- `src/views/ChatDetailView.vue`：群聊详情的通话按钮改为进入 `/call/<groupId>`。
- 测试：`src/tests/call-group.test.ts` 16 条。
- 边界：仅单测，未真机；群来电浮层未接，成员需进入 `/call/<groupId>`。

## 二、CIRCLE-28 加密分片流式播放
- `src/core/circle-video-stream.ts`：`canMseStream` / `streamCircleVideo`（1024 清单验签、解 postKey、1025 分片顺序取件、SHA256、解密、进度、缺片重试、取消、回退信号）。
- `src/components/MseVideoPlayer.vue`：SourceBuffer 顺序追加，失败/超时/无画面 emit fallback。
- `src/components/VideoPlayerFull.vue`：新增可选 `stream`，MSE 可用优先流式，否则回退原 `src`。
- `src/core/circle-video.ts` + `CircleView.vue`：`streamMode` 只拿清单；`canMseStream()` 为真才开，播放时传 stream。无 MSE（iPhone PWA）走原全量 Blob。
- 测试：`src/tests/circle-video-stream.test.ts` 9 条。
- 边界：未真机/浏览器 MSE 实测；非流式 MP4 可能 watchdog 10s 后回退。

## 三、SEC-22 好友互备 guardian
- `src/core/guardian.ts`：RS(5,8) 切片 + 逐片 SHA256 + 签名清单；加密分发给 5–8 个好友；取回并发 ≤4、8s 超时、重试 2 次、收够 5 片重建并校验总 hash；被委托侧验签/验清单/验片哈希后落 kv；TTL 清理只动 guardian kv。
- 测试：`src/tests/guardian.test.ts` 6 条。
- 边界：未接 UI/启动清理/真实中继；好友离线无信箱兜底；配额/限速未做。

## 四、SEC-23 读即中转状态机
- `src/core/d5-relay.ts`：`unseen→fetching→cached→serving→expired/evicted/failed`；200MiB 配额 LRU、单条 ≤160KiB、TTL、20 次/分钟节点限速；SHARD_REQ 仅对 audience 命中者返回 SHARD_RES+SHARD 载荷；坏 hash 不落库；并发取件去重。
- 测试：`src/tests/d5-relay.test.ts` 13 条。
- 边界：未接 relay.publish/订阅收包；缓存与限速仅内存；端到端未验。

## 五、RELAY-18 互助转话站生产化前置
- `src/core/p2p-relay-production.ts`：就绪门禁（真机成功率 ≥60%、存活 ≥120s、设备 ≥2）；默认关；硬伤常量；自检结果落库；`evaluateP2PRelayReadiness` 纯函数。
- `src/views/NetworkView.vue`：互助转话站卡片（状态、开关、硬伤、 本机自检、真机记录）。
- 测试：`src/tests/p2p-relay-production.test.ts` 7 条。
- 边界：真机群测未达标前不承载真实流量。

## 六、验证

- `npx vue-tsc --noEmit`：0 错误（含工作区他人未提交改动）
- 目标测试 8 文件 / 100 条全绿（含回归 circle-video/video-ui/layout）
- 新增单测合计 51 条（16+9+6+13+7）
- 未跑全量：工作区有他人未提交的 i18n/IdentityView/router/InstallView 改动，避免误判/覆盖。

## 七、总览
416 条：已上线 380 / 已实现未上线 12 / 正在做 0 / 未开始 0 / 待真机验证 14 / 已裁决不做 6 / 待外部条件 4。
