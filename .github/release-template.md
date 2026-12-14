# NoChat 发布检查清单

> 适用于网页/PWA、离线种子与 Android APK 直发。发布前复制本清单到发布 issue / PR，逐项勾选；未完成项必须写明原因，不得默认通过。
>
> **红线**：keystore、证书密码、发布 token、个人隐私和未公开的密钥材料不得进入仓库、构建产物、日志或发布页。

## 0. 发布信息

- 版本号（`package.json` / `public/version.json` / `src/core/update.ts` 应一致）：
- 协议号（`public/version.json` 的 `protocol`）：
- 构建提交（short SHA）：
- 发布渠道：网页 / 离线种子 / APK / 镜像
- 发布负责人：
- 回滚负责人：
- 计划发布时间（UTC+8）：

## 1. 版本号与协议号

- [ ] `package.json` 的 `version` 已递增。
- [ ] 已运行 `node scripts/sync-version.mjs`，或确认 `public/version.json` 与 `src/core/update.ts` 已同步。
- [ ] `public/version.json` 的 `version`、`notes` 已更新；`notes` 写清用户可见变化和兼容性说明。
- [ ] `public/version.json` 的 `protocol` 未变；若必须变更，已单独评审、升级协议号、通知各 fork 并补充兼容性说明。
- [ ] `CHANGELOG.md` 已新增对应版本条目，内容与 `version.json` 的 `notes` 一致。
- [ ] `downloads` / `also` 中的镜像地址可访问，且不包含已失效或未经验证的地址。
- [ ] `android/app/build.gradle` 的 `versionName` 与发布版本一致，`versionCode` 已单调递增（APK 发布时必查）。

## 2. 类型检查、测试与构建

- [ ] 依赖按锁文件安装：`pnpm install --frozen-lockfile`。
- [ ] 类型检查通过：`pnpm exec vue-tsc --noEmit`。
- [ ] 全部测试通过：`pnpm test`。
- [ ] 生产构建通过：`pnpm exec vite build`（或 `pnpm build`；它等价于 `vue-tsc --noEmit && vite build`，不要重复跑两遍）。
- [ ] 如发布离线种子：`pnpm build:seed` 成功，并核对 `public/nochat-seed.html` 与根目录产物的哈希一致。
- [ ] `dist/version.json` 的 `version` 与本次发布一致。
- [ ] 如修改图标或 manifest，已同步更新相关文件名和引用（见 README“给维护者”）。
- [ ] 构建证明（Attest build provenance）工作流成功，或明确记录本次不发布构建证明。

## 3. `dist/assets` 的 `wss://` 0 命中

在仓库根目录执行并确认输出为 0 命中：

```powershell
$hits = Select-String -Path .\dist\assets\* -Pattern 'wss://' -SimpleMatch
if ($hits) { $hits; throw 'dist/assets 仍含 wss:// 明文，停止发布' }
"dist/assets wss:// 命中数: 0"
```

- [ ] 上述检查为 **0 命中**。
- [ ] 未通过修改 `dist`、删除检查或仅屏蔽输出等方式绕过检查；问题应在源码/构建阶段修复后重新构建。
- [ ] 已知边界已写入发布说明：该检查只防静态产物中的 `wss://` 明文，不能阻止运行时在 WebSocket Network 面板中看到实际连接地址。

## 4. `relay-seed` 验签

- [ ] `public/relay-seed.json` 为本次要发布的种子，`v=1`、`urls` 全部为 `wss://`，且数量不少于 10。
- [ ] 运行随包验签测试并通过：

```powershell
pnpm exec vitest run src/tests/relay-seed.test.ts
```

- [ ] 测试确认：`public/relay-seed.json` 能被 `src/core/relay-seed.ts` 中内置公钥验签通过；篡改 URL/时间戳的用例失败。
- [ ] 若更换了签名密钥：已确认私钥存放在仓库外，由密钥持有人重新签发，并同步更新内置公钥；仓库和 CI 中没有私钥。
- [ ] 签名私钥、keystore 密码或发布 token 只存放在仓库外的密码管理器/本机环境变量中，未写入 `scripts/`、`public/`、文档或构建产物。

## 5. Android release APK

- [ ] 已确认 `applicationId` 为 `app.nochat.client`，且本次使用同一把发布密钥（换 key 会导致无法覆盖升级）。
- [ ] `android/app/build.gradle` 的 `versionCode` 大于上一版，`versionName` 与 `package.json` 版本保持一致。
- [ ] `pnpm build` 后已执行 `pnpm exec cap sync android`，`android/app/src/main/assets/public` 为本次 `dist` 的最新拷贝。
- [ ] `android\gradlew.bat clean assembleRelease` 成功。
- [ ] 已先用 `zipalign` 对齐，再用 `apksigner` 签名；没有直接分发 `app-release-unsigned.apk`。
- [ ] `apksigner verify --verbose --print-certs <apk>` 通过，并记录证书 SHA-256 指纹。
- [ ] keystore 位于仓库外，密码只从密码管理器/环境变量读取；`git status --short` 中没有 `.jks`、`.keystore`、`keystore.properties` 或密码文件。
- [ ] 已生成校验和：`node scripts/apk-checksum.mjs <apk> --json`，并发布 `apk-checksum.json`。
- [ ] 已在干净设备安装测试；已用“同包名、同签名”的上一版做覆盖安装测试，确认数据保留。卸载重装会清空本地数据，不能当作升级验证。
- [ ] 发布说明未写“已上架”“已通过应用商店审核”等未发生的事实；直发 APK 明确标注为侧载/直接分发。

## 6. 发布物与下载页

- [ ] APK 文件名符合规范：`NoChat-v<versionName>-<versionCode>-release.apk`；非官方 fork 使用 `NoChat-v<versionName>-<versionCode>-unofficial-<fork-id>.apk`。
- [ ] 下载页已列出：文件名、versionName、versionCode、protocol、构建提交、构建时间、文件大小、SHA-256、签名证书 SHA-256 指纹、`applicationId`、`minSdk`/`targetSdk`、发布者/是否官方、对应源码、已知限制。
- [ ] 下载页同时提供 `apk-checksum.json` 或等价的机器可读校验文件。
- [ ] 非官方 fork/镜像已在下载页、文件名、应用首屏或“关于”页显著标注“非官方版本”，并说明与官方入口无隶属或背书关系。
- [ ] 下载页中的版本对照表已更新（网页 / 离线种子 / APK 的版本、协议、校验方式）。
- [ ] 发布物中不含 keystore、密码、token、个人隐私或调试日志。

## 7. 回滚方式

发布前先记录上一版可回滚产物；发布后发现严重问题按以下方式处理：

- [ ] **网页/PWA**：保留并记录上一版已知良好的 `dist` / `gh-dist` 提交；回滚时重新部署该提交。不要用降低 `version.json` 版本号的方式“回滚”，客户端可能忽略低版本并造成版本混乱；如已对外报版本，优先发布更高版本的修复包。
- [ ] **离线种子**：保留上一版 `nochat-seed.html` 及其 SHA-256；撤回新文件并重新分发上一版，同时在发布页说明原因。
- [ ] **APK**：保留上一版 APK、`apk-checksum.json` 和证书指纹；撤回新包链接并发布公告。Android 默认不允许低 `versionCode` 直接覆盖安装，通常需发布更高 `versionCode` 的修复包；卸载后装旧版会丢失本地数据，必须提前告知用户。
- [ ] **relay-seed**：保留上一版 `public/relay-seed.json` 及对应签名；回滚后重新构建/部署。已拉取并应用坏种子的客户端不会被远程自动撤销，需发布新种子并在应用内指导用户恢复默认或手动清理。
- [ ] 回滚后已更新下载页、`CHANGELOG.md` 或发布说明，明确影响范围、数据风险和用户需要执行的操作。
- [ ] 回滚操作已由第二人复核；没有把回滚用的密钥或 token 写入仓库。

## 8. 发布后复核

- [ ] 官方入口可打开，`version.json` 返回新版本，静态资源无 404。
- [ ] 下载页链接、SHA-256、`apk-checksum.json` 与实际文件一致。
- [ ] 至少在一台干净设备和一台旧版本设备上完成冒烟测试。
- [ ] 转话站可连接；种子验签失败时有可理解的提示且不会应用未验签地址。
- [ ] 发布记录已归档：版本、提交、APK、校验和、证书指纹、发布/回滚负责人。