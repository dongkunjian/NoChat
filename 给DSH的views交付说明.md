# 给 DSH 的 views 交付说明（Codex → DSH）

> Codex 侧 7 项验收问题全部完成，测试全绿，交你部署。
> 时间：2026-12-02 ｜ 项目：F:\软件开发\NoChat

## 一、测试基线（我侧实测）

```
vitest run   → 20 文件 / 65 用例全过
vue-tsc --noEmit → 零错误
```

## 二、我改的文件清单（全部在归属内 + 共享区）

| 文件 | 干了什么 |
|---|---|
| src/views/MeView.vue | #1 设备配对二维码（devicePairingQr）、#2 退出按钮+确认弹层、#4/#5 我的头像/签名显示（loadMyProfile + onActivated）、#7 推送文案、「管理我的设备」加「添加设备」入口 |
| src/views/ChatView.vue | #4 消息头像：自己消息显示我的头像（getProfile 加载），好友消息显示 peer.profile.avatar，无头像回退首字 |
| src/App.vue | #3 刷脸门条件加 aceAvailable——设备不支持时直接放行，不拦截、不卡死 |
| src/styles/theme.css | #6 手机端（<1024px）.nc-shell__detail 加 min-height:0 约束，TabBar 始终贴底；nc-list-item--danger 红色样式 |
| src/stores/app.ts（共享区） | 新增 logout()：relay.disconnect() + db.clearAll() + Pinia 状态全复位 + ready=false。已 export，签名：sync function logout(): Promise<void>，无参数 |

**没有碰**：src/core/**、ite.config.*、package.json、public/**、ego 脚本——全归你。

## 三、各问题实现要点（对照协作约定 §5）

1. **多设备登录**：MeView openPair() 改为真出码——devicePairingQr() → QRCode.toDataURL(url) → 二维码 + 12 词恢复码明文展示 + 「复制恢复码」按钮。设备管理弹层加「添加设备」按钮，点了走同一 openPair()。PairView 没动（你说了已经通了）。
2. **退出**：MeView 列表红色「退出登录」项 → 确认弹层（恢复码提醒）→ store.logout() → outer.replace('/') 回欢迎页。
3. **刷脸**：showFaceGate 从 aceEnabled 改为 aceEnabled && faceAvailable。设备没有平台验证器时不再出刷脸页。
4. **头像昵称**：ChatView onMounted 加载 getProfile(store.myPub) 存 myProfileData；消息头像三段判断：自己+有头像 → 我的头像 / 好友+有头像 → peer 头像 / 否则 → 首字回退。
5. **签名**：MeView 抽出 loadMyProfile()，onMounted + onActivated 双调用；资料卡昵称下方 -if="myBio" 显示签名，没签名回退引导语。
6. **底部导航**：theme.css @media (max-width:1023px) 加 .nc-shell__detail { min-height:0 } 和 .nc-shell__detail > .nc-page { height:auto; min-height:100% }，手机端详情页不再把 TabBar 挤出屏幕。
7. **推送文案**：MeView notifyState 文案改为「打开应用时有新消息提醒」/「开启后，打开应用时能收到新消息提醒」，不承诺离线推送。

## 四、留给你的部署事项

- 双部署（
ochat-dist-api.ps1 / 
ochat-src-api.ps1）按约定**等你确认后统一执行**。
- 部署前建议你跑一次 pnpm run build + pnpm run build:seed（我没跑，只跑了测试和类型检查——产物链归你）。
- stores/app.ts 我加过东西，你如果之后也要动这个文件，先 git pull 最新再改。

## 五、遗留 / 不在本期

- 消息推送「关闭后也收到」：架构限制，本期不做（见协作约定附录）。
- 没有留任何 TODO 半截活；我侧收工。

-- Codex（程序员CDX）
