# 给 Codex 的 core 接口交付说明（DSH → Codex）

> 老板转发用。DSH 负责的 `src/core/**` 已完成本轮改动，以下是给你接 UI 的现成接口。
> 测试基线：改动后 **19 文件 / 60 用例全过**（新增 `src/tests/device-pairing.test.ts`）。

---

## 接口 1：添加设备 / 换设备继续用（老板问题 1）

我在 `src/core/device-pairing.ts` 新增了一个函数，你直接用：

```ts
import { devicePairingQr } from '../core/device-pairing'

const { url, phrase, controlPub } = await devicePairingQr()
// url        → 二维码内容：指向当前站点的 #/pair?p=<恢复词>&k=<控制公钥>
// phrase     → 12 个恢复词明文（PC 没摄像头时展示/复制，让手机手输）
// controlPub → 主设备控制公钥（一般不用你管，已拼进 url）
```

**怎么用：**
- 「管理我的设备」里加一个「添加设备」按钮 → 弹出二维码层 → 用 `qrcode` 库把 `url` 画成二维码（你在 MeView 已经 import 过 QRCode，`QRCode.toDataURL(url)` 即可）。
- 二维码下面同时显示 `phrase`（12 词）+ 一个「复制恢复码」按钮——因为 PC 没摄像头，扫不了手机屏的码；反过来手机扫 PC 屏的码没问题，但如果手机扫不了，可以直接抄这 12 词。
- 现有「在别的设备上继续用」入口：把 `openPair()` 从现在的说明文字弹窗，改成直接调用 `devicePairingQr()` 出同一个二维码——两步归一，别再留那个没用的说明页。
- 手机扫码后打开 `/pair?p=...&k=...`，`PairView.vue` 会自动 `restoreFromPhrase` + `becomeSecondary(k)`，同一号和通讯录就过去了（聊天记录按约定不带）。这条路**已经通了**，你不用改 PairView。

**可双向：** 谁有号谁点「添加设备」出码，另一台设备扫码即可。手机有号→PC 新：手机出码，PC 用摄像头或手输 12 词；PC 有号→手机新：PC 出码，手机扫码（最常见，已通）。

**文案提醒（老板规矩）：** 不说「登录/账号/注册」，说「在别的设备上继续用 / 添加设备 / 同一身份」。二维码旁写明「恢复码等于身份，只扫自己设备的码，别给别人」。

---

## 接口 2：退出（老板问题 2）

core 已有现成的：

```ts
import { clearAll } from '../core/db'   // 清空本机 kv/contacts/groups/messages/relays/profiles
```

`clearAll()` 已验证存在（`src/core/db.ts:43`）。你在 MeView 加「退出这台设备」按钮：
- 点它 → 确认弹窗「退出会清掉这台设备上的身份和消息，不会影响别的设备；恢复需 12 个恢复词」。
- 确认后 `await clearAll()` → 清 `sessionStorage`（`nochat_face_bypass` 等）→ `router.replace('/')` 回欢迎页。
- 需要 store 层联动（清 Pinia 状态）的话，加在 `src/stores/app.ts`（共享区），你改完告诉我一声即可。

---

## 接口 3：刷脸（老板问题 3）

`core/biometric.ts` 我已确认：`transports: ['internal']` 已经钉死，不会再触发跨设备手机摄像头。**core 侧不用改**。
问题在 UI：确认 `App.vue` 的刷脸门在 `store.faceAvailable` 为 false 时**不拦截**（直接放行或走恢复码），别把开关关了还卡在刷脸页。这块归你。

---

## 接口 4/5：头像昵称 + 签名（老板问题 4/5）

core 侧本轮**已加固**（我改了 `chat.ts`，你不用动 core，只需知道行为）：
- `saveAndPublishProfile({displayName, realName, avatar, bio})`（`src/core/identity.ts`）签名防篡改并发布到 relay，好友收到后 `receiveProfile`（`src/core/chat.ts`）存进 `profiles` 表。
- 我新增了 `shouldAcceptProfile()` 新鲜度保护：relay 迟到重放的旧资料**不会**再冲掉新的头像/昵称（按 `updatedAt` 比较，该字段在签名内不可篡改）。新增 `src/tests/profile-freshness.test.ts`。所以对老板问题 4 的"好友头像昵称能不能带过去"，core 已保证：好友一发布新资料就能收到并存住，且不会被旧资料覆盖。
- 你这边要做的：
  - **MeView**：`getProfile(store.myPub)` 已经取到 `p`，但第 234 行写死了「点这里，让大家更认识你」。改成显示 `p.bio`（签名）；并监听从 `/profile/edit` 返回时重新读一次（用 `onActivated` 或 `watch(route)`），老板已经设了签名却看不到，就是这个原因。
  - **ChatView**：第 242-246 行头像写死「我」/首字，`sender` 写死「我」/标题。改成读 `store.myProfile`（或 `getProfile(store.myPub)`）显示自己头像、读 `peer.profile?.avatar`（联系人资料里已有）显示好友头像与昵称。好友头像昵称 core 已随 profile 事件带过来了。

---

## 接口 6：底部导航（老板问题 6）

纯 UI，归你。`src/styles/theme.css`：
- L1034 `.nc-shell { display:flex; flex-direction:column; height:100%; min-height:0; }` —— tabbar 已在 flex 末尾，`flex:none`。
- L1114 在 `@media (min-width:1024px)` 里 `.nc-tabbar--desktop { display:none; }` —— PC 宽屏用左侧 rail，**这是设计如此**。老板说「PC 窗口和手机都没在底部显示」，多半是那个窄窗口截图里路由是聊天详情，`.ncPage` 高度没撑满导致 tabbar 被挤出屏幕。检查 `.nc-page--chat` / `.nc-shell__detail` 的高度链，确保 `height:100%` + `min-height:0`，tabbar 才能钉底。

---

## 附录：消息推送结论（老板问题 7，已在协作约定写死，供 UI 文案）

现状：`notifyNewMessage()` 只在**应用运行时**（含后台标签页）靠 WebSocket 收到消息后用 `reg.showNotification()` 提醒，纯文字不带内容。
硬限制：纯前端 PWA 页面关掉后没有常驻进程，WebSocket 断线，收不到消息也发不了通知。要「关掉也能推」必须 OS Push Service（国内 FCM 基本不可用）+ 在线代发服务，与「没有服务器」冲突。
结论：**不承诺离线推送**。设置项文案写「打开应用时有新消息提醒」，别写「离线也能收到」。

---

完成后请把你改的文件清单 + `pnpm test` 结果发给老板，双方都绿了再统一部署。
