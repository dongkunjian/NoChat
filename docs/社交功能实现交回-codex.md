# 社交功能实现交回（Codex）

> 分支：`codex/social-features`  
> 基线：`b40101f`（dev）  
> 日期：2026-12-14  
> 状态：阶段 1 / 阶段 2 / 阶段 3（含 v1.1 增量）已实现并本地验证；**未 push**。

---

## 一、事件编号（按派工单裁决，未使用 1018–1022）

| 常量 | 值 | 用途 |
|---|---:|---|
| `INTRO` | 1060 | 好友介绍 |
| `AREA_CARD` | 1061 | 遇见区域名片（公开签名，`a`=区县） |
| `AREA_REVOKE` | 1062 | 名片下架 |
| `HELLO` | 1063 | 遇见打招呼（加密给临时身份） |
| `HELLO_REPLY` | 1064 | 回应招呼 / 交换真实名片（加好友） |

- `src/core/types.ts` 原有 `CIRCLE_POST=1018 … CIRCLE_FETCH=1023` 一个未动。
- `src/tests/protocol-constants.test.ts` 已补 1060–1064 五条断言，并把 1060–1064 加入“已登记号段”白名单；旧断言全部保留。
- `PROTOCOL_VERSION` 仍为 `'1'`，未新增依赖、未动 IndexedDB schema。

---

## 二、阶段 1：共同好友

**核心**
- `core/crypto.ts`：新增 `deriveSharedKey`（X25519，noble 回退，兼容老 iOS）。
- `core/mutual.ts`：`buildDigest / matchDigest / newNonce / consumeNonce / saveMutualPubkeys / loadMutualPubkeys / clearMutualPubkeys`；HMAC-SHA256 前 8 字节指纹，500 人截断，通讯录明文不出本机。
- `core/friend-request.ts`：`HandshakePayload` 增加可选 `digest/nonce`；请求与通过两个方向都带指纹；失败静默降级。

**页面**
- `RequestsView`：请求卡共同好友标签条、点击进列表。
- `ContactsView` / `FriendProfileView`：详情共同好友区块（最多 3 个头像 + 查看全部）。
- `ChatView`：顶栏下 28px 浅灰共同好友细条。
- 新增 `MutualView.vue`，路由 `/mutual/:pubkey`。

**测试**
- `mutual.test.ts` 7 项：双向命中 C、非共同好友不出现、换 nonce 失效、500 人 8000 字符 <9KB、老请求无 digest 不崩、wire 无通讯录明文、忽略请求清理缓存。

---

## 三、阶段 2：好友介绍

**核心**
- `core/intro.ts`：`sendIntro / receiveIntro / listIntros / removeIntro / clearIntros`；介绍人必须同时认识双方；介绍人与被介绍人名片都验签；收件箱最多 50 张；note 截断 60 字；介绍卡不进消息表。
- 新增 `markIntroHelloSent / hasIntroHelloSent`，用于“已打过招呼”状态。

**页面**
- 新增 `IntroduceView.vue`（`/introduce/:pubkey`）：通讯录多选、过滤被介绍人本人、60 字留言、未选提示。
- 新增 `IntroView.vue`（v1.1 改为 `/intro/:id`）：介绍人/被介绍人双名片、介绍语、打招呼 / 已打招呼 / 已是好友去聊天 / 先不理。
- 新增 `HelloView.vue`（`/hello/:pubkey`）：v1.1 双模式（`from=intro` 走好友请求；`from=meet` 走 HELLO）；共同兴趣提示与建议开场白。
- `RequestsView`：双 Tab“好友请求 / 介绍”，未读数字、介绍蓝点、已是好友提示、清空二次确认。
- 联系人详情启用“介绍给朋友”入口。

**测试**
- `intro.test.ts` 10 项（含外部补充的 50 上限/截断/老版本兼容等）。
- `ui-introduce.test.ts` 2 项：自己不出现在选人列表、选中后调用发送。
- 说明：50 张压力用例因每轮重新生成签名名片/加密，在本机耗时约 4–7 秒；保留全部断言，仅将该用例超时设为 15 秒，避免并行全量测试误超时。

---

## 四、阶段 3：遇见 + v1.1 增量

### 4.1 核心（C8）

新增 `core/meet.ts`、`core/meet-regions.ts`：

- 临时身份：独立 Ed25519 + X25519，随机种子，存 `kv['meet-identity']`，不进恢复码、不跨设备。
- 区域：用户从预设省/市/区下拉选择，存 `kv['meet-area']`；不调用 `navigator.geolocation`，不存坐标。
- 名片：临时身份签名公开名片，事件 `AREA_CARD` 带 `a=区县`；24h 到期；下架广播 `AREA_REVOKE`。
- 招呼：`HELLO` 加密给对方临时 `xpub`，只进 `kv['meet-hellos']`，绝不调用 `chat.receiveEvent`。
- 临时对话：`kv['meet-chats:<tempPub>']`，最后一条消息起 7 天；名片过期/下架不影响已有对话。
- 加好友：`HELLO_REPLY` 携带真实签名名片，接收方进入普通“新的朋友”收件箱；之后走现有通过流程。
- 生命周期：`pruneExpired` 先清过期名片缓存与 7 天对话，再按“有未处理招呼或进行中对话则保留临时身份”决定是否清身份；保留已下架/已过期名片记录用于三态展示。
- 未读：`getMeetBadge`（新招呼 + 临时对话未读）；`markHellosSeen`、`markChatSeen`、`markHelloSent`。
- 本地忽略：`meet-muted`；忽略招呼、名片页“不再看到此人”都会进入本地忽略，不承诺对方看不到我。

### 4.2 中继与 store（C7）

- `relay.configure(myPub, relays, authors, areas, extraRecipients)`：
  - `#p` 同时订阅真实身份 + 临时身份；
  - 新增 `kinds:[1061,1062]` + `#a: areas` 区域订阅；
  - 不改 relay 主流程，不动协议。
- `stores/app.ts`：
  - 新增遇见状态/名片缓存/招呼/对话/角标 refs 与动作；
  - `startListening` 增加 1061/1062/1063/1064 与临时 DM 分支；
  - 四类未读：请求、介绍、招呼、临时消息；进入列表即已读；
  - 前台顶部横幅 + 后台系统通知，按类型跳转；目标已删除时回列表并 toast；
  - 通知文案全部走 i18n（10 语言）。

### 4.3 页面（C1–C6、C9–C11）

新增：
- `MeetProfileView.vue`（`/meet/u/:tempPub`，E-G）：96 大头像、化名、市·区+剩余时间、一句话、标签、共同兴趣、隐私小字；正常/已招呼/继续聊/过期/下架/断网/骨架 7 态；右上“···”可“不再看到此人”；只读本地缓存。
- `MeetSetupView.vue`（`/meet/setup`）：三级区域下拉、化名/头像/一句话/最多 5 标签、隐私说明弹窗、上线/更新/下架/关闭、到期黄条、进行中对话数、右上收件箱角标。
- `MeetSquareView.vue`（`/meet`）：区域条、首次提示（`meet-tip-profile`）、48 头像、头像/文字区进名片、右侧快捷打招呼、收件箱+角标+刷新、下拉刷新、返回保留 scrollTop。
- `MeetHelloView.vue`（`/meet/hellos`）：“正在聊 / 新招呼”两段、未读蓝点、头像进名片、回一句/加好友/忽略。
- `MeetChatView.vue`（`/meet/chat/:id`）：28 头像+化名可点、橙色 7 天提示、名片过期/下架灰条、文字消息、加好友/结束对话/不再看到此人。
- `MeetProfileView` 等三个头像入口均已接通：广场卡片、收件箱头像、临时对话顶栏。
- `MeView`：遇见入口五种副标题、未读蓝角标；底部 Tab 无角标。
- 消息首页仅“无任何会话”空态显示“去遇见看看”。

路由新增/调整：
- `/meet/setup`、`/meet`、`/meet/hellos`、`/meet/chat/:id`、`/meet/u/:tempPub`
- `/intro` → `/intro/:id`
- `/meet` 守卫：未设置 → 设置页；已设置但未上线/到期/下架 → 设置页；已上线 → 广场。
- 路由总数 64 条，`routes.test.ts` 契约同步。

### 4.4 本地 kv 键

| 键 | 内容 |
|---|---|
| `meet-identity` | 临时密钥对 |
| `meet-area` | 用户手选区县串 |
| `meet-card` | 我的名片（含 revoked/closed） |
| `meet-cards` | 他人在广场/招呼中出现过的名片缓存 |
| `meet-hellos` | 招呼收件箱 |
| `meet-chats:<tempPub>` | 临时对话与未读数 |
| `meet-sent` | 已打招呼记录 |
| `meet-muted` | 本地忽略名单 |
| `meet-tip-profile` | 广场首次提示已读 |
| `meet-privacy-seen` | 隐私说明已读 |
| `seen-requests-at` / `seen-intros-at` / `intros-read` | 请求/介绍未读与介绍蓝点 |
| `intro-hello-sent` | 介绍招呼已发出 |

---

### 4.5 全球区域预设（v1.1 追加）

- `regions-cn.ts`：中国 31 省全量省/市/区（数据源 pca-code，约 55KB）。
- `regions-world.ts`：223 个国家 + 一级行政区 + 每州最多 12 个代表城市（数据源 countries-states-cities-database，约 561KB）。
- 三级下拉统一为「国家/省份 → 城市/州 → 区/城市」；中国走省市区，海外走国家/州/城市。
- 名片信息行只显示后两级（市 · 区 / 州 · 城市）；区域串不带街道、不带坐标。
- 新增测试 `meet-regions.test.ts` 4 项：中国三级可达、海外主要国家可达、区域串不含街道/坐标、第一级下拉去重排序。
- 打包影响：主包新增 `meet-regions` 独立 chunk（609KB / gzip 241KB），仅在进入遇见模块时加载；离线种子从约 2008KB 增至 2610KB。

---

## 五、验证结果

在 `F:\软件开发\NoChat.worktrees\social-features` 执行：

```
pnpm build        ✅
pnpm build:seed   ✅（生成 nochat-seed.html，约 2008 KB）
pnpm test         ✅ 60 个测试文件 / 450 项全部通过
```

新增/重点测试：
- `mutual.test.ts` 7 项
- `intro.test.ts` 10 项
- `ui-introduce.test.ts` 2 项
- `meet.test.ts` 9 项（不读 GPS、名片到期广场移除但对话可继续、7 天清理、临时身份保留/清除、未同意不能发消息、重复招呼只一次、招呼不进消息表、字段白名单、加好友交换真实名片）
- `ui-meet-profile.test.ts` 7 项（E-G 七态 + 字段白名单）
- `protocol-constants.test.ts` 1060–1064 断言
- `routes.test.ts` 64 条契约
- `meet-regions.test.ts` 4 项（全球区域预设）
- `i18n.test.ts` 10 语言 key/占位符/术语/布局全部通过

---

## 六、已知取舍 / 未完成项

1. **遇见临时对话目前只支持文字**：E-F 写“文字 + 表情 + 图片（同现有聊天）”。当前实现了文字收发与加密隔离，未把表情面板、图片/语音媒体接进 `meet-chats`。这是明确的功能缺口，不建议当作已完成。
2. **海外城市是“代表城市”而非穷举**：数据源不含人口字段，每州按字母序保留前 12 个城市；州级中文名来自数据源翻译。中国是省/市/区全量。若要海外按人口 Top N 或全量城市，需换带人口的数据源再生成一次。
3. **加好友是 v1.1 扩展实现**：通过 `HELLO_REPLY` 携带真实签名名片进入普通好友请求收件箱，不是自动互加；对方仍需在“新的朋友”通过。符合“加好友后交换真实名片”，但真实双端中继联调尚未做。
4. **WorkBuddy 图 14/09/11/12/15/16/17/08 未到**：页面按规格 + 现有 `theme.css` token 实现，未做效果图级像素对齐；图到后可能只需视觉微调。
5. **仅完成单元/组件/构建验证**，未做真实设备 + 中继的端到端手工走查；派工单要求的 10 条手动走查需 Lead 在合流环境执行。
6. 介绍 50 张压力用例超时放宽到 15 秒（断言未改），原因是测试自身每轮重新签名/加密；生产路径未改。
7. **未 push**；worktree 内改动与提交均留在 `codex/social-features`，交回 Lead 合流。

---

## 七、提交记录（本地）

- `1d1aa85` 阶段 1 共同好友
- `b7341a7` 阶段 1 收口（ECDH 指纹 + MutualView + 10 语言 + Contact 类型收口）
- `2428ef2` 阶段 2 好友介绍（INTRO=1060 + 三页 + 双 Tab）
- `a41fd3a` 阶段 2 测试 10 条
- 阶段 3 / v1.1：见本次提交（接在 `a41fd3a` 之后）
