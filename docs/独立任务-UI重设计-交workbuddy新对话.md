# 独立任务书 · NoChat UI 全面重新设计（新对话专用）

> 性质：**独立任务，单独交付，不与 workbuddy 当前「赛道 C（转话站+i18n+分布式研究）」冲突**。
> 请在 workbuddy 里**新开一个对话**，只做这一件事，做完交回即可。
> 起草：deepseekharness（Lead）｜2026-12-13

---

## 0. 你要做什么（一句话）

**重新设计 NoChat 全套 UI 视觉，产出一份可落地的设计稿 + 设计 Token 规范；不改业务代码、不改现有主画布。** 这是纯设计交付，交付完就结束，不参与合流部署。

---

## 1. 环境隔离（硬约束，绝不能碰别人的活）

为避免与赛道 C（workbuddy 当前任务）、赛道 A（Lead 通话）、赛道 B（codex QA）冲突：

- **必须新建独立 worktree + 独立分支**，从基线 `aec76f3` 切出：
  ```powershell
  cd F:\软件开发\NoChat.worktrees\integration
  git worktree add -b ui/redesign-20261213 F:\软件开发\NoChat.worktrees\ui-redesign aec76f3
  ```
  如果 `node_modules` 需要，建 junction 指向 `F:\软件开发\NoChat.worktrees\integration\node_modules`（不要 npm install）。
- **你的 worktree**：`F:\软件开发\NoChat.worktrees\ui-redesign`，分支 `ui/redesign-20261213`。
- **写范围（仅限本 worktree 内）**：
  - `docs/design/` 目录下新建所有设计产物（自己建目录）；
  - 可以**新建**独立的 FigCraft 设计稿文件到 `docs/design/`（如 `NoChat-UI重设计-20261213.figcraft`）。
- **严禁触碰（冻结区）**：
  - 主画布 `docs/墨刀原型-20261212/NoChat-最新版全页面原型-20261212.figcraft`（Lead 刚重建过，90 帧，别动）；
  - `src/**` 任何业务代码（Lead / codex / workbuddy 赛道 C 的地盘）；
  - `src/core/call.ts`、`src/views/CallView.vue`、`src/views/ChatDetailView.vue`、`src/App.vue`（Lead 通话冻结区）；
  - `src/core/config.ts`、`src/i18n/**`（赛道 C 地盘）；
  - `src/tests/**`、`scripts/qa/**`（赛道 B 地盘）。

> 简单说：**你只在 `docs/design/` 里造新东西，其它一律只读参考。**

---

## 2. 设计素材（只读参考，先读懂再动手）

- 现有设计规范：`docs/UI-DESIGN.md`（深靛蓝主色 `#2E3A8C`、服务体系）、`docs/dev-spec/01-UI设计规范.md`。
- 现有画布（只读，不要改）：`docs/墨刀原型-20261212/NoChat-最新版全页面原型-20261212.figcraft`（90 帧，含手机/PC/平板 × 深色/浅色全页面）。
- 画布调色板：
  - 浅色：背景 `#F7F7F9`、文字 `#1A1A1A`、主色 `#2F6FED`、卡片 `#FFFFFF`/`#F7F7F7`、弱化 `#9A9A9A`/`#616161`、页头 `#EDEDED`。
  - 深色：背景 `#10141C`、文字 `#F2F4F8`、主色 `#5B8DFF`、卡片 `#202532`/`#151922`、弱化 `#C2C9D6`/`#8A93A6`。
- 现有代码配色真源：`src/style.css` / 各视图（只读）。当前架构关键页面：身份门禁 `/identity`、添加设备 `/add-device`、消息列表、会话页、通讯录、圈子类、设置、我、字体大小 `/settings/font`、扫一扫 `/add-friend/scan`、NC号 `/add-friend/no`、通话页（语音/视频）。

---

## 3. 交付物（做完这些就算完成）

### 3.1 设计文档 `docs/design/UI重设计-20261213.md`
必须包含：
1. **设计定位与差异化**：沿用"像主流聊天软件一样顺手，但一眼看出不是微信"，说明本次重设计相对现版的改进点（不要推翻信息架构，微信式零学习成本是硬约束）。
2. **完整 Design Token 表**：主色/辅色/语义色、深/浅两套背景与文字、气泡色、圆角、间距、字号阶梯、阴影、动效时长——用 CSS 变量形式给出，可被前端直接落地。
3. **逐页面视觉稿说明**：手机端核心页面（消息列表、会话、通讯录、我、设置、身份门禁、添加设备、扫一扫、NC号、字体大小、语音通话、视频通话）+ PC/平板对应页，每页说清布局分区、字号字重、颜色、间距、状态（默认/空态/加载/错误/深色）。
4. **可访问性**：对比度达标（WCAG AA）、字体缩放 7 档下的布局弹性、深色模式不刺眼。

### 3.2 可视化效果图（二选一，优先 A）
- **A（推荐）**：在 `docs/design/` 下新建**独立** FigCraft 文件 `NoChat-UI重设计-20261213.figcraft`，至少画出手机端浅色 + 深色各 6 个核心页面（消息列表、会话、通讯录、我、身份门禁、通话），每帧 390×844。用 FigCraft MCP bridge（见下）。**不要碰主画布文件**。
- **B（若 FigCraft 不可用）**：用 SVG/HTML 产出静态效果图到 `docs/design/preview/`，每页一个文件。

### 3.3 设计稿自查清单 `docs/design/自查-20261213.md`
对照验收 7 项逐条说明设计是否覆盖（全页面/各端/各状态/深浅色/通话/NC号/扫码）。

---

## 4. FigCraft 使用提示（若走 3.2-A）

- Bridge：`F:\AI智能体团队\程序员WB\figcraft-bridge.mjs`，attach 端口 7979。
- 画节点用 `create_node`，**关键坑**：顶层只允许 `children/closed/document/fields/height/index/name/outline/parent/path/points/props/select/text/type/width/x/y`；**样式全部放 `props`**（如 `props:{"fills":[{"color":"#3366FF","type":"solid"}],"cornerRadius":12,"fontSize":24}`），`fills`/`clip` 不能放顶层。`type` 用小写 `frame/rectangle/text`。文本没有 `sizing` 属性，用 `textAutoResize:'widthAndHeight'`。
- 重活建议写 `.mjs` 脚本批量画（参考 `F:\AI智能体团队\程序员WB\build-frames.mjs`），负载 >30KB 用 `batch '@file'`。

---

## 5. 完成标准

1. `docs/design/` 下三份产物齐全（设计文档、效果图、自查清单）。
2. 设计稿覆盖手机浅/深各核心页 + PC/平板说明，通话页与 NC号/扫码页有专门设计。
3. 全程未触碰 §1 冻结区任何文件（用 `git status` 自查，只应看到 `docs/design/` 新增）。
4. 在 workbuddy 里回报：产出了哪些文件、设计相对现版的核心改进、是否有未决问题。**做完即交回，不参与合流部署。**

---

## 6. 备注

- 不要写任何密钥/密码/token 到设计文档或仓库。
- 中文文件一律 UTF-8。
- 这是独立交付任务，Worktree 留在 `F:\软件开发\NoChat.worktrees\ui-redesign` 即可，Lead 稍后自行查看，你不必 push。
