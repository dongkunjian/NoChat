# 交付 · PC 未装 PWA 先走安装引导 + 浏览器关闭清缓存（codex 车道）· 0.6.5

日期：2026-12-14 晚（接 0.6.4 之后）
现场：老板在 PC 上删掉 NoChat PWA 后强制刷新浏览器，打开 `https://mynochat.github.io/NoChat` 仍显示「这台电脑还没有身份 / 请选择一种接入方式」——错误。
要求：
1. PC 上没有 PWA（浏览器标签页）→ 先显示「安装引导页」（把 NoChat 安装到这台电脑）；
2. 已装 PWA（独立窗口）或用户主动选「直接接入」→ 才显示「这台电脑还没有身份」接入页；
3. 缓存管理：关闭浏览器后马上清除缓存。

## 一、改动

### 1. 入口分流（`src/router.ts`）
- `resolveLanding(false, 桌面 UA)`：`/add-device` → **`/install`**（平板保持 `/add-device`，`resolveEntry` 再转 `/install?mode=desktop`）。
- `resolveEntry(false, 桌面/平板 UA)`：一律 `/install?mode=desktop`（手机浏览器仍 `/install`，手机独立窗口仍 `/identity`，有身份仍 `/messages`）。
- 同步更新 `src/tests/routes.test.ts`、`src/tests/compat-matrix.test.ts` 的过时断言。

### 2. PC 安装引导页（`src/views/InstallView.vue`）
- 新增 `standalone`（display-mode standalone/fullscreen 或 navigator.standalone 判定）+ `desktopGuideMode = 桌面 && 非独立窗口 && 未点「直接接入」`。
- 状态 A（未装 PWA 的浏览器标签页）：显示「尚未安装到这台电脑 / 把 NoChat 安装到这台电脑」+ 一键安装按钮（有 beforeinstallprompt 时）+ 按浏览器给出的分步安装流程 + 「暂时不安装？直接接入已有身份（扫码 / 输入身份码）→」次入口。
- 状态 B（已装 PWA 独立窗口，或 `?mode=desktop&login=1`）：显示「这台电脑还没有身份」双卡（扫码 / 出登录码、输入身份码），底部为「已安装到这台电脑 · PWA」或「← 返回安装引导」。
- 安装步骤改用新函数 `desktopInstallInstructions(ua)`（`src/core/install-guide.ts`），按浏览器给出复核后的正确流程：
  - **Edge**：地址栏右侧「应用可用 / 安装」图标 → 安装；或 `⋯ → 应用 → 将此站点作为应用安装`；
  - **Chrome**：地址栏右侧「安装 NoChat」图标；或 `⋮ → 投放、保存和分享 → 将页面安装为应用…`；旧版 `⋮ → 保存并分享 → 创建快捷方式…`（勾选「在窗口中打开」）；
  - **Opera**：地址栏面板安装图标 / 菜单 → 安装为应用；
  - **Firefox / 其他**：明确说明不支持安装 PWA，建议改用 Chrome / Edge，也可直接在浏览器使用。
- `detectInstallGuide` 的 desktop-chromium steps 也改用同一份文案，去掉旧的假文案（“浏览器菜单 →「安装 NoChat」”）。

### 3. 浏览器关闭即清缓存（`src/core/cache-guard.ts` + `src/bootstrap.ts`）
- 新增 `isStandaloneDisplay()`、`purgeOnFreshBrowserSession()`、`installBrowserCloseCleanup()`。
- 非已装 PWA（浏览器标签页）：
  - `pagehide` / `beforeunload` 时立刻 `purgeCaches()`（删所有 Cache Storage + 反注册 SW）；
  - 新开浏览器会话（sessionStorage 无 `nochat:browser-session` 标记）在注册 SW 前再兜底清一次，覆盖 pagehide 异步删除没跑完的情况；
- 已装 PWA（standalone）不清缓存，保留离线能力。
- 原有 `runCacheGuard()`（服务器版本比本包新 → 清缓存并重载一次）保留。

### 4. 测试
- 新增 `src/tests/browser-cache-cleanup.test.ts`（3 条）：非独立窗口注册 pagehide/beforeunload 并在关闭时清缓存 + 反注册 SW；standalone 不注册；新会话只兜底清一次。
- `src/tests/install-guide.test.ts`：静态守卫更新为「PC 两态」；新增 `desktopInstallInstructions` 的 Chrome / Edge / Firefox 断言。
- `src/tests/routes.test.ts`、`src/tests/compat-matrix.test.ts`：入口分流断言更新。

## 二、验收
- `npx vue-tsc --noEmit`：0 错误
- `pnpm test`：**93 文件 / 669 条全绿**（665 + 4）
- `npx vite build`：成功；`dist/assets/*.js` + `dist/index.html` + `dist/sw.js` 的 `wss://` **0**
- Edge headless（本地 dist + CDP）实测：
  - 打开根地址 `/` → 落到 `#/install?mode=desktop`，显示「尚未安装到这台电脑 / 把 NoChat 安装到这台电脑 / 在 Edge 里安装 NoChat 到这台电脑」步骤；**不再显示**「这台电脑还没有身份」（截图 `work/e2e5-pc-install-guide.png`）
  - 点「暂时不安装？直接接入已有身份」→ `#/install?mode=desktop&login=1`，显示「这台电脑还没有身份」+「← 返回安装引导」（截图 `work/e2e5-pc-login-after-skip.png`）
- 版本：0.6.5（package.json / public/version.json / src/core/update.ts / 画布 v0.6.5）

## 三、未做 / 风险
- 真机/真浏览器「删掉 PWA 后重开」与「关闭浏览器后 caches 是否已空」仍需在老板 PC 的 Chrome/Edge 上实测一次（headless 只验证了入口渲染）。
- pagehide/beforeunload 中异步清理属于 best-effort，所以另加了新会话兜底清理。
- 已装 PWA 不清缓存（离线需要）；若已装 PWA 升级，仍走原有 SW 自动更新 + version.json 自愈。

