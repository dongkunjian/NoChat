# 交付 · 品牌首屏 NC-425/426 接线 + 页面审查 P0 第一批（2026-12-15）

## 一、品牌首屏接线（老板 08:52 定稿「可以接线」）
依据：workbuddy `NC-425/426 品牌首屏-大厂风煽情版`（画布 703 帧）+ 预览图 `ui-redesign/docs/design/preview/品牌首屏-大厂风煽情版-{浅色,深色}.png`。
落点：`src/views/InstallView.vue` 状态 A（`desktopGuideMode`：PC 浏览器未装 PWA）。
- 左栏：眉标「一种更安静的聊天方式」→ H1「想聊就聊 / 去中心化 永不封号」→ 四句愤怒文案 → 蓝字「我们受够了！NoChat！我们的聊天自己做主！」→ 三卖点（密文传输，不设服务器 / 好友聊天，不受监管 / 惟一账号，永不被封，线性图标）→ 页脚「12 词身份码只在本机校验 / v{{VERSION}} · 开源客户端 · 无账号体系」。
- 右栏：logo + NoChat +「畅快聊天，自由一点」→ 主 CTA「安装 NoChat 到这台电脑」（有 `beforeinstallprompt` 一键装；无事件/不可装 → 展开按浏览器步骤，标题「如果浏览器没有弹出安装按钮」/「改用 Chrome / Edge 安装」）→ 副文「从桌面或开始菜单打开，独立窗口运行」→ 次入口「暂时不安装？直接接入已有身份 →」→ 已安装成功态（保留 NC-415）→ **手机安装二维码**（`makeQr(当前站点根地址)` 白底静区 4）+「用手机相机扫一扫，安装到手机」+「扫一扫打开分布式中继页，安装到手机」。
- 状态 B（已装 PWA / `?login=1` / 平板）保持批 1 接入选择（NC-417/418）。
- 实测截图：`work/e2e10-brand-425.png`（1440×900，浅色；深色皮肤未单独做主题切换，沿用现有 light 值）。

## 二、页面审查 P0 第一批（按 DSH 08:52 协调：先修 3 条走不通 → 说法与行为不一致）
1. **P0-1 游客公开视频走不通**：`src/App.vue` 无身份守卫白名单加 `/v`（`['/identity','/add-device','/recovery','/install','/v']`）→ `/v/:pub/:q` 游客只读页不再被重定向到 `/install`。
2. **P0-2 新建身份不监听**：`src/views/IdentityCreateView.vue` `enter()` 补 `store.startListening()` + `store.announceDevice().catch(...)` → 新用户建完身份立即能收消息/好友请求/来电。
3. **P0-3 动态详情假数据**：`src/views/CircleDetailView.vue` 移除 `DEMO` 李舟假动态；先查本机 posts，再按 `core-<q>` 从 `loadCirclePosts()` 找真实远端动态；找不到显示「动态不存在 / 返回圈子」空态；远端动态点赞/评论接 `setCircleLike` / `addCircleComment`（1021/1020）。
4. **说法与行为一致（文案）**：
   - 聊天空态 `chat.empty.desc`（zh-CN/en）去掉「同步到你自己的其他设备」；自聊（文件传输助手）在 `ChatView` 单独用「发给自己的消息会同步到你的其他设备…」；
   - 退群：`group.leave.desc2`、`group.chat.leaveConfirm` 改为「本机的群聊记录会一并清除」（与 `leaveGroup` 删群+删消息行为一致，去掉两套矛盾口径）；
   - 邀请进群：`group.invite.hint` 改为「邀请后对方会直接加入群聊」（与 `inviteToGroup` 立即入群一致，去掉「需群主或管理员确认」假承诺）。

## 三、验证
- `npx vue-tsc --noEmit`：0 错误
- `pnpm test`：**102 文件 / 704 条全绿**（新增 `src/tests/pages-p0-fixes.test.ts` 4 条 + 更新 `install-guide.test.ts` / `batch1-pages.test.ts` 品牌页断言）
- `npx vite build`：成功；dist 代码 `wss://` 0
- Edge headless 实测 `/install`（PC）：品牌首屏 10 项文案全部命中 + 二维码为真码（168×168）；截图 `work/e2e10-brand-425.png`
- 未动 Lead 占用的 `crypto/relay/identity/boot-guard/relay-seed` 与 release 文件；版本仍 0.6.12，等 Lead 0.7.0 统一发版。

## 四、下一批（未做）
- P0 剩余：恢复备份合并消息（`backup/recovery want messages` + `RecoveryView` 消息进度 + `/identity/input` `/add-device`）、假开关（隐私 byNC/byQR/inPlaza/offlineMsg、`account/security` 新设备验证）、消费端越权（`/me`、`/me/qr` 扫一扫，`/recovery` PC/平板拦截）、`/install` 审查旧项（已被批 1 tabletMode 修掉）。
- 假开关需要真实业务接线（按 NC号/二维码/广场可见性、离线消息），可能涉及 core 或协议字段，逐项与 DSH 对齐后做。

