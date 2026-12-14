# 交付 · 三端布局（codex 车道 · 2026-12-14）

> 批次 4：ENG-06 / ENG-03 / ENG-05 的第一批。基线 `62daa7f`（dev）。
> 范围：`useLayout` + `PcShell` / `TabletShell` + 主壳拆分 + 4 个高频族试点后铺到 12 个高频族。
> 双线边界：未改 DSH 车道文件（`src/core/meet.ts`、`src/core/image.ts`、`src/views/Meet*.vue`、`src/views/VideoFeedView.vue`）。

## 一、做了什么

### 1. 布局判定 `src/composables/useLayout.ts`
- `resolveLayout(width, device)`：
  - `< 768` → phone（单栏 + 底部 Tab）
  - `768–1023` → tablet（顶栏 70 + 列表 248 + 主区）
  - `≥ 1024` → pc（标题栏 38 + 导轨 64 + 列表 300 + 主区 + 资料栏 290）
  - 手机 UA 在 768–1023 仍保持单栏：手机横屏 844 不会突然变两栏。
- `useLayout()`：共享视口 ref，监听 `resize`，按引用计数只挂一个监听器。
- `resolveEntry()`：新统一入口——有身份一律 `/messages`，由视口宽度选壳；无身份仍按 UA 去 `/identity` 或 `/add-device`。
- `resolvePane(path, hasContactQuery)`：纯函数，把路由映射到“中栏归属 / 列表列 / 是否列表页 / 是否居中 / 是否开资料栏 / 是否裸壳”，便于单测。
- `/pc`、`/tablet` 两条老整页路由仍注册可达（书签兼容），但不再作为首启落点。

### 2. 两套布局壳
| 文件 | 尺寸 | 说明 |
| --- | --- | --- |
| `src/layouts/PcShell.vue` | 标题栏 38 / 导轨 64 / 列表 300 / 资料栏 290 | 四槽 `rail / list / main / aside`；`aside` 只在聊天/群聊打开 |
| `src/layouts/TabletShell.vue` | 顶栏 70 / 列表 248 / 主区 flex | 两槽 `list / main`，顶栏右侧放搜索与添加朋友 |

### 3. 主壳拆分（一份页面逻辑三套壳）
- `src/layouts/AppMainLayout.vue`：按 `useLayout()` 在 `PcShell / TabletShell / 手机单栏` 之间切换；手机底部 Tab 与原逻辑一致。
- `src/layouts/AppSideNav.vue`：PC 导轨（消息 / 通讯录 / 圈子 / 遇见 / 我，底部设置）；未读汇总用品牌蓝数字角标，不用红点。
- `src/layouts/AppListPane.vue`：列表列直接复用现有 `MessagesView / ContactsView / CircleView`，另加 `MeNavList / MeetNavList`。
- `src/layouts/AppDetailPane.vue`：共用详情区；两栏以上遇到列表型路由只放占位，**不把列表视图挂第二遍**；手机始终渲染详情。
- `src/layouts/MeNavList.vue`：「我」的列表列（资料头 + 资料/朋友/账号设备入口）。
- `src/layouts/MeetNavList.vue`：「遇见」的列表列（广场 / 想认识我的人 / 遇见设置）。
- `src/components/ChatAside.vue`：PC 右侧资料栏 290（头像/名字、语音/视频、共同好友、群资料入口、免打扰/置顶、查找记录、聊天详情）。免打扰/置顶与 `ChatDetailView` 共用 `nochat-chat-prefs`，两边状态一致。
- 资料栏只在 /chat/:convId、/group/:gid **主屏**出现；/chat/:id/detail、/group/new、群资料/管理/成员/公告等子页不再重复挂资料栏（新建群居中 720）。

### 4. 12 个高频族落点
| 族 | 路由 | 列表列 | 主区 | 资料栏 |
| --- | --- | --- | --- | --- |
| 01 消息 | `/messages` | 消息 | 占位（列表已在左） | — |
| 02 通讯录 | `/contacts` | 通讯录 | 占位 | — |
| 03 聊天 | `/chat/:convId` | 消息 | 聊天 | 290 |
| 21 群聊 | `/group/:gid` | 消息 | 群聊 | 290 |
| 26 圈子 | `/circle` | 圈子 | 占位 | — |
| 27 圈子详情 | `/circle/:postId` | 圈子 | 动态详情 | — |
| 11 我 | `/me` | 我的导航 | 我（居中 720） | — |
| 12 设置 | `/settings` | 我的导航 | 设置（居中 720） | — |
| 33 通话 | `/call/:convId` | — | 裸壳全屏（通话不塞三栏） | — |
| 44 广场 | `/meet` | 遇见导航 | 广场 | — |
| 46 招呼收件箱 | `/meet/hellos` | 遇见导航 | 收件箱 | — |
| 37 好友资料 | `/contacts/:pub` | 通讯录 | 好友资料 | — |

先落 4 个试点（01 / 02 / 03 / 11），壳稳定后按同一张映射表铺到 12 族；没有为 PC/平板复制 `50 族 × 2 = 100` 个新视图。

## 二、`App.vue` / `router.ts` / `theme.css` 改动（按约定单列）

### `src/App.vue`
- 移除内联的 `.nc-shell` 导航/列表/详情/底部 Tab 结构（约 100 行），改为 `<AppMainLayout v-else />`。
- 移除随之失效的 `tabs / section / isListRoute / detailProps / detailCentered / tabActive / goTab` 与 `myAvatar`。
- 冷启动纠偏：有身份卡在入口页时改用 `resolveEntry(true, …)`（统一进 `/messages`）。
- `bareShell` 增加 `/recovery`：恢复页不再被主壳包住。
- 欢迎页、身份门禁、横幅、来电浮层、全局 Toast、镜像提示全部保留原逻辑。

### `src/router.ts`
- 新增并导出 `resolveEntry()`；`/` 与通配落点改用它。
- `resolveLanding()` 原样保留（手机/平板/桌面的 UA 分家口径与兼容矩阵测试不变）。
- 未新增路由，`ROUTE_SPECS` 仍 67 条。

### `src/styles/theme.css`
- 新增 `768–1023` 平板口径（仅作用于 `.nc-tab-shell` 内）：
  - 列表型路由主区显示占位、不重复挂列表；
  - 我/设置/加好友详情居中 720；
  - 两栏隐藏返回箭头。
- PC 侧沿用原有 `≥1024` 的 `.nc-shell__detail--center / --list` 规则，未改数值。

## 三、验收怎么点

1. **PC（≥1024）**
   - 打开 `/messages`：左导轨 64、列表 300、右侧占位；点任一会话 → 主区聊天、右侧资料栏 290。
   - 点「我」→ 中栏我的导航、主区资料页居中；点「设置」→ 设置页居中，导轨只亮齿轮。
   - 点「圈子」→ 列表列圈子流，主区占位；点动态 → 主区详情。
   - 点「遇见」→ 列表列遇见导航，主区广场；点「想认识我的人」→ 主区收件箱。
   - 直接开 `/call/:id`：全屏通话，不套三栏。
2. **平板（768–1023）**
   - 顶栏 70、列表 248；`/messages` 主区占位；点会话进聊天；返回箭头隐藏。
3. **手机（<768 或手机 UA 横屏）**
   - 保持单栏 + 底部四 Tab；`/messages` 必须显示消息列表，不是占位。
4. **兼容**
   - `/pc`、`/pc/contacts`、`/pc/circle`、`/pc/settings`、`/tablet` 仍可打开（旧整页），首启不再落到这些地址。

## 四、验证结果（2026-12-14 17:45）

- `npx vue-tsc --noEmit`：**0 错误**
- `pnpm test`：**73 文件 / 537 条全绿**（基线 72 / 506；新增 `layout.test.ts` 31 条）
- `npx vite build`：**成功**
- `dist/assets/*.js` 中 `wss://`：**0 命中**
- 新增测试覆盖：
  - 断点与手机横屏不误判；
  - `resolveEntry` 有身份统一 `/messages`；
  - 12 个高频族的列表/资料栏/裸壳归属；
  - 列表型路由不重复挂载（PC 占位、手机渲染、resize 后补挂）；
  - 壳尺寸红线 38/64/300/290、70/248；
  - 新布局文件零阴影零渐变。

## 五、未做 / 风险

1. **没有真机/真实浏览器截图验收**：本机没有可用浏览器通道，三端断点靠单测 + 静态尺寸守卫 + 构建验证；视觉像素级仍需一台 PC/平板/手机实看。
2. **`/pc`、`/tablet` 仍是旧整页视图**：正常入口已统一走新壳，但老书签打开还是旧页面（内容可用，尺寸未统一）。如要彻底收口，下一批可把这两条改成重定向到 `/messages` 并删旧视图。
3. **1024 宽四栏偏紧**：导轨 64 + 列表 300 + 资料栏 290 后主区约 370；按设计稿保留资料栏，未做自动收起。若实测拥挤，建议加 `≤1180 隐藏资料栏` 的断点，需要 Lead 定口径。
4. **i18n 未新增 key**：按车道规则新文案用中文直写（消息/通讯录/圈子/遇见/我/设置等）。若要做 10 语言，需要下一批统一补 key 并跑 i18n 完整性测试。
5. **遇见临时对话没有右侧资料栏**：本批 46 只要求收件箱；`/meet/chat/:id` 目前是列表 + 主区，没有 290 资料栏。
6. **共同好友/资料栏数据是现有 store 复用**：没有新增协议、没有新增事件号、没有写服务端。
7. **DSH 车道文件零改动**：`src/core/meet.ts`、`src/core/image.ts`、`src/views/Meet*.vue`、`src/views/VideoFeedView.vue` 未动。

## 六、改动文件

新增：
- `src/composables/useLayout.ts`
- `src/layouts/PcShell.vue`
- `src/layouts/TabletShell.vue`
- `src/layouts/AppMainLayout.vue`
- `src/layouts/AppSideNav.vue`
- `src/layouts/AppListPane.vue`
- `src/layouts/AppDetailPane.vue`
- `src/layouts/MeNavList.vue`
- `src/layouts/MeetNavList.vue`
- `src/components/ChatAside.vue`
- `src/tests/layout.test.ts`

修改：
- `src/App.vue`
- `src/router.ts`
- `src/styles/theme.css`

---
维护：codex · 2026-12-14
---

## 七、三端接线收口（2026-12-14 · workbuddy 592 帧交付后）

依据 workbuddy 交付文档：
- `ui-redesign/docs/design/交回文档-三端50族-给lead-20261214.md`
- `ui-redesign/docs/design/三端补齐交付说明-workbuddy-20261214.md`
- `ui-redesign/docs/design/三端页面矩阵与补齐计划.md`

### 7.1 50 族全部接壳
`src/composables/useLayout.ts` 新增 `LAYOUT_FAMILIES`（50 条，族号 01–04 + 11–56），逐族给出样例路由与归属；`layout.test.ts` 逐族校验：
- 手机单栏 / 平板两栏（70 + 248）/ PC 三栏（38 + 64 + 300 + 主区 + 聊天/群聊资料栏 290）；
- 29 扫一扫、30 扫设备码、33 通话、34 找回身份、35 身份门禁为**裸壳全屏**；
- 其余族必须落在某个列表列 + 主区，不允许 `none`。

### 7.2 详情居中口径
- 通讯录详情、好友资料、共同好友/介绍类：主区居中 720；
- 群资料/群成员/群公告/群二维码/群创建、聊天详情：主区居中 720（群聊主屏仍保留右侧 290 资料栏）；
- 名片详情（`/meet/u/:tempPub`）居中。

### 7.3 扫一扫
`App.vue` 的 `bareShell` 增加 `/add-friend/scan`，PC/平板进入整页相机，不再塞进三栏主区。

### 7.4 总览 UI 行
57 条 UI 行的 `pc` / `tablet` 从「未做」改为：
- 普通族：`已接三端壳 · 共用视图`
- 裸壳族：`已接 · 裸壳全屏`
- 视频号 7 行：`已接 · 三端共用组件（裸壳全屏）`

### 7.5 视频 12 页
workbuddy 已交手机 `NC-VIDEO-01~12`、PC `NC-PC-57~68`、平板 `NC-TAB-57~68`，共 72 帧；代码侧 12 页组件/视图已在 `e411a88` 交付，三端复用同一批组件，容器按裸壳全屏处理。

### 7.6 结论
- ENG-03 / ENG-05 / ENG-25：`impl`（50/50 族已接壳，本地 dev 未部署）。
- CIRCLE-30 / ENG-21：`online`（workbuddy 画布已交）。
- 正在做（wip）清零；未开始仍 5 条（CALL-28 / CIRCLE-28 / SEC-22 / SEC-23 / RELAY-18）。