# NoChat 多端体验收敛方案（微信式 · 三端同号）

> 状态：设计定稿，可下发实现。作者：架构师（产品 + 技术）。日期：2026-12-02。
> 依据：老板原话「用户体验感上要向微信靠拢，现在一整套逻辑操作起来非常麻烦」「微信就允许三端同时在线」「文件传输助手就是自己给自己发文件，这就是多端同时在线」「配色方案每一个页面都有问题，暗色调下全部都要改」。
> 前置调研（已采信，不再重复验证）：三套机制并存、`relay.ts:65` 同号多端天然共收、`chat.ts:151` 导致自发消息其他端看不到、通讯录/群各端独立、`device.ts` 主副设备与三端平等冲突。

---

## 0. 一页纸结论（先看这段）

| 问题 | 结论 |
|---|---|
| 为什么操作这么麻烦 | 同一件事有 **3 个入口**（`/pair`、`/claim`、`/grant`）+ **3 个概念**（配对 / 交接 / 重新上线）+ **2 个身份观**（扫码搬 12 词 vs 中继交接 12 词）+ **主从设备模型**（主设备才能出码/移人），用户要自己判断「我现在属于哪种情况」。 |
| 收敛成什么 | **1 个页面**（`/devices`「我的设备」）+ **1 个动作**（「添加设备」）+ **1 个码**（限时、一次性、不含身份）。其余全部删除或合并。 |
| 三端为什么能同号 | 身份 = 12 词，三台设备装同一身份；`#p` 订阅天然都收到发给本号的消息（已有）。**缺口只有两个**：① 自己发出去的消息要额外留一份「给自己的副本」；② 通讯录/群/设置要「改一次广播一次」。本方案补齐这两条。 |
| 主副设备怎么办 | **废除主副**。三端完全平等（各自持一份身份，谁都能发消息、加好友、出码）。设备页只保留两个动作：「添加设备」和「移出这台设备」。 |
| 无中心做不到什么 | ① 无法真正远程剥夺一台设备（它手上有 12 词，离线也能自己用）——只能用「重置身份」把对方变成陌生人；② 没有离线推送（应用关着就收不到，除非用户自建推送节点）；③ 12 词仍在屏幕/纸面之外无人保管，丢了就是丢了。这三条**必须写进 UI 文案，不许含糊**。 |

---

## 1. 微信式用户操作路径（逐条对比现状 vs 改后）

### 1.1 现状盘点：普通用户今天要走多少步

| 场景 | 现状路径 | 卡点 |
|---|---|---|
| 首次安装 | 欢迎页 → 点「开始，创建我的身份」→ 抄 12 词 → 勾选确认 → 「收好了，开始聊天」→ 被强制跳到 `/add-friend` | 5 步，且 12 词教程占满整屏，新用户第一感受是「这是个钱包吧？」 |
| 加好友 | `/add-friend` 出码 → 对方扫码 → 对方自动发请求 → 我这边进 `/requests` 通过 | 2 步，尚可 |
| **第二台设备（PC）** | 「我」→ 找「在别的设备上继续用」→ **点开后发现是出二维码（老设备出码）** → 去 PC 上找「从老设备迁移身份（手机扫码确认）」→ PC 出码 → 回手机扫码 → 手机打开网页 `/claim?...` → 显示「把你的身份交给这台新设备？」→ 点「确认交接」→ PC 自己恢复 | **7 步 + 一次跨设备来回 + 需要理解"谁是新的谁是老的"** |
| **手机没摄像头场景** | 上一路走不通（PC 出码手机扫不了）→ 改走「我」→ 设备管理 →「添加设备」→ 出 `/pair?p=<12 词明文>` 二维码 → 手动抄 12 词 → 去新设备 `/recovery` 手输 | **6 步 + 12 个词手抄，且身份明文进过链接** |
| **第三台设备（笔记本）** | 同上；如果第三台不是主设备，还可能看不到「管理我的设备」（`MeView.vue:369` `v-if="store.isMain"`） | **入口对副设备直接消失** |
| **被移出的设备重新上线** | 设备显示全屏锁定 → 出「上线码」→ 手机扫 → `/grant` → 「确认授权」 | 又一套概念 |
| **手机上发的消息，PC 上看不到** | 无解（`chat.ts:151` 直接丢弃自发事件） | 用户以为「不同步 = 坏了」 |
| **PC 上改的备注/群名，手机没有** | 无解（只在 `publishBackup()` 里手动打一次全量包，且只有换设备时 `restoreBackup()` 才拉一次） | 同上 |

> 一句话：**用户被迫先判断"我是新设备还是老设备、我的老设备有没有摄像头、我是不是主设备"，然后选一条完全不同的路。** 这就是"非常麻烦"的根因。

### 1.2 改后路径（目标状态）

#### 路径 A：首次安装（3 步）

| 步 | 屏幕 | 文案（逐字） | 按钮（逐字） |
|---|---|---|---|
| A1 | 欢迎页 | 眉标「畅快聊天 · NoChat」，主标「想聊就聊，去中心化 永不封号」（老板定稿，保留）；下方一行小字「不用手机号，不用邮箱。装到桌面，下次一点就开。」 | ①「创建我的身份」（主）②「我已经有身份，添加这台设备」（次，等价于旧「我有恢复码」）|
| A2 | 恢复码页（**只此一次**） | 标题「抄好这 12 个词」；一行「它就是你的身份。换手机、加设备，全靠它。」；12 词宫格；下面折叠「恢复码使用教程」（默认收起，不再整屏铺） | 勾选「我已抄好并离线收好」→ ①「收好了，开始用」 |
| A3 | 加好友页 | 「先加一个人」 | 「出示我的二维码」「扫一扫加人」 |

> 变更：删掉「强制跳转 /add-friend」的突兀感，改为**消息页空态**里的大按钮「去加第一个好友」（已有，保留），A2 完成后落在消息页而不是跳走。

#### 路径 B：添加第二台设备（**3 步，两台设备各 1~2 次点击**）

| 步 | 在哪台 | 屏幕 | 文案 | 按钮 |
|---|---|---|---|---|
| B1 | 新设备 | 欢迎页 | 同 A1 | 点「我已经有身份，添加这台设备」 |
| B2 | 新设备 | 添加设备页 | 大字「用你已经在用的 NoChat，扫这个码」；小字「手机上没有扫码的，可以点下面"输入恢复码"。」；**中间一个二维码**；下方按钮 ①「输入恢复码」（次）②「返回」（ghost）；页脚「这个码 3 分钟内有效，只用于这一次。」 | 二维码（限时 180s，倒计时可见） |
| B3 | 老设备（手机/PC/任何一端） | 扫完自动落到确认页 | 标题「把 NoChat 添加到这台新设备？」；正文三行：①「添加后，两边都能收发同一个号的消息」②「通讯录会自动同步过去」③「聊天记录不会同步」；下方一行灰字「只有你自己的设备才这么做。」 | ①「添加」（主）②「不是我的设备」（次） |

**B3 点「添加」后**：老设备显示「已添加，新设备正在进来…」（3 秒自动关闭）；新设备显示「好了，正在同步…」→ 落消息页，顶部 toast「已添加。通讯录已同步（N 位好友）」。

> **关键点 1**：扫哪一端都行。手机扫、PC 扫、平板扫，协议完全一样（扫的那一端必须是**已登录**的一端）。**不再有"老设备出码/新设备扫码"的方向限制**——新设备永远出码，其它端永远扫。
> **关键点 2**：PC 没有摄像头 → B2 页上的「输入恢复码」永远在，兜底路径存在但**不是主路径**。
> **关键点 3**：拿到 12 词的那一端**自动成为"平等设备"**，不再有主副之分（见 §3.4）。

#### 路径 C：添加第三台设备

与路径 B **完全相同**，零新概念。第三台装好后，三端自动互相发现（`DEVICE_ANNOUNCE` 已有），设备列表显示 3 项。

#### 路径 D：在任意一端改通讯录/群/备注

**0 步**（用户什么都不用做）。改动后 200ms 内自动广播同步包，其它端在线即生效，离线端在上线时自动补拉（见 §3.2）。

#### 路径 E：「移出一台设备」

| 步 | 屏幕 | 文案 | 按钮 |
|---|---|---|---|
| E1 | 「我」→「我的设备」 | 列表：手机 / 电脑 / 平板，每项右侧「移出」；被移出后该项显示灰字「已移出」 | 「移出」 |
| E2 | 确认弹层 | 标题「移出这台设备？」；正文「移出后，它不会再收到新消息，也不会再同步通讯录。**但这台设备上的旧数据还在，它仍能用这个号离线看旧消息——除非你重置身份。**」 | ①「移出」（危险色）②「取消」 |
| E3 | toast | 「已移出。」（+ 若只剩 1 台：「现在只剩这台设备在用这个号。」） | — |

> **诚实话术**（重要，不许软化）：无中心架构下，「移出」= **不再给这台设备同步**，不是远程销毁。真要彻底断开，只能用「重置身份」（§6）。

#### 路径 F：换手机（旧手机不用了）

旧手机还在 → 走路径 B（添加新设备）→ 再「移出」旧手机。
旧手机已丢/坏了 → 新设备走 B1 → B2 页点「输入恢复码」→ 手输 12 词 → 直接恢复（等价于今天的 `/recovery`，但入口统一到了添加设备页）。

### 1.3 入口去重对比表

| 动作 | 现状入口数 | 改后入口数 |
|---|---|---|
| 添加设备 | 3（`/pair`、`/claim`、`/recovery` 三个位置都能进，路径各不相同） | **1**（`/add-device`） |
| 换设备/找回身份 | 3（同上） | **1**（`/add-device` 页内「输入恢复码」） |
| 查看/管理设备 | 1（`/me` 弹层，且副设备看不到） | **1**（`/devices`，所有端都能进） |
| 重新上线被移出的设备 | 1（`/grant`） | **0（删除）**——要回来就重新走「添加设备」 |

---

## 2. 三套机制收敛成一套

### 2.1 现状三套机制对照

| | 机制一 `/pair` | 机制二 `/claim` | 机制三 `/grant` |
|---|---|---|---|
| 文件 | `core/device-pairing.ts` + `core/config.ts: pairingUrl()` + `views/PairView.vue` | `core/handoff.ts` + `views/ClaimView.vue` | `core/device.ts: myLoginCode()/grantLogin()` + `views/GrantView.vue` |
| 触发 | 「我」→「在别的设备上继续用」 | 新设备无身份页「从老设备迁移」 | 被移出设备全屏锁定页 |
| 方向 | **老设备出码 → 新设备扫** | 新设备出码 → 老设备扫（批准后经中继回传） | 被移出设备出码 → 手机扫 |
| 身份怎么过去 | **12 词明文编进二维码 URL**（`#/pair?p=...`） | 一次性 X25519 加密，经中继 `#claim=<sessionId>` | 不传身份，只发授权（验签） |
| 致命问题 | 身份明文进 URL；PC 无摄像头时方向反了；二维码截图泄漏=身份泄漏 | 方向对，但要求"扫的那一端有摄像头"；PC 作老设备时卡死 | 前提是"主设备"存在，与三端平等冲突 |

### 2.2 收敛决策

| 机制 | 处置 | 理由 |
|---|---|---|
| `/pair` + `device-pairing.ts` + `pairingUrl()` | **砍掉** | 12 词明文进 URL 违反"身份绝不明文上网"铁律；且它是"老设备出码"方向，PC 无摄像头必死。功能被 `/claim` 完全覆盖。 |
| `/claim` + `handoff.ts` | **保留并升级为唯一机制** | 方向正确（新设备出码、老设备扫），身份经 X25519 + 中继密文传输，二维码不含任何身份信息。 |
| `/grant` + `myLoginCode()/grantLogin()` | **砍掉** | 它存在的唯一理由是被移出设备需要"重新上线"。三端平等模型下"移出"意味着不再同步，回来就重新「添加设备」，不需要单独授权通道。 |
| `DEVICE_ROTATE` / `takeControl()` / `becomeSecondary()` / `trustControlPub` | **砍掉** | 主副设备模型的支柱。三端平等后没有"控制权"要转移。 |
| `DEVICE_REVOKE`（控制私钥签名） | **改造保留**（见 §3.5） | 不再用"主设备控制私钥"，改用"身份私钥签名 + 设备清单"实现同等防伪，且任何一台平等设备都能发。 |

### 2.3 最终唯一入口

```
路由：/add-device   （新设备出码 + 批准页，取代 /pair 与 /claim）
      /devices      （设备列表 + 添加 + 移出，取代 /me 内的"管理我的设备"弹层）
删除：/pair  /claim  /grant
```

**`/add-device` 单页双角色**（与今天的 `/claim` 一致，用 query 区分）：
- 无 query → **发起页**：`createClaim()` 出码，显示倒计时，sub 「输入恢复码」兜底。
- `?s=<sessionId>&x=<临时xPub>` → **批准页**：必须已登录（有身份），显示 §1.2 B3 的确认文案，点「添加」→ `approveHandoff()`。

**协议层（`handoff.ts`）改动极小**：`IDENTITY_HANDOFF(1016)` 事件格式保持，只追加一个字段（见 §3.4），以支持"批准方把新设备登记进设备清单"。

---

## 3. 多端在线技术闭环

### 3.1 发出去的消息，怎么让三端都能看到

#### 3.1.1 现状为什么不行

- `chat.ts:56-57`：单聊事件 tags 只有 `[['p', 对方pub], ['v','1']]`——只投递给对方。
- `relay.ts:65`：本机订阅 `{ '#p': [myPub] }`——收不到"我发出去的"事件。
- `chat.ts:151`：`if (ev.pub === id.edPubHex) return null` ——即使中继回环给自己，也直接丢弃。

所以 **A 端发出去的消息，B、C 端永远看不到**。发收双方之外没有任何一份副本。

#### 3.1.2 方案：发送时额外投一份「给自己的副本」

**新增事件类型 `SELF_SYNC`（kind `1017`）**，与已有的 `SELF_NOTE(1013)` 并列：

| 位置 | 值 |
|---|---|
| kind | `1017`（`EVENT_KIND.SELF_SYNC`） |
| tags | `[['p', myPub], ['v','1'], ['d', myDeviceId], ['sid', syncId]]` |
| content | `encryptFor(myXPubHex, JSON.stringify(payload))`——**用我自己的加密公钥**，只有持同一身份的设备能解开（已验证：`tests/self-note.test.ts:24`） |
| 签名 | 用我的身份私钥 `edSeedHex`（证明是本号设备发的） |
| payload | 见下 |

**消息副本 payload（`op:'msg'`）**

```jsonc
{
  "v": "1",
  "op": "msg",
  "sid": "<发送端 clientUUID>",      // 与消息 body.clientId 同一个值
  "conv": "<对方pub 或 groupId 或 'self'>",
  "kind": "dm" | "group" | "note",
  "from": "<myPub>",
  "body": { "v":"1", "type":"text", "text":"...", "media":{...}, "clientId":"<sid>", "seq": 12 },
  "orig": {                          // 原始对外事件（用于审计/重签）
    "kind": 1001, "tags": [["p","对端"]], "content": "AES-GCM 密文"
  },
  "ts": 1733200000123
}
```

要点：
1. **副本里的 `content` 用我自己的公钥再加密一次**，而不是把"发给对方的那份密文"塞进来——因为对方那份是用**对方**的 xpub 加密的，我自己解不开。两份密文独立。
2. 媒体（图片/语音/文件）**复用本地明文 `media.dataUrl` 放进副本 payload**（不是原始密文），因为整包已经用我的公钥加密了。体积代价：一条 2MB 图片会多传一次 2MB。**接受**（这是三端同步的必要成本），并在 §5 给出体积上限保护。
3. **接收端写入时必须标"这是我的"**：`Message.from = 副本里的 from（= myPub）`，`convId = 副本里的 conv`。这样 `ChatView.vue:247` 的 `m.from === store.myPub` 气泡逻辑天然正确，UI 一行都不用改。

#### 3.1.3 接收端处理（`chat.ts: receiveEvent`）

在 `chat.ts:151` 的 `if (ev.pub === id.edPubHex) return null` **之前**插入分支：

```ts
if (ev.kind === EVENT_KIND.SELF_SYNC) {
  const dTag = ev.tags.find(t => t[0] === 'd')?.[1]
  if (dTag === myDeviceId) return null          // 自己发的、自己别吃（防回环）
  return await receiveSelfSync(ev)               // 见下
}
```

`receiveSelfSync()`：
1. `payload = JSON.parse(await decryptFrom(xSeedHex, ev.content))`，失败即丢（不是发给我的）。
2. `sid = payload.sid`。
3. **去重（三重）**，任一命中即 `return null`：
   - `messages` 表里已有 `m.clientId === sid`（已收到对方那条原始消息）；
   - `messages` 表里已有 `m.id === ev.id`（同一副本重复投递）；
   - `dedup` 表（`db.markSeen(conv, 'sync:'+sid)`）返回 false。
4. **写入**：`putMessage({ id: ev.id, convId: conv, kind, from: myPub, to: conv（dm 时）, groupId（group 时）, type, plaintext, media, ciphertext: orig.content, ts, status: 'sent', seq, clientId: sid })`。
5. **立刻把 seq 水位推高**：`bumpSeqFloor(conv, seq)`（见 §3.3），避免本机后续发送的 seq 与从别端同步来的重复。
6. 未读计数：副本来自另一台设备，**不增加未读**（自己发的消息不该给自己小红点），但要推 `messages` 列表刷新。

#### 3.1.4 发送侧改造（`chat.ts: sendDM / sendGroup / sendSelfNote`）

```ts
// 在 publishWithRetry(ev, msg) 之后（不 await 成功，失败静默重试一次）
void publishSelfSync({ op:'msg', sid: msg.clientId!, conv, kind, body: full, orig: {kind, tags, content}, ts: Date.now() })
```

- **必须在 `putMessage` 之后、`publishWithRetry` 之前**构造，避免 UI 抖动：本地落库 → 投递对外 → 投递副本，三步互不阻塞。
- 副本投递失败（离线）→ **不阻塞发送**，进 `syncQueue`（§3.2.4）后台补发。
- 群消息同理：`conv = groupId`。
- 「文件传输助手」的 `SELF_NOTE` **不需要再加副本**（它本来就是发给自己的），但**要换成 `SELF_SYNC` 的 `op:'note'`** 以统一处理路径——见 §3.6。

#### 3.1.5 去重矩阵（三层，必须都实现）

| 层 | 键 | 存在哪 | 作用 |
|---|---|---|---|
| L1 事件层 | `ev.id`（sha256 签名事件 id） | `messages`（主键就是 id）| 中继重复投递 |
| L2 业务层 | `clientId === sid` | `messages` 索引（需新增 `by-clientId` 索引，或全量扫 conv，见 §4） | **同一件事的两份投递**（原始消息 + 副本）互相去重 |
| L3 同步层 | `sync:<sid>` | `db.markSeen(conv, key)`，已有（`db.ts:156`，500 条环形） | 副本重复；跨会话同 sid |

> **必须强调**：L2 是这次问题的核心。用户 A 在手机上发给 B —— B 回复 —— B 的回复事件里没有 A 的 clientId，所以不会被误判；但 **A 的 PC 端可能同时收到"B 转发/reaction"和"A 的副本"**，靠 `clientId` 才能认成同一条。测试点见 §5 T3。

---

### 3.2 通讯录 / 群 / 设置怎么同步

#### 3.2.1 方案对比（为什么不沿用 `backup.ts`）

| 方案 | 现状 | 问题 |
|---|---|---|
| 全量备份 `BACKUP(1005)` | `publishBackup()` 在每次 `refresh()` 后重发全量；`restoreBackupFromRelay()` 只在换设备时调一次 | 全量重发 = **每次改备注都把整个通讯录（含头像 base64）传一遍**；接收端根本没有订阅处理；没有删除语义；没有时钟，无法合并 |

**结论：改用「增量同步包」`SELF_SYNC` 的 `op:'contact' | 'group' | 'setting' | 'snapshot'`，`BACKUP(1005)` 降级为冷启动兜底（保留不动，仅在"新设备首次全量拉取"时使用）。**

#### 3.2.2 同步包格式

```jsonc
// 联系人变更
{ "v":"1", "op":"contact", "act":"put", "entry":{ "pubkey":"...", "remark":"老张", "profile":{...}, "addedAt":1710000000000 },
  "rev": 1710000000123, "device":"<myDeviceId>" }
{ "v":"1", "op":"contact", "act":"del", "pubkey":"...", "rev": 1710000000456, "device":"..." }

// 群变更（只同步"本机视角"的字段：name/announcement/members/key/keyVersion）
{ "v":"1", "op":"group", "act":"put", "entry":{ Group }, "rev": ..., "device":"..." }
{ "v":"1", "op":"group", "act":"del", "id":"...", "rev": ..., "device":"..." }

// 设置项（外观是 localStorage，其余走 kv）
{ "v":"1", "op":"setting", "key":"theme" | "msgBackupEnabled" | "relays", "value": ..., "rev": ..., "device":"..." }

// 全量快照（新设备首次接入 / 离线太久补拉）
{ "v":"1", "op":"snapshot", "contacts":[Contact], "groups":[Group], "settings":{...}, "rev": <本机最大rev>, "device":"..." }
```

#### 3.2.3 时机

| 触发 | 动作 |
|---|---|
| `putContact` / `delContact` | 立即 `enqueueSync({op:'contact', ...})` |
| `putGroup` / `delGroup`（改名、改公告、拉人、踢人、换钥匙） | 立即 `enqueueSync({op:'group', ...})` |
| 主题、消息备份开关、转话站列表 | 立即 `enqueueSync({op:'setting', ...})` |
| 本设备上线（`announceDevice` 之后） | 先发 `snapshot`（全量，含所有联系人/群/设置），让新设备一次补齐 |
| 收到 `DEVICE_ANNOUNCE`（别的端上线） | 发 `snapshot` 给对方（对方按 `rev` 合并，不会重复发） |
| 收到 `op:'snapshot'` 且本机为空（`contacts.length === 0`） | 直接整体采纳，不需要合并 |

**防抖**：同一 key 在 800ms 内多次变化只发最后一次（`syncQueue` 按 `op+key` 合并）。

#### 3.2.4 队列与补发

- 内存队列 `syncQueue: SyncOp[]`（容量 200，超出丢最旧并置 `needsSnapshot = true`）。
- `relay.hasConnection()` 为 false → 只入队；`relay.onEvent` 首次成功到达 → flush。
- flush 失败 → 指数退避重试（复用 `chat.ts:11 RETRY_DELAYS` 的节奏）。
- 若 `needsSnapshot` → **不发增量，直接发一次 `snapshot`**。

#### 3.2.5 冲突解决（必须确定，不允许"看运气"）

| 资源 | 规则 | 理由 |
|---|---|---|
| 联系人 remark | **`rev` 大者赢**（`rev` = 本地 `Date.now()`；相等时比较 `device` id 字典序，稳定） | 备注只对自己有意义，最后一次编辑胜出最符合直觉 |
| 联系人 profile | **`updatedAt` 大者赢**（复用 `chat.ts:229 shouldAcceptProfile`），因为 profile 自带签名与时间戳 | 资料是签名对象，不能篡改 |
| 联系人存在性 | **删除优先于添加**：一旦收到 `act:'del'` 且 `rev > addedAt`，删；之后再收到 `put` 且 `rev` 更大的，才加回 | 避免「删了又回来」的幽灵联系人 |
| 群 name / announcement | `rev` 大者赢 | 同类 |
| 群 members | **并集**，但 `act:'del'`/退群用 `rev` 保护 | 群成员是多人协作，取并集最不丢信息 |
| 群 key / keyVersion | **`keyVersion` 大者赢**（必须是同一套群钥匙，否则消息解不开）；**且只接受验证通过的来源** | 现有 `applyGroupKey` 已按版本号走，保持 |
| 设置 relays | 并集（按 url 去重），`enabled` 用 `rev` 大者 | 转话站是可加不可少的资源 |
| 设置 theme / msgBackupEnabled | `rev` 大者赢 | 单值 |

> 实现上新增 `core/sync.ts`，单文件导出 `enqueueSync / flushSyncQueue / receiveSyncPacket / applySnapshot / bumpSeqFloor`。**所有合并逻辑集中在这一个文件**，不许散落到 `db.ts`。

#### 3.2.6 存储改动（`db.ts`）

新增两个 kv：
- `sync-rev`：`Record<"contact:<pub>" | "group:<id>" | "setting:<key>", number>`，保存每个 key 最大 rev 水位。
- `sync-pending`：`SyncOp[]`，崩溃后可恢复（可选，P2）。

新增 `messages` 索引：`by-clientid`（`clientId`），避免 §3.1.5 L2 全量扫表。**升级到 DB_VERSION 3**（注意：`db.ts:24` 现在是 2；`upgrade` 里只能用同步 API，参照 `db.ts:39-43` 的既有坑——不要在 upgrade 事务里做异步回填）。

---

### 3.3 seq 与 clientId 的去重/排序口径

**现状问题**（`chat.ts:183` 注释已点出）：`seq` 由各设备独立递增（`db.ts:142 nextSeq` 读的是本机 kv），**三端各自的 seq 是三条独立的数轴**，不能跨设备比较，也就无法用于排序。

**新口径**：

| 字段 | 语义 | 谁生成 | 用途 |
|---|---|---|---|
| `clientId` | **全局唯一消息 id**（UUIDv4） | 发送端一次生成，**副本里复用同一个值** | 去重主键（L2）；跨设备识别"同一条消息" |
| `seq` | **发送端本地的单调计数**，仅用于**同一发送端内**检测重放/丢失 | 各自设备 | 不跨设备比较，不做全局排序 |
| `ts` | `ev.created_at * 1000`，秒级 | 中继事件时间 | **唯一排序依据** |
| `seqFloor[conv]` | 本机允许的下一个最小 seq | 本机 + 从副本水位推上来 | 防止本机新消息 seq 落后于已同步来的 |

**`bumpSeqFloor(conv, seq)`**：收到任何发自我的消息（原始回环或副本）时，`kv['msg-seq:'+conv] = max(current, seq)`。发送端 `nextSeq` 保持原样（读的就是这个 kv），于是 **B 端同步了 A 端 seq=12 的消息后，B 端下一条从 13 开始**——三端共用一条 seq 数列，虽然仍不保证全局严格递增（离线并发送会有跳跃），但**不再出现"同一会话下两条消息 seq 相同"**，`markSeen` 与重放检测依然有效。

> 严格排序仍以 `ts` 为准，并且**同 `ts` 时按 `clientId` 字典序稳定排序**（`db.ts:129` 的 sort 改为 `(a,b) => a.ts - b.ts || a.clientId.localeCompare(b.clientId)`），避免两台设备同一秒发消息时顺序抖动。

---

### 3.4 设备权限：从"主副"改成"平等 + 移除"

#### 3.4.1 新模型

- **每台设备 = 一个独立的 deviceId（已存在，`db.ts:229`）+ 同一份身份密钥**。
- **没有主设备**。任何人任何端都能：发消息、加好友、改资料、**添加新设备、移出设备**。
- **设备清单**（`devices`，已在 kv）记录：`{ id, type, name, ts, addedBy, status: 'active' | 'removed', rev }`。
- 清单**本身就是同步对象**：作为 `SELF_SYNC` 的 `op:'device'` 一起走 §3.2 的通道。

#### 3.4.2 「添加设备」时写清单

`approveHandoff()`（`handoff.ts`）在发布 `IDENTITY_HANDOFF` 时，payload 增加：

```jsonc
{ "phrase":"...",                        // 保持：仍是 12 词
  "deviceId": "<批准方自己的 deviceId>",
  "deviceList": [ {id,type,name,ts,status}, ... ],   // 批准方携带的当前清单
  "rev": 1733200000123 }
```

新设备解密后：`restoreFromPhrase(phrase)` → `saveDeviceId(新生成的 id)` → 用 `deviceList` 初始化设备清单 → 立刻发 `DEVICE_ANNOUNCE` → 收所有端回来的 `op:'snapshot'`。

#### 3.4.3 「移出设备」

复用 `DEVICE_REVOKE(1009)` 事件，但**签名改用身份私钥**（不再用控制私钥），body：

```jsonc
{ "targetDeviceId":"...", "rev": 1733200000456, "by":"<myDeviceId>", "ts": ... }
```

接收端（`device.ts: handleDeviceEvent`）：
1. `dTag !== myDeviceId` → 忽略（不是给我的）。
2. `rev` 必须大于本地该设备的 `rev`（防重放/旧撤销）。
3. `ev.pub === myPub`（已由 `relay.verifyEvent` 保证签名有效，且事件只能由持身份私钥的设备发出）。
4. 命中 → **设置 `status:'removed'`**（不再 `setRevoked(true)` 锁死全屏）。

配套：**每台设备收到 `op:'device'` 同步包里的 `status:'removed'` 后，才真正停止订阅**。

#### 3.4.4 被移出的设备上会发生什么（必须诚实）

- 它本地的**身份密钥不可能被远程删除**（无中心，且它自己就是"中心"）。
- 现象：它不再收到新消息、不再收到通讯录同步；但它**仍能解开历史上已有的消息，也能用同一身份自己发消息（只是别人收不到，因为别人已把它视为陌生人/仍会收到——这是无中心的固有缺陷）**。
- 真实效果等价于微信的"移出"：**对方不再是你的活跃设备，但它手里的旧数据还在**。
- 唯一彻底的做法：**重置身份**（§6.2）。

---

### 3.5 边界：本轮明确不做（避免范围失控）

| 不做 | 原因 |
|---|---|
| 消息级已读/撤回同步 | 需要一条独立的状态机，"三端同步"本身已足够大 |
| 历史消息全量同步给新设备 | 与"聊天记录只留原设备"的既有口径冲突；老板也未要求 |
| 多设备并发编辑同一群钥匙 | 现有 `keyVersion` 规则已经够用，不引入 CRDT |
| 端到端设备密钥（每设备独立子钥） | 会破坏"12 词即身份"的核心，不做 |

---

## 4. 要改的文件清单（core / UI 边界 + 依赖顺序）

> 分成两条并行轨 + 三次会合。**core 轨必须先出接口（`同步包格式` 与 `store` 新增方法），UI 轨才能接**。`stores/app.ts` 属于 core 轨（它是 UI 与 core 的桥梁，接口契约在此定义）。

### 阶段 0（前置，core 轨，0.5 天）

| # | 文件 | 改动 | 依赖 |
|---|---|---|---|
| C0-1 | `src/core/types.ts` | `EVENT_KIND` 增加 `SELF_SYNC: 1017`、`DEVICE_ROTATE`/`DEVICE_GRANT` 标记 `@deprecated`；`Message` 增加 `syncedFrom?: string`（可选，调试用）；新增 `SyncOp` / `SyncPacket` 类型；`DeviceInfo` 增加 `addedBy?: string; status?: 'active'\|'removed'; rev?: number` | — |
| C0-2 | `src/core/db.ts` | `DB_VERSION` 2 → 3；`upgrade` 中 `oldVersion < 3` 时给 `messages` 建 `by-clientid` 索引（同步 API，勿异步回填）；新增 `listMessagesByClientId(conv, clientId)`；新增 kv 读写 `getSyncRev/setSyncRev`、`getSeqFloor/bumpSeqFloor`；`listMessages` 排序加 `clientId` 兜底 | C0-1 |
| C0-3 | `src/core/sync.ts`（**新文件**） | `enqueueSync / flushSyncQueue / publishSelfSync / receiveSyncPacket / applySnapshot / mergeContact / mergeGroup / mergeSetting / shouldAcceptSync` | C0-1, C0-2 |

**会合点 1**：C0-1~C0-3 合入 `main` 后，UI 轨才能开工（UI 要用 `store` 的新方法）。

### 阶段 1（core 轨）

| # | 文件 | 函数 | 改动 |
|---|---|---|---|
| C1-1 | `src/core/chat.ts` | `sendDM` `sendGroup` `sendSelfNote` | 构造并 `publishSelfSync({op:'msg'})`；`sendSelfNote` 改发 `op:'note'` 的 `SELF_SYNC`（`SELF_NOTE` 保留接收分支以兼容老版本） |
| C1-2 | `src/core/chat.ts` | `receiveEvent` | 在 `:151` 之前插入 `SELF_SYNC` 分支；实现 `receiveSelfSync()`；`SELF_NOTE` 分支改为委托 `receiveSelfSync` 并兼容 |
| C1-3 | `src/core/chat.ts` | `inviteToGroup` `kickFromGroup` `renameGroup` `setGroupAnnouncement` `leaveGroup` `rotateGroupKey` `createGroup` | 每个改完 `putGroup` 之后调用 `enqueueSync({op:'group', act:'put'/'del', ...})` |
| C1-4 | `src/core/contacts.ts` | `addContact` `setRemark` `removeContact` | 同上，`{op:'contact'}` |
| C1-5 | `src/core/device.ts` | `initMyDevice` | 去掉控制密钥生成（`saveControlKey` 不再调用），只分配 deviceId |
| C1-6 | `src/core/device.ts` | `revokeDevice` | 改用**身份私钥签名**（`buildSignedEvent` 已签），body 改为 `{targetDeviceId, rev, by, ts}`；成功后本地 `saveDevices` 标 `removed` 并发 `enqueueSync({op:'device'})` |
| C1-7 | `src/core/device.ts` | `handleDeviceEvent` | `DEVICE_REVOKE` 分支改为：改 `status:'removed'`，从 `setRevoked(true)` 改为**软下线**（只在 UI 顶部条提示）；删掉 `DEVICE_GRANT` / `DEVICE_ROTATE` 分支；`DEVICE_ANNOUNCE` 后 `enqueueSync({op:'snapshot'})` 给对端 |
| C1-8 | `src/core/device.ts` | **删除** `becomeSecondary` `trustControlPub` `takeControl` `myLoginCode` `grantLogin` `pairingInfo` `iAmMain` | — |
| C1-9 | `src/core/handoff.ts` | `approveHandoff` | payload 增加 `deviceId / deviceList / rev`；新设备侧 `waitForHandoff` 回调签名扩为 `(phrase, fromPub, meta)` |
| C1-10 | `src/core/handoff.ts` | `createClaim` | 不改协议；TTL 从 120s 提到 **180s**（国内网络），并在 `waitForHandoff` 暴露 `remainingMs` |
| C1-11 | `src/core/device-pairing.ts` | 整个文件 | **删除** |
| C1-12 | `src/core/config.ts` | `pairingUrl()` | **删除**；`inviteUrl` / `installUrl` / `currentOrigin` 保留不动 |
| C1-13 | `src/core/theme.ts` | `setThemePref` | 增加可选 `broadcast = true`，跨端同步外观（`enqueueSync({op:'setting',key:'theme'})`） |
| C1-14 | `src/core/backup.ts` | `publishBackup` | 降级为「仅新设备冷启动兜底」；`restoreBackupFromRelay` 保留，改为在 `applySnapshot` 收不到时兜底调用 |
| C1-15 | `src/stores/app.ts` | `init` | 移除 `isMain`；新增 `deviceMe`（本机 deviceId）；新增 `syncReady` |
| C1-16 | `src/stores/app.ts` | `startListening` | 新增 `SELF_SYNC` 分发：`op:'msg'/'note'` → `chat.receiveEvent`；`op:'contact'/'group'/'setting'/'device'/'snapshot'` → `sync.receiveSyncPacket`，成功后 `refresh()` + 通知 `syncApplied` 事件（供 UI 显示"已同步"） |
| C1-17 | `src/stores/app.ts` | **删除** `becomeSecondary` `takeControl` `trustControlPub` `myControlPub` `myLoginCode` `grantLogin` `isMain`；**新增** `addDeviceClaim()` `approveAddDevice()` `renameDevice(id,name)` `removeDevice(id)` `deviceList` | — |
| C1-18 | `src/stores/app.ts` | `logout` | 增加「是否同时移出本设备」提示的数据支持（`logoutReason: 'self' \| 'removed'`） |

### 阶段 2（UI 轨，可与阶段 1 后半并行，依赖会合点 1）

| # | 文件 | 改动 |
|---|---|---|
| U2-1 | `src/router.ts` | 删除 `/pair` `/claim` `/grant`；新增 `/add-device`（`views/AddDeviceView.vue`）、`/devices`（`views/DevicesView.vue`） |
| U2-2 | `src/views/AddDeviceView.vue`（**新**） | 由 `ClaimView.vue` 改造：去掉"交接"字样统一为"添加设备"；发起页加倒计时 + 「输入恢复码」次按钮；批准页改文案（§1.2 B3）；成功后提示「通讯录已同步 N 位好友」 |
| U2-3 | `src/views/DevicesView.vue`（**新**） | 由 `MeView.vue:501-528` 的弹层抽出成独立页：列表 / 「添加设备」/ 「移出」二次确认（文案用 §1.2 E2）/ 底部一行诚实说明（§6 口径） |
| U2-4 | `src/views/PairView.vue` | **删除** |
| U2-5 | `src/views/ClaimView.vue` | **删除**（内容并入 U2-2） |
| U2-6 | `src/views/GrantView.vue` | **删除** |
| U2-7 | `src/views/MeView.vue` | 删除 `openPair` / `openDevices` / `doRevoke` / `pairOpen` / `devicesOpen` / `addDevQr` / `addDevPhrase` 等（约 120 行）；「管理我的设备」改为 `router.push('/devices')`，**去掉 `v-if="store.isMain"`**；「在别的设备上继续用」改为「添加设备」`router.push('/add-device')`；「关于恢复码」文案改为指向添加设备 |
| U2-8 | `src/App.vue` | 删除 `store.revoked` 全屏锁定页（`App.vue:267-282`）与 `makeLockQr` / `lockQr` / `lockBusy` / `lockError`，改为**顶部一条不拦截的提示条**「这台设备已被移出，不再接收新消息。要重新使用，请重新添加设备。」+「添加」按钮；欢迎页按钮改为「创建我的身份」/「我已经有身份，添加这台设备」；`showRecovery` / `showGrant` 计算属性清理；`section` 计算属性里 `/pair` `/claim` `/grant` 改成 `/devices` `/add-device` |
| U2-9 | `src/views/RecoveryView.vue` | 保留（作为 `/add-device` 内的兜底子流程），标题改「输入恢复码」 |
| U2-10 | `src/views/MessagesView.vue` | `sessionStorage.nochat_pair_notice` 文案改为「已添加设备，通讯录已同步」；空态引导保留 |
| U2-11 | `src/views/ChatView.vue` | 无逻辑改动（副本消息 `from === myPub` 天然右侧气泡）；新增 `m.syncedFrom` 时的微小角标可选项（P2） |

### 阶段 3（配色：全站暗色整改，UI 轨独立）

**问题盘点**（已核实）：

1. `theme.css` 只有一套浅色 token（`:5-79`）+ 一套暗色覆盖（`:1178-1213`），**暗色只覆盖了颜色变量，没有覆盖"硬编码颜色"**。
2. `.nc-install-scan`（`theme.css:635`）用了 `var(--surface-2, #f7f8fc)`；`.nc-seed-share`（`:642`）用 `var(--surface-1, #fff)`——**`--surface-2` / `--surface-1` 这两个变量在整个文件里从未定义**，暗色下固定渲染成浅色底 → 白底黑字块。
3. `theme.css:1216-1217` 只对 `.nc-tabbar` / `.nc-header` 做了暗色特例，其余半透明底色（overlay / sheet / 输入框 / toast）没有。
4. 5 处 `QRCode.toDataURL(..., { dark:'#2E3A8C', light:'#FFFFFF' })`（`App.vue:61,176`、`MeView.vue:160`、`ClaimView.vue:58`、`AddFriendView.vue:40`）——**`#2E3A8C` 不在当前品牌色板里**（现品牌色是 `--primary-deep: #0A2E8A`），四套色值并存。
5. `--text-inverse` 在暗色下被改成 `#0E1016`（深色），而 `.nc-btn` 的 `color: var(--text-inverse)`（`theme.css:116`）→ **暗色下主按钮变成深底深字**，对比度归零。
6. 各 view 内大量 `stroke="var(--text-secondary)"` 正常，但 `MeView.vue:308` 用了 `var(--text-secondary)` 而 `MessagesView.vue:140` 用 `var(--text-tertiary)`——同一位置两种灰，暗色下深浅不一。

**整改方案（分三步，可单独验收）**：

| # | 文件 | 动作 |
|---|---|---|
| T3-1 | `src/styles/theme.css` | **补齐缺失变量**：在 `:root` 增加 `--surface-1` / `--surface-2`（= `--surface` / `--surface-tint`），暗色块同步覆盖；全文件搜 `var(--surface-[12]` 改为真实变量名 |
| T3-2 | `src/styles/theme.css` | **重建暗色 token 表**（唯一真源）：给每个语义变量在 `:root[data-theme="dark"]` 都有值，**禁止用 `var(--x, #hex)` 的 fallback 写法**（fallback 在暗色下永远是浅色）。逐个核查：`--bg / --bg-subtle / --surface / --surface-raised / --surface-tint / --surface-1 / --surface-2 / --border / --border-strong / --text / --text-secondary / --text-tertiary / --text-inverse / --primary* / --accent / --ember* / --bubble-* / --danger* / --success* / --shadow-*` |
| T3-3 | `src/styles/theme.css` | **修正 `--text-inverse` 语义**：暗色下按钮文字应为 `#0B1220`（深），而按钮底色 `--primary` 在暗色是 `#5B9CFF`（浅蓝）——**这是对的，但 `--text-inverse` 同时被用作"反色文字"和被误用在深底上**。做法：新增 `--on-primary`（按钮上的字）与 `--on-danger`，`.nc-btn` 改用 `--on-primary`；搜索所有 `color: var(--text-inverse)` 的使用点逐个判定 |
| T3-4 | `src/styles/theme.css` | 把散落在 13 个 view 的内联颜色判断聚合成语义类：`.nc-surface-1` `.nc-surface-2` `.nc-border-subtle` `.nc-muted`（已有 `.nc-u-muted`）；**禁止在 view 里写 `var(--x, #hex)`** |
| T3-5 | 全站 grep 校验 | 断言：`src/**/*.vue` 中不再出现裸 `#hex`（二维码颜色除外，见 T3-6）；`theme.css` 中不再出现 `var(--xxx, #hex)` 写法 |
| T3-6 | 新增 `src/core/qr.ts` | 统一二维码色：从 CSS 变量读 `getComputedStyle(document.documentElement).getPropertyValue('--qr-fg')`（新增 `--qr-fg: #0A2E8A` / `--qr-bg: #FFFFFF`，**暗色下 QR 永远保持深色前景 + 白底**，因为摄像头只认对比度），5 处调用统一走 `makeQr()` |
| T3-7 | `src/main.ts` / `index.html` | **首屏防闪白**：`applyTheme()` 目前在 `App.vue onMounted`（`:213`）里才跑，暗色用户会看到一帧白屏。改为在 `index.html` 的 `<head>` 内联 3 行脚本，读 `localStorage['nochat-theme']` 并立即设 `document.documentElement.dataset.theme` |
| T3-8 | 逐页核查清单 | `App.vue`(欢迎页/恢复码页/主壳)、`MessagesView`、`ContactsView`、`RequestsView`、`ChatView`、`GroupView`、`MeView`、`ProfileEditView`、`AddFriendView`、`InviteView`、`RecoveryView`、`AddDeviceView`、`DevicesView` —— **每页暗色下截图对照，逐页签收**（见 §5 A5） |

### 4.1 依赖顺序图

```
C0-1 types.ts
  └─ C0-2 db.ts (v3)
       └─ C0-3 sync.ts
            ├──── 会合点1（core 接口冻结）────┐
            │                                │
   C1-1..C1-9 chat/contacts/device/handoff  U2-1..U2-11 views/router/App
   C1-11..C1-13 删除 pairing 相关            （可与 C1 并行，只依赖 store 签名）
            │                                │
            └──── 会合点2（store 契约冻结）───┘
                         │
                   C1-15..C1-18 stores/app.ts  ← 必须早于 U2 联调
                         │
                   会合点3（联调，三端实测）
                         │
                   T3-1..T3-8 配色（完全独立，可全程并行）
```

### 4.2 并行边界纪律

- **core 工程师**负责 `src/core/**` + `src/stores/app.ts` + `src/tests/**`。**不许碰 `.vue`**。
- **UI 工程师**负责 `src/views/**` + `src/router.ts` + `src/App.vue` + `src/styles/theme.css` + `src/core/qr.ts`（唯一示例外的 core 文件，作为 T3-6 的归属）。**不许碰其余 core**。
- 会合点前必须冻结签名；任何越界改动走 lead 仲裁。

---

## 5. 可验收标准与测试点

### 5.1 验收标准（每条可测）

| ID | 标准 | 怎么测 |
|---|---|---|
| A1 | 新设备从打开到能用，**用户点击 ≤ 3 次**（点「添加设备」→ 扫码 → 老设备点「添加」） | 录屏计数 |
| A2 | 全站只存在 **1 个**"添加设备"入口（`/add-device`），路由表里 **不存在** `/pair` `/claim` `/grant` | `grep` router + 手点 |
| A3 | 任何**一台**已登录设备都能发起「添加设备」，不存在"只有主设备能出码/移人" | 用第 2 台设备重复 A1 |
| A4 | 三台设备（手机/PC/平板）同时在线时，**任一端发出的单聊/群聊消息，另外两端 3 秒内可见**，且发送方自己的界面不出现重复气泡 | 三端实测 + 计数 |
| A5 | 暗色模式下 **13 个页面逐页截图无"白块/深底深字/看不见的图标"** | 逐页截图对照表签收 |
| A6 | `theme.css` 中 **0 处** `var(--x, #hex)` 写法；view 中 **0 处**裸颜色（二维码除外） | `grep -n "var(--[a-z0-9-]*, *#"` 返回空；`grep -n "#[0-9A-Fa-f]\{3,8\}" src/views` 只剩经 `core/qr.ts` 的调用 |
| A7 | 在 PC 上改一个联系人备注，手机与平板 **5 秒内**显示新备注 | 三端实测 |
| A8 | 离线设备上线后 **自动补齐**离线期间的通讯录/群变更，无需任何手动操作 | 断网改备注 → 恢复网络 → 观察 |
| A9 | 移出一台设备后，该设备**不再收到新消息与同步包**，且**不出现全屏锁定**（只显示顶部提示条） | 三端实测 |
| A10 | 三端同时在线时各自 `seq` 不与已接收消息冲突（同一会话内 `clientId` 全局唯一） | 见 T3 |
| A11 | 文件传输助手：手机发的文件，PC 和平板**都能下载** | 三端实测 |
| A12 | 无中心口径文案**逐字存在**于 `/devices` 页（§6 三条） | 文案核查 |

### 5.2 测试点（`src/tests/`）

**新建 `multi-device.test.ts`**

| # | 用例 | 断言 |
|---|---|---|
| T1 | A 端 `sendDM` 后，模拟 B 端（同一 seed 的第二个 identity + 不同 deviceId）投递该 `SELF_SYNC` 事件 | B 端消息列表出现 1 条，`from === myPub`，`convId === 对方pub`，`clientId` 相同 |
| T2 | 同一 `SELF_SYNC` 重复投递 3 次 | B 端只有 1 条 |
| T3 | B 端先收到原始 DM 事件（对方转发/回环），再收到 `SELF_SYNC` 副本 | 只有 1 条（L2 `clientId` 去重生效） |
| T4 | A 端发 seq=5、B 端随后 `nextSeq` | B 端拿到 ≥ 6（`bumpSeqFloor` 生效） |
| T5 | 副本签名者 `ev.pub !== myPub`（伪造） | 直接丢弃，不写库 |
| T6 | 副本 content 用他人 xpub 加密 | `decryptFrom` 抛错 → 丢弃，不崩 |

**新建 `sync-merge.test.ts`**

| # | 用例 | 断言 |
|---|---|---|
| T7 | 两端同时改同一联系人 remark，`rev` 分别为 100 / 200 | 结果为 200 那条 |
| T8 | 删除（`act:'del'`, rev=300）后又收到 `put`（rev=200） | 仍为已删除 |
| T9 | `op:'snapshot'` 发到空设备 | 全量采纳，`contacts.length` 相等 |
| T10 | 群 `keyVersion` 冲突（本机 3，收到 2） | 忽略 v2 |
| T11 | `syncQueue` 在无连接时入队，连接后 flush | 全部发出，顺序不乱 |

**新建 `device-equal.test.ts`**

| # | 用例 | 断言 |
|---|---|---|
| T12 | 任意 deviceId 调 `revokeDevice` | 成功（不再要求控制密钥） |
| T13 | 收到 `DEVICE_REVOKE` 但 `rev` 更旧 | 忽略 |
| T14 | `becomeSecondary` / `takeControl` / `myLoginCode` / `grantLogin` | 模块导出不存在（`import` 报错） |

**新建 `theme-contrast.test.ts`（可跑在 jsdom + 读 theme.css）**

| # | 用例 | 断言 |
|---|---|---|
| T15 | 解析 `:root[data-theme="dark"]` 块 | 每个在 `:root` 中出现的语义变量在 dark 块中都有定义 |
| T16 | 扫描 `theme.css` 全文 | 无 `var(--x, #hex)` fallback 写法 |
| T17 | 对比度：`--text` vs `--surface`、`--on-primary` vs `--primary`、`--text-secondary` vs `--bg` | dark 下对比度 ≥ 4.5:1 |

**改造既有测试**

- `src/tests/pairing.test.ts` → 删除或改为 `handoff` 的 deviceList 用例。
- `src/tests/device-control.test.ts` → 按 §3.4 新语义重写（不再有主副/控制密钥）。
- `src/tests/self-note.test.ts` → 增加 T1/T2 类型的跨设备用例。
- `src/tests/backup.test.ts` → 断言 `publishBackup` 只在冷启动路径调用。

---

## 6. 无中心做不到的（诚实口径 + UI 文案）

### 6.1 三条硬边界

| # | 做不到 | 物理原因 |
|---|---|---|
| N1 | **无法真正远程踢掉一台设备** | 身份 = 12 词，那台设备本地就有完整密钥。没有服务器能"吊销"一个不依赖服务器的身份。所谓"移出"只是**别人不再理它**，它自己仍然能解旧消息、能自娱自乐地发（收不到回音）。 |
| N2 | **没有离线推送** | 应用关着就没人监听中继；中继不是推送服务。除非用户自建推送节点（属"人人都是服务器"路线，非本轮范围）。 |
| N3 | **12 词丢了就是丢了** | 没有任何一方能帮你找回，这是"没有中心"的代价，也是它的价值。 |

### 6.2 唯一的"彻底清场"手段：重置身份

新增（P1）「重置身份」：生成新 12 词 → 换 `edPubHex` → 通讯录里的人**全都不认识这个新号了**，需要重新加好友。
> 这是"我被盗了"的最终手段，代价极大，必须在 UI 里明说。

### 6.3 UI 文案（逐字，不许软化）

**`/devices` 页底部固定说明**：

> **这些设备都在用你的同一个号，消息和通讯录会在它们之间同步。**
> NoChat 没有服务器，所以「移出」只是让这台设备不再同步新消息——它上面已有的旧消息还在。想彻底断开，只能重置身份，代价是通讯录里的人都要重新加一遍。

**移出确认弹层（E2）**：

> 移出后，这台设备不再收到新消息，也不再同步通讯录。
> 但它上面已有的旧消息和你的身份还在，它仍然能离线查看——**我们删不掉它，因为没有中心能替你删**。
> 想彻底断开？用「重置身份」。

**设备列表里"已移出"项**：

> 已移出 · 这台设备不会再同步

**「添加设备」页页脚**：

> 只有你自己的设备才扫这个码。谁拿到它，谁就能用你的号。

**欢迎页恢复码页（A2 底部）**：

> 这 12 个词只出现这一次。丢了它，这个号上的通讯录就再也找不回来，没有人能帮你——包括我们。

**关于"为什么消息可能晚到"（消息页顶部条，离线时）**：

> 现在连不上转话站，消息会在恢复连线后自动补上。

### 6.4 特殊场景的诚实处理

| 场景 | 处理 |
|---|---|
| 用户在两台设备上同时给同一人发消息 | 两条都发出去，`clientId` 不同 → 对方看到两条。**不做自动合并**（微信也是这样） |
| 用户在 A 端删了一个群，B 端正在用 | B 端收到 `op:'group', act:'del'` → 本地删 → 若 B 端正在该群聊天页，返回消息列表并 toast「这个群已在另一台设备上退出」 |
| 移出设备时该设备正好在线 | 收到 `DEVICE_REVOKE` → 顶部提示条 + 立即 `relay.closeSubscription`（停止 `#p` 订阅），不再收新内容 |
| 被移出设备重新"添加" | 与全新设备路径完全一样（走 `/add-device`），不需要特殊通道 |
| 12 词在 B3 传输途中网络断 | `waitForHandoff` TTL 到 → 显示「没连上。让新设备刷新二维码再来一次」，**不泄露任何信息** |

---

## 7. 实施排期建议（给 lead）

| 序 | 内容 | 轨 | 预估 |
|---|---|---|---|
| 1 | 阶段 0（types / db v3 / sync.ts） | core | 0.5 天 |
| 2 | 阶段 1（chat 副本 + 同步钩子 + device 平等化 + 删 pairing） | core | 1.5 天 |
| 3 | 阶段 2（AddDevice / Devices / MeView 瘦身 / App.vue 去锁定页） | UI | 1.5 天（依赖 1） |
| 4 | 阶段 3（配色整改 T3-1..T3-8） | UI | 1 天（**可与其他并行**） |
| 5 | 会合点 3 三端真机联调 + A1~A12 验收 | 共同 | 0.5 天 |

> **建议先做 T3-1 / T3-3 / T3-7 三条配色修复**（半天，风险最低、老板感知最强：白块消失、主按钮可读、暗色不闪白），再进主流程改造。
