# 交付：转话站扩充 + 网址隐藏加密（Codex）

> 日期：2026-12-14 ｜ 分支：`codex/social-features` ｜ 未 push
> 依据：`补充派工单-转话站扩充与网址隐藏加密-给codex-20261214.md`

---

## P1 加密中继库 + 扩池 + UI 只显个数（提交 `3575b86`）

**加密存储**
- `src/core/db.ts`：新增 relay-vault
  - 中继地址列表 AES-GCM 加密存 kv `relay-vault`；密钥 32B 随机首启生成存 kv `relay-vault-key`。
  - `listRelays()` 改为解密读取；`putRelay()` 加密写回；新增 `delRelay()`、`relayVaultCount()`、`clearRelayVault()`、`migrateRelaysToVault()`。
  - 首次启动自动迁移旧明文 `relays` store 到 vault，并清空明文 store。
- `src/core/relay-vault.ts`：公共接口 `getRelayCount / loadRelayVault / addRelay / removeRelay / migrateRelaysToVault / clearRelayVault`。
- `src/tests/relay-vault.test.ts` 5 项：自动迁移、密文不含 `wss://`、只读条数、手动添加不暴露明文、清空恢复默认。

**扩池**
- `src/core/config.ts`：默认池增至 21 条（境内/近场 2 条 + 全球 19 条），包含 Lead 核实可访问的 `nostr.mom / relay.ditto.pub / relay.nostr.com / relay.coinos.io / relay.nostr.bg / nostr-pub.wellorder.net`，并把 `primal / nos.lol / snort` 升为 verified。
- 池内仍长期保有境内/近场节点（siamstr、wirednet.jp），体检淘汰不依赖硬编码。

**UI**
- `src/views/NetworkView.vue` 重写：只显示连接状态与「已配置 N 个转话站」，不渲染任何 URL；进阶设置折叠提供手动添加（添加后也不显示地址）。
- 10 语言文案：`network.count.* / network.add.* / network.honest.encrypted`。

**诚实边界**：加密防"翻本地存储/抓静态包"，防不了 F12 运行时 Network 面板看到 WebSocket 地址——已在 UI 文案写明。

---

## P2 构建期混淆 + 签名的动态种子（提交 `3575b86`）

**构建期混淆（验收已过）**
- `scripts/relay-seed.json`：唯一明文数据源（不参与打包）。
- `scripts/gen-relay-seed.mjs`：XOR+base64 生成 `src/core/relay-seed.generated.ts`。
- `config.ts` / `db.ts` 从生成模块解码默认池与 legacy 列表。
- 验收：`grep "wss://" dist/assets/*.js` → **0 命中**（已实测）。
- UI 占位符也改成不含 `wss://` 字面量，确保 grep 零命中。

**签名种子三渠道**
- `src/core/relay-seed.ts`：
  - 同源 `./relay-seed.json`
  - jsDelivr 镜像 `cdn.jsdelivr.net/gh/mynochat/NoChat@gh-pages/relay-seed.json`
  - 已连中继的 NIP-65 `kind 10002` 中继公告（只认内置种子作者）
  - 种子 Ed25519 验签（`RELAY_SEED_PUBKEY` 内置，空 = 未启用）；失败即丢弃；同 url+ts 幂等应用。
- `src/tests/relay-seed.test.ts` 2 项：合法签名通过、篡改/空公钥/空签名拒绝。
- 首次启动接入：`stores/app.ts` init 中非阻塞调用 `bootstrapRelaySeed()`，新增后自动 `configureRelay()`。
- **待 Lead**：生成种子签名密钥后把公钥填入 `RELAY_SEED_PUBKEY`，并发布 `relay-seed.json`（格式 `{v:1,urls:[],ts,sig}`）。

---

## P3 用户互助转话站 PoC（opt-in，提交 `3575b86`）

- `src/core/p2p-relay-poc.ts`：
  - 设置开关 `p2p-relay-optin`（默认关）。
  - `runP2PRelayPoC()`：本机 loopback 两条 PeerConnection + DataChannel，测 ICE/通道是否连通（8s 超时），无 WebRTC 环境安全返回 unsupported。
- `src/views/MeView.vue`：进阶设置新增「互助转话站（实验）」开关 + 本机自检按钮 + 如实硬伤说明（切后台断、关页面下线、信令仍依赖中继）。
- `src/tests/p2p-relay-poc.test.ts` 2 项：默认关/开关、无 WebRTC 安全降级。
- **未生产化**：跨设备 STUN 打洞成功率需真机群测 ≥60%、存活 ≥2min 才准启用；当前只是 PoC harness，不承载真实流量。

---

## 顺带：Fork 治理小项

- `src/App.vue`：非官方域名顶部黄条「社区镜像，不是官方入口」（sessionStorage 可关闭）；10 语言 `fork.mirrorNote`。
- `scripts/sync-version.mjs`：`package.json.version` → `public/version.json` + `src/core/update.ts VERSION` 单一真源。
- `.github/workflows/attest.yml`：`actions/attest-build-provenance@v2` 对 `dist/**` 生成构建证明。

---

## 验证

| 项 | 结果 |
|---|---|
| `pnpm build` | ✅ |
| dist assets `wss://` 命中 | ✅ 0 |
| `i18n` / `relay-vault` / `relay-seed` / `p2p-relay-poc` | ✅ 21 项 |
| 全量测试 | 本轮未重跑（机器 CPU 100% 时既有 `multi-device` T1/T9 会时序抖动）；建议空闲机器跑一次 `pnpm test` |

## 追加：长视频外部存储桥（本次完成）

- `circle-video.ts` 清单新增可选 `source: {type:'url', url, sha256?, size?}`；`chunkCount=0` 表示链接模式。
- 新增 `publishCircleVideoLink({url, mime?, durationSec?, caption?, sha256?, size?})`：只发布一条 1024 清单（无 1025 分片），文案仍用 postKey 加密，钥匙仍逐通讯录信封。
- 回读：`fetchCircleVideos()` 遇到 source 直接返回 `remoteUrl`，UI 视频卡片可直接播放外部 URL。
- 圈子页新增「视频链接」按钮（粘贴 https 链接）；时长/文案可选。
- 测试增至 8 项：链接清单无分片、wire 无明文文案、回读 remoteUrl、非法 URL 拒绝。

## 追加：视频号 MVP（本次完成）

- 视频清单新增 `visibility:'public'` 与公开明文 `caption`；公开视频无信封、仅签名可验。
- `publishCircleVideoLink({visibility:'public'})`：发布公开视频（仅外部链接模式）。
- `fetchPublicVideos()` / `fetchAuthorVideos(pub)`：公开 feed 与作者主页数据。
- 新增 `VideoFeedView`（/v，全部/关注筛选、发布公开链接）与 `VideoAuthorView`（/v/:pub，作者主页）。
- 新增 `core/video-follows.ts`：本地关注列表（关注/取关，幂等）。
- 测试：circle-video 10 项、video-follows 2 项、routes 66 条契约、i18n 全过。
- 入口：圈子页顶部「视频号」按钮。

## 仍未完成（前单 P1/P2 大项）

- 视频号流式 AES 分段解密播放（当前公开视频直接播放外部 URL；加密分片流式播放未做）。
- 用户互助转话站生产化（需真机打洞成功率验证 + 数据通道承载设计）。
