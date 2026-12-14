# NoChat PWA 消息通知 · 调研与解决方案

> 日期：2026-12-14 ｜ 调研人：Codex  
> 问题：NoChat 是浏览器 PWA，不经应用商店。用户在后台/锁屏/杀页面时，收到文字、语音、好友请求、语音/视频来电都无法提醒。

---

## 一、先说结论（30 秒版）

1. **根本原因**：NoChat 现在的通知是"页面 JS 调用 `showNotification()`"（见 `src/stores/app.ts` 的 `notifyNewMessage`）。这只在页面活着时有效。**iOS/安卓 PWA 一进后台就被系统挂起，页面 JS 停止运行，WebSocket 断开**，所以什么都收不到。这不是 bug，是所有浏览器 PWA 的共同宿命，唯一出路是 **Web Push（RFC 8030）**：由服务器把"有你消息"的信号推给浏览器，浏览器在挂起状态下唤醒 Service Worker 显示通知。
2. **Web Push 是标准协议，iOS 16.4+ / 安卓 Chrome / 桌面浏览器全部支持**。iOS 有一个硬条件：**必须把 NoChat"添加到主屏幕"**（Safari 标签页收不到推送）。
3. **绕不开厂商推送服务器**（Apple/Google/Mozilla 的 push service），就像绕不开电信运营商一样。但内容可以端到端加密（RFC 8291 `aes128gcm`）：推送服务器只能看到密文和时间，看不到任何明文。
4. **NoChat 需要新增一个可选组件「推送网关」**：它监听中继上的 `#p` 事件，给已注册的浏览器发 Web Push。和中继一样，**网关可以由任何人运营、随时可换**，不改变"人人都是服务器"的架构。
5. **来电（语音/视频）无法像原生 App 一样在后台自动弹全屏接听界面**——这是 PWA 平台级限制。能做到的是：来电事件触发高优先级推送 → 锁屏/通知栏显示"张三 邀请你通话" → 用户点击通知 → PWA 打开并自动进入接听界面（延迟 1~3 秒）。30 秒内不点击即转为"未接来电"。

---

## 二、现状诊断：为什么现在收不到

`src/stores/app.ts` 中的 `notifyNewMessage()`：

```
消息到达 → 页面里的 relay WebSocket onEvent → 页面 JS 调 reg.showNotification()
```

这条链路的每个环节都在**页面进程**里：

| 环节 | iOS PWA 后台 | 安卓 Chrome PWA 后台 | 桌面浏览器后台 |
|---|---|---|---|
| 页面 JS 运行 | ❌ 约 30 秒内挂起 | ❌ 数分钟后冻结 | ⚠️ 视系统策略 |
| WebSocket 保活 | ❌ 断开 | ⚠️ 短时间可活 | ⚠️ 不稳定 |
| `showNotification` 能否执行 | ❌ | ❌ | ⚠️ |

所以现状是：**前台横幅正常（v1.1 已做），后台/锁屏基本全盲**。修 UI 没用，必须换通道。

---

## 三、平台能力矩阵（2026-12 实测生态）

| 能力 | iOS/iPadOS Safari | Android Chrome | 桌面 Chrome/Edge/Firefox |
|---|---|---|---|
| Web Push（RFC 8030） | ✅ 16.4+，**必须添加到主屏幕** | ✅ | ✅ |
| 通知权限 | 设置→该 PWA→通知（用户安装后系统弹一次授权） | 系统弹窗 | 站点弹窗 |
| 挂起后唤醒 SW 收 push | ✅ | ✅ | ✅ |
| 推送内容加密 | ✅ RFC 8291 | ✅ | ✅ |
| 通知点击聚焦 PWA | ✅（单实例） | ✅ | ✅ |
| 通知按钮（accept/decline） | ❌ iOS 不支持 | ✅ | ✅ |
| 后台自动弹全屏来电界面 | ❌ | ❌ | ❌ |
| 应用图标角标（Badge API） | ⚠️ iOS 支持有限 | ✅ | ✅ |
| 通知声音 | 系统统一 | 可自定义 | 可自定义 |
| Critical Alerts（穿透静音） | ❌ PWA 无 | ❌ | ❌ |

**结论**：通知层面 iOS/安卓/桌面可以做到一致；来电"点击后接听"是 PWA 的统一上限，三平台一致。

---

## 四、GitHub 调研清单

按相关度排序：

| 项目 | Stars | 是什么 | 对 NoChat 的价值 |
|---|---|---|---|
| [binwiederhier/ntfy](https://github.com/binwiederhier/ntfy) | 20k+ | 自托管 HTTP pub-sub 通知服务，有 Web/安卓/iOS 客户端 | 成熟参考；但其 web 端通知要明文过 ntfy 服务器（自托管可控），架构与 NoChat 不完全对口 |
| [nostra-chat/nostr-webpush-relay](https://github.com/nostra-chat/nostr-webpush-relay) | 新 | **Nostr 生态 Web Push 网关**：浏览器注册 `(pubkey, endpoint, keys)`，网关监听中继 NIP-17 gift-wrap，转发 Web Push | 与 NoChat 场景几乎完全对口；AGPL-3.0 + pre-alpha，适合参考设计而非直接依赖 |
| [ikuradon/nostr-push](https://github.com/ikuradon/nostr-push) | 新 | **NIP-WP 草案**：Nostr Web Push 网关互操作规范（注册 API、payload、网关发现、诊断状态），含参考实现（gateway+SW+SDK） | 最完整的协议设计文档，可直接借鉴其安全模型；draft 状态 |
| [saiday/kukuroo](https://github.com/saiday/kukuroo) | 137 | Cloudflare Worker 自托管 Web Push，基于 **Declarative Web Push**（Safari 18.5+ 独有，绕过厂商推送服务） | 前沿方向：iOS 18.4+ 才可用且仅 Safari，不适合做主方案，可关注 |
| [kosmigramma/appleshouter](https://github.com/kosmigramma/appleshouter) | 224 | iOS PWA/Web App 推送方案 | 备选参考 |
| [damus-io/notepush](https://github.com/damus-io/notepush) | 14 | Damus 的 Nostr 推送中继（APNs only） | 证明"中继+网关"模式已被主流 Nostr 客户端采用 |
| [vitorpamplona/amethyst-push-notif-server](https://github.com/vitorpamplona/amethyst-push-notif-server) | 4 | Amethyst 的 Nostr 事件推送服务器 | 同上 |

**关键佐证**：Damus（Nostr 生态最大客户端之一）、Amethyst 都采用"独立推送网关"模式，说明这条路在同类去中心化 E2EE IM 里是已被验证的主流做法。

---

## 五、推荐架构

### 5.1 总体图

```
┌──────────┐   ①E2EE消息    ┌────────┐   ②订阅 #p=用户   ┌──────────┐
│ 发送方PWA │ ───────────→ │  中继  │ ←──────────────── │ 推送网关  │
└──────────┘               └────────┘   (任何人可运营,    └────┬─────┘
                                ↑ ③密文事件        可替换,和        │ ④Web Push
                                │                  中继同级          │ (RFC8291加密)
                                │                                    ↓
                        ┌───────┴────────┐                    ┌─────────────┐
                        │  接收方浏览器 PWA │ ←⑥点击通知,从relay拉 │ Apple/Google │
                        │  SW 收 push     │   解密,进对应页面    │ 推送服务器    │
                        └────────────────┘                    └─────────────┘
```

1. 发送方照旧把 E2EE 消息发到中继（**现有代码零改动**）。
2. 推送网关对每个注册用户保持到中继的 WebSocket，订阅 `{'#p': [用户pubkey]}`。
3. 事件到达，网关**不解密**（也解不开），只把「有人给你发了 kind=X」这个事实推出去。
4. 浏览器推送服务器（Apple/Google/Mozilla）收到 RFC 8291 加密 payload，透传给设备。
5. 设备在挂起状态下唤醒 NoChat 的 Service Worker，显示通知。
6. 用户点击通知 → PWA 打开/聚焦 → SW 把事件密文交给页面 → 页面解密 → 路由到对应会话。

### 5.2 零内容通知（隐私关键决策）

**推送 payload 里只放类型和事件 id，不放任何明文**：

```json
{
  "v": 1,
  "type": "dm" | "friend-request" | "intro" | "hello" | "meet-msg" | "call",
  "eventIds": ["<hex>", "..."]     // 密文事件 id，供打开后拉取
}
```

- 通知栏文案由 SW 用本地 i18n 生成：「你有一条新消息」「有人想加你为好友」「张三 邀请你通话」——**与 v1.1 的通知规则完全一致（不显示正文）**。
- 锁屏泄露 = 0：锁屏只有"你有一条新消息"，正文永远在打开 App 后才解密。
- 网关也不知道内容（它看到的是 E2EE 密文）。

### 5.3 各消息类型的通知策略

| 类型 | 事件 kind | 推送策略 | 通知文案（SW 生成） | 点击去向 |
|---|---|---|---|---|
| 文字/图片/语音消息 | 1001 DM | 普通 Urgency，tag=`msg-<对方pub>` 合并同类 | 「你有一条新消息」 | `/chat/<对方>` |
| 好友请求 | 1006 | 普通 | 「有人想加你为好友」 | `/requests` |
| 好友通过 | 1007 | 普通 | 「对方通过了你的好友请求」 | `/messages` |
| 好友介绍 | 1060 | 普通 | 「有人给你介绍了一位朋友」 | `/requests?tab=intros` |
| 共同好友请求（含 digest） | 1006 | 同上 | 同上 | 同上 |
| 遇见招呼 | 1063 | 普通 | 「有人在遇见跟你打招呼」 | `/meet/hellos` |
| 遇见临时消息 | 1001（p=临时身份） | 普通 | 「遇见里有一条新消息」 | `/meet/chat/<tempPub>` |
| **语音来电** | 1050 (offer, audio) | **高 Urgency + TTL 30s**，sound 开 | 「张三 邀请你语音通话」 | `/call/<pub>?incoming=1` |
| **视频来电** | 1050 (offer, video) | 同上 | 「张三 邀请你视频通话」 | 同上 + `video=1` |

合并规则：同一会话 10 秒内多条只弹一条并更新计数；不同类型分 tag。

### 5.4 来电链路（重点难点）

PWA 后台无法自动弹接听界面，设计成「通知即门铃」：

1. 网关识别 `kind=1050` → 发 `Urgency: high, TTL: 30` 的推送（超时未送达自动作废，不留陈旧来电）。
2. SW `push` 事件里把 offer 的 event id 存入 IndexedDB（来电暂存箱）。
3. 通知显示 2 个动作（安卓/桌面有按钮；iOS 只有点击通知本体）。
4. 用户点击 → `notificationclick` → `clients.openWindow/focus` → SW `postMessage` 通知页面处理暂存来电。
5. 页面若在 30s 内处理 → 正常振铃/接听界面；超过 → 标记「未接来电」，进 App 后在消息列表显示一条系统提示。
6. 发送方沿用现有 15 秒等待逻辑 + 可在 UI 提示「对方可能不在手机旁」。

**给用户的预期管理**（建议写进设置页文案）：「iPhone 上必须把 NoChat 添加到主屏幕并允许通知，来电才会像短信一样提醒；点击通知后需要 1~2 秒进入通话。」

### 5.5 前置条件（必须改的一处）

`vite-plugin-pwa` 目前用 `generateSW` 模式（自动生成 sw.js），**无法自定义 push 事件处理**。必须切换到 **`injectManifest`** 模式：自己维护 `src/sw.ts`，把 precache 清单注入进去。这是 Phase 1 的第一项工作，影响面可控（只换 SW 生成方式，业务代码不动）。

---

## 六、隐私与安全分析

| 参与方 | 能看到什么 | 看不到什么 |
|---|---|---|
| 中继（现状已有） | 密文、发送者 pubkey、接收者 pubkey、时间 | 明文（E2EE） |
| **推送网关（新增）** | 注册的 pubkey↔endpoint 映射、事件密文+元数据（谁在何时给谁发了 kind=X）、投递时间 | 明文（E2EE 解不开） |
| 厂商推送服务器（新增链路） | endpoint、密文 blob 大小、时序、TTL/Urgency | 任何明文（RFC 8291 加密后连通知文案都不在 payload 里） |
| 其他用户 | 无 | 无 |

风险与对策：
- **网关是元数据集中点**：谁给谁发消息的时间线对网关可见。对策与中继相同——网关可自建、可多开、可更换；NoChat UI 里提供"推送网关"设置项（默认跟随中继运营商提供，进阶用户可自填/自建）。这与 NoChat「中继可替换」哲学一致。
- **endpoint 是设备标识**：泄露 endpoint 只能被推垃圾通知，不能读消息；网关对单 pubkey 限制订阅数（如 10 个设备）。
- **订阅注册鉴权**：参考 NIP-98 思路——注册请求携带用户私钥对请求 URL 的签名事件，网关验证「这个 pubkey 本人」才能绑定 endpoint。防止恶意者替别人注册/顶号。
- **撤销**：登出/关闭通知时 DELETE 订阅；推送失败返回 404/410 时网关自动清理（业界标准做法）。
- **许可注意**：`nostra-chat/nostr-webpush-relay` 是 AGPL-3.0，直接复用代码会传染；建议**只参考其协议设计**，网关自研（体量很小，见下）或明确接受 AGPL 后再合并。

---

## 七、实施计划（建议三阶段）

### Phase 1 · 基础通知（先解决"后台全盲"）

工作量约 2~3 天：

1. `vite-plugin-pwa` 切 `injectManifest`，自写 `src/sw.ts`（push / notificationclick / postMessage 到页面）。
2. 客户端：通知权限引导（iOS 必须先"添加到主屏幕"的检测与教程）+ `pushManager.subscribe` + 注册到网关 + 退订。
3. 自研极简网关（建议 Node.js/Go 单二进制 + SQLite，约 500~800 行）：
   - `PUT /subscription/:pubkey`（签名鉴权）、`DELETE`、`GET /healthz`、`GET /info`（VAPID 公钥）
   - 对注册用户的中继保持 WebSocket 订阅 `#p`
   - 用现成 `web-push` 库发 RFC 8030/8291 推送，零内容 payload
4. SW 按第五节表格生成通知；`notificationclick` 聚焦 + 路由。
5. 设置页新增「通知」区块：开关、网关地址、测试按钮（网关回推一条测试通知验证全链路）。

验收：Android Chrome + iOS 添加到主屏幕，锁屏收文字消息通知，点击进入对应聊天；正文不出现在锁屏。

### Phase 2 · 来电提醒

工作量约 1~2 天：

1. 网关对 `kind=1050`走高 Urgency + 30s TTL。
2. SW 来电暂存箱（IndexedDB）+ 点击后 postMessage 交页面接听。
3. 未接来电处理：过期 offer → 页面启动时检查暂存箱 → 显示「未接来电」系统提示消息。
4. 通知文案区分语音/视频。

验收：锁屏收到「张三 邀请你语音通话」，点击后 3 秒内进入接听界面；不点击 30 秒后自动作废。

### Phase 3 · 生态与增强（可选）

- 网关地址发现：随中继 NIP-11 式 `push_gateway` 字段发布，用户零配置。
- 关注 NIP-WP（ikuradon/nostr-push）草案，若成熟则对齐协议，获得与 Damus/Amethyst 生态互通的可能。
- Badge API 角标（安卓桌面）。
- iOS 18.5+ Declarative Web Push（kukuroo 路线）作为「免厂商推送」实验选项。

---

## 八、用户侧使用说明（写给产品/Lead）

1. **iPhone/iPad（16.4+）**：Safari 打开 NoChat → 分享 → 添加到主屏幕 → 从主屏幕图标打开 NoChat → 允许通知。之后锁屏/后台都能收到。直接用 Safari 标签页**收不到**。
2. **安卓**：Chrome 菜单 → 安装应用 → 允许通知。
3. **桌面**：浏览器地址栏安装图标 → 允许通知。
4. 通知只显示「你有一条新消息」，不显示内容——这是有意设计，锁屏不泄露隐私。
5. 来电提醒依赖通知点击，不能后台自动弹接听界面——这是所有 PWA 的共同限制，不是 NoChat 独有。

---

## 九、调研信息源

- nostr-webpush-relay：`https://github.com/nostra-chat/nostr-webpush-relay`（协议文档 `docs/PROTOCOL.md`）
- ikuradon/nostr-push 及 NIP-WP 草案：`https://github.com/ikuradon/nostr-push`（`spec/NIP-WP.md`）
- ntfy：`https://github.com/binwiederhier/ntfy`
- kukuroo / Declarative Web Push：`https://github.com/saiday/kukuroo`、`https://webkit.org/blog/16535/meet-declarative-web-push/`
- RFC 8030（推送协议）、RFC 8291（payload 加密）、RFC 8292（VAPID）
- Damus notepush：`https://github.com/damus-io/notepush`；Amethyst push：`https://github.com/vitorpamplona/amethyst-push-notif-server`

---

## 十、遗留决策点（需要 Lead/老板拍板）

| 决策点 | 选项 | 建议 |
|---|---|---|
| 网关自研 or 复用 nostr-webpush-relay | 自研（MIT）vs 复用（AGPL 传染） | 自研，体量小且无许可风险 |
| 网关默认部署 | 跟现有公共中继一起运营 vs 用户必自建 | 跟中继一起，保持"开箱即用" |
| 推送 payload | 零内容（推荐）vs 密文透传 | 零内容，实现最简且与 v1.1 通知规则天然一致 |
| 是否对齐 NIP-WP 草案 | 现在就兼容 vs 先私有后兼容 | 先私有（简化），字段命名尽量对齐草案，将来平滑迁移 |
