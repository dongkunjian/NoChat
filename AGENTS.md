# AGENTS.md · NoChat 工作区入口（每个新窗口先读）

本项目由 codex 全权接管；每个动作可能开新窗口，**不要靠记忆续接，靠接力棒续接**。

## 开工（第一件事）
1. 读 `F:\AI智能体团队\agent-brain\knowledge\NoChat-接力棒.md`
2. 读 `F:\AI智能体团队\agent-brain\knowledge\NoChat-接力日志.md` 最新 1 条
3. 在 `F:\软件开发\NoChat.worktrees\integration` 跑 `git status --short`、`git log --oneline -3`
4. 按接力棒 §4「下一步队列」继续；不要重复已交付项。

## 收工（最后一件件事，回复老板之前）
1. 更新 `NoChat-接力棒.md` 的 §2 现状 / §3 已交付 / §4 下一步 / §5 待确认
2. 在 `NoChat-接力日志.md` 追加一条（做/改/验/交/下一步/待决）
3. 代码有改动 → 写 `docs\交付-<主题>-codex.md`
4. 跑验收门：`npx vue-tsc --noEmit`、`pnpm test`、`npx vite build`、`dist/assets` 的 `wss://` 0 命中
5. 回报老板：结论 + 绝对路径 + 未完成/风险

## 仓库地图
- 活跃代码库：`F:\软件开发\NoChat.worktrees\integration`（dev；有 node_modules）
- 主仓/部署源：`F:\软件开发\NoChat`（有别人未提交改动，**不要动**）
- 设计稿：`F:\软件开发\NoChat.worktrees\ui-redesign\docs\design\NoChat-UI设计-20261213.figcraft`
- 需求/交付/设计规格：`F:\AI智能体团队\2026-12-14\f-nochat\outputs\`
- 功能总览：`outputs\NoChat-功能总览数据.json`（注意快照时间）

## 硬规矩（详见接力棒 §7）
- 始终简体中文；关键节点先确认；未完成不许说已完成。
- 头像圆角方形；零阴影零渐变；主色 `#2F6FED`；字号 11–22。
- i18n 10 个语言包 key 必须对齐；新 UI 暂用中文直写，不擅自加 key。
- 路由契约测试精确计数（当前 67）；新增路由同步改 `routes.test.ts` 和 `ROUTE_TITLES`。
- 新增事件号先确认（1030 已用；MSG_READ=1034 待批）。
- 不提交 `dist/`；`wss://` 在 dist 必须 0；游客页不写 KV。
- 不回滚别人改动；不碰主仓未提交改动；不碰已定稿设计帧。
