# 交付 · 视频 12 页接线（codex · 2026-12-14）

> 依据 `派工单-视频12页接线-给codex-20261214.md`。本轮完成 P0 圈子短视频 5 页 + P1 视频号 7 页的 UI 与核心接线。
> 未提交 git：工作区里同时存在另一条发布线对 `package.json` / `public/version.json` / `sw.ts` / `bootstrap.ts` / `update.ts` / `vite.config.ts` 的改动，按流程留给 Lead 分开提交与复核。

## 一、逐页交付

### P0 圈子短视频 5 页

| 页 | 状态 | 做了什么 | 怎么验收 |
| --- | --- | --- | --- |
| 01 选择视频弹层 | 完成 | 新建 `VideoPickerSheet.vue`：拍摄 / 相册 / 粘贴链接三入口；MediaRecorder `videoBitsPerSecond: 1.5e6`、60 秒自动停；相册读元数据；链接 https 校验；底部“单个视频不超过 60 秒，15 MB 以内”。`CircleView` 顶栏“发视频/链接”改为唤起此面板，旧的 `window.prompt` 与隐藏 file input 已移除。 | 点发视频 → 三入口都能出片；录到 60 秒自动停；取消后无 blob、无发布。 |
| 02 帖子卡视频态 | 完成 | 新建 `PostVideoCard.vue`：深色纯色封面（不伪造 poster）+ 中央播放钮 + 右下 `mm:ss` 时长 + 单行标题 + 点赞/评论/转发操作行。`CircleView` 的本机/收到的视频卡改用它。 | 有时长、有播放钮；点击进全屏；无封面时是纯色块而不是空白。 |
| 03 全屏播放 | 完成 | 新建 `VideoPlayerFull.vue`：fixed 全屏竖屏、`playsinline`、轻点暂停/播放、进度条 + `00:19 / 00:48`、静音开关、双击爱心。“轻点画面暂停 · 双击点赞”提示。 | 进度/暂停/静音/双击点赞都通；iOS Safari 不强制全屏。 |
| 04 下载中骨架 | 完成 | 新建 `VideoSkeleton.vue`；`fetchCircleVideos` 新增 `onProgress({q,received,total,bytes})`，收到每个合法分片回调一次，`bytes` 按清单总大小折算明文进度。骨架显示“已接收 32 / 96 片 · 6.4 MB”。 | 首次进入圈子时看未收齐的视频：数字递增；收齐后自动换可播卡。未收齐时保留骨架到下次刷新。 |
| 05 超 15MB 拒绝 | 完成 | 新建 `VideoTooLargeDialog.vue`：红条 + 文件体积 + “换一个视频/剪短一点”。选文件后本地 `size > VIDEO_MAX_BYTES` 即拦，不进入分片。 | 选 18MB 视频：弹窗出现、无 relay 发布；“换一个”重新开相册。 |

### P1 视频号 7 页

| 页 | 状态 | 做了什么 | 怎么验收 |
| --- | --- | --- | --- |
| 06 视频号入口卡 | 完成 | 新建 `VEntryCard.vue`，挂在 `CircleView` 信息流顶部：标题“视频号 / 只看视频，上下滑着看” + 去看看；下方“我发的视频”最多 3 个本机缩略图。 | 点卡进 `/v`；点缩略图进 `/v?q=...`；没有本机视频时不显示缩略图区块。 |
| 07 全屏竖滑 feed | 完成 | 重写 `VideoFeedView.vue`：`scroll-snap-type: y mandatory` 一屏一条，`IntersectionObserver` 控制当前条播放/离开暂停；顶部返回 + 全部/关注；右侧头像/关注/点赞/评论/分享；左下 @作者/文案/话题/进度条。 | 上下滑只有当前条播放；切 Tab 过滤；`/v?q=` 能定位到指定视频。 |
| 08 双击点赞 | 完成 | `VideoFeedView` 内 300ms 双击手势：中央大爱心关键帧、右侧变红、数字 +1；再双击取消。点赞走 `setCircleLike` + 本地乐观更新，统计只读 `circle:likes`。 | 双击变红、数字加一；再双击取消；离线也能本地记录。 |
| 09 评论抽屉 | 完成 | 新建 `VideoCommentsSheet.vue`：45%~70% 高抽屉、评论列表、空态、底部输入。`core/circle.ts` 新增 `addPublicVideoComment` / `listPublicVideoComments`（明文 JSON + 本机 KV `video:comments:{q}`）。 | 发评论后列表即时出现；空态有提示；不依赖 postKey。 |
| 10 作者主页 | 完成 | 重写 `VideoAuthorView.vue`：封面条 + 圆角方形头像 + 昵称 + NC 号 + 关注；统计“N 视频 / N 获赞”（只读本机 `circle:likes`，按 q/from 去重取最新）；3×3 网格 + 播放/时长角标；点击 `/v?q=`。 | 数字来源可解释；没有粉丝数据就不显示假值；空态正常。 |
| 11 分享面板 | 完成 | 新建 `ShareSheet.vue`：封面/标题/作者/短链；复制链接、转聊天、转圈子、二维码、取消。`CirclePostView` 已接 `nochat_circle_draft` 一次性草稿。 | 复制有 toast；二维码能出；转圈子后发帖页自动带入标题+短链；转聊天复制后进消息页。 |
| 12 游客只读 | 完成 | 新建 `VGuestView.vue`；路由 `/#/v/:pub/:q`。顶部“游客浏览 · 只能看公开视频”；用 `fetchAuthorVideos` 只读拉取并验签；底部“打开 NoChat 看更多 / 不用注册，本地就有身份”。 | 清空站点数据后打开链接仍能看；不写 KV、不建身份、不关注；删 q 后显示“这条视频已不可看”。 |

## 二、核心与路由改动

- `src/core/circle-video.ts`：`fetchCircleVideos` 增加 `onProgress` 回调；`bytes` 改为按 `manifest.size` 折算明文进度。加密、分片、发布语义未改。
- `src/core/circle.ts`：新增公开视频明文评论 `addPublicVideoComment` / `listPublicVideoComments` + `PublicVideoComment` 类型；原 1020 加密评论链路未改。
- `src/router.ts`：
  - `/v`、`/v/:pub` 改为 `shell: 'B'`（全屏，无底栏）。
  - 新增 `video-guest`：`/v/:pub/:q`，`shell: 'B'`，组件 `VGuestView.vue`。
  - 路由契约从 66 条更新为 67 条（`routes.test.ts` 同步）。
- `src/views/CirclePostView.vue`：`onMounted` 读取 `sessionStorage['nochat_circle_draft']`，读完即删。

## 三、验证结果

- `npx vue-tsc --noEmit`：0 错误。
- `pnpm test`：**70 个文件 / 495 个测试全绿**（含新增 `video-ui-contract.test.ts` 3 条 + `circle-video.test.ts` 进度/公开评论 2 条）。
- `npx vite build`：构建成功；`dist/assets/*.js` 中 `wss://` 命中 **0**。
- 新增静态契约：游客页不得出现 `setKV/saveIdentity/toggleFollow/useAppStore`；视频组件不得出现阴影/渐变；三条视频路由均为 `shell: 'B'`。

## 四、已知边界 / 未做

1. **真机摄像头/相册未实测**：当前环境无法授予摄像头权限；MediaRecorder 逻辑按 API 契约实现，需真机点一遍。
2. **骨架不自动续拉**：进度只在本次 `fetchCircleVideos` 查询期间更新；未收齐的卡要下次进入/刷新才继续。需要“边下边涨”的话再加定时 `loadVideos`。
3. **公开评论只发不收**：`addPublicVideoComment` 会发布 1020 明文事件并写本机 KV，但 `receiveCircleEvent` 没有新增公开评论的接收分支；其他设备暂时看不到。需要下一轮补订阅/接收。
4. **作者“获赞”只统计本机已知点赞**，不是全网聚合；没有粉丝数，按派工单要求不造假。
5. **分享“转聊天”** 目前是复制链接后跳 `/messages`，没有联系人选择器；“转圈子”已接草稿。
6. 三端形态差异（PC/平板播放器与评论右栏）按派工单 P2 留到布局批次。

## 五、改动文件

新增：
`src/components/VideoPickerSheet.vue`、`VideoTooLargeDialog.vue`、`PostVideoCard.vue`、`VideoPlayerFull.vue`、`VideoSkeleton.vue`、`VEntryCard.vue`、`ShareSheet.vue`、`VideoCommentsSheet.vue`
`src/views/VGuestView.vue`
`src/tests/video-ui-contract.test.ts`

修改：
`src/views/CircleView.vue`、`VideoFeedView.vue`、`VideoAuthorView.vue`、`CirclePostView.vue`
`src/core/circle-video.ts`、`src/core/circle.ts`
`src/router.ts`、`src/tests/routes.test.ts`、`src/tests/circle-video.test.ts`

跨仓库版本对齐：
`F:\软件开发\NoChat\docs\画布\discussion-canvas.html` 的 About 版本从 `v0.4.0` 改为 `v0.6.1`，与当前 `VERSION`/`public/version.json` 对齐（版本号由并行的发布线升级，本单只负责让守卫转绿）。

---

维护：codex · 2026-12-14
