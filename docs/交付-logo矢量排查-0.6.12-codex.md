date：2026-12-15
# 交付 · Logo 加载慢排查与全站矢量替换（0.6.12）

## 结论
- 主站（index.html + 各视图）早已是设计稿矢量 `public/nc-logo-vector.svg`（favicon / preload / logoSrc 兜底）；
  实测线上首页只请求 1 次 SVG（gzip 13.5KB，解码 32.5KB，1536×1536）。
- **真正的位图 logo 在离线种子页 `public/nochat-seed.html`**：`scripts/build-seed.mjs` 把 175KB 的
  `nc-round-v5.png` 转成 238KB base64 内联了 **3 份**（favicon / `window.__NC_LOGO__` / manifest data URI），
  且 `window.__NC_LOGO__` 的 PNG data URI 会覆盖全部组件的矢量 logo —— 种子里每个 logo `<img>` 都在解码 238KB PNG。
  种子 HTML 因此有约 690KB 是重复的 PNG logo 数据（原 2.76MB）。

## 改了什么
1. `scripts/build-seed.mjs`：内联改为设计稿矢量 `nc-logo-vector.svg`（base64 后 43KB，**只内联 1 份**）；
   favicon 与 manifest 在运行时从同一个 `window.__NC_LOGO__` 生成；去掉单文件里指不到的相对 icon/preload/apple-touch 链接。
2. `vite.config.seed.ts`：`includeAssets` 与 manifest 图标改为 `nc-logo-vector.svg`。
3. `public/nochat-seed.html`：用修好的 `pnpm build:seed` 从当前源码重新生成（2.42MB，0 处 PNG base64，1 处 SVG logo）；
   `file://` 双击与 http 打开均实测 logo 为 `data:image/svg+xml;base64,…`（1536×1536）。
4. `vite.config.ts`：SW 预缓存不再带安装用大 PNG（`nc-round-v5.png` 512 / `nc-maskable-v5.png` 512 / `nc-touch-180.png` 180，约 390KB），
   只预缓存矢量 logo；预缓存 154 项/2979KiB → **150 项/2628KiB**（省 ~351KB）。manifest / apple-touch-icon 仍保留 PNG 引用（PWA/iOS 安装要求位图）。
5. `src/stores/app.ts`、`src/sw.ts`：通知图标/角标从 512 大图（179KB/167KB）改为 `nc-round-192.png`（47KB）。
6. 新增守卫测试 `src/tests/logo-vector-guard.test.ts`（7 条）：SVG 资产本身、index.html、全部 logo 组件、种子构建脚本、种子 HTML、预缓存清单、通知图标。

## 排查覆盖（全站 logo 引用）
- `index.html`（icon/preload=SVG；apple-touch-icon 仍 PNG，iOS 要求）✓
- `App.vue`、`PcShell.vue`、`TabletShell.vue`、`IdentityView.vue`、`InstallView.vue`、`CircleView.vue`、
  `PCCircleView.vue`、`PCContactsView.vue`、`PCMainView.vue`、`PCSettingsView.vue`：`logoSrc = __NC_LOGO__ || nc-logo-vector.svg` ✓
- `nochat-seed.html`：PNG → SVG ✓
- `sw.ts` / `app.ts` 通知图标：512 PNG → 192 PNG ✓
- `public/nc-round-ui.png`（28KB）：无任何代码引用（历史遗留，未删）
- PWA manifest / apple-touch-icon 的 192/512/maskable PNG：安装元数据，浏览器/iOS 要求位图，保留

## 验收
- `vue-tsc` 0；`pnpm test` **100 文件 / 697 条全绿**（含新守卫 7 条）；`pnpm build:seed` 成功；`vite build` 成功；dist 代码 `wss://` 0。
- 线上核验：version.json=0.6.12，index 与新 dist 哈希一致；`/nochat-seed.html` 2.42MB 且 `__NC_LOGO__` 为 SVG。
