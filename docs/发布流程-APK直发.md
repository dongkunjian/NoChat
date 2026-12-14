# 发布流程：APK 直发

> 本文说明如何从仓库中的 `android/` Capacitor 工程产出 release APK，并完成签名、校验和公示、下载页字段与版本对照。**本流程是直接分发/侧载，不涉及应用商店上架；本文不表示任何 APK 已经签名、发布或上架。**
>
> **签名材料不在仓库。** keystore（密钥库）、别名密码、密钥密码、发布 token 都不得提交到 Git，也不得写进文档、脚本、构建日志或聊天记录。

## 1. 适用范围与产物关系

- `android/` 是 Capacitor 安卓原生壳，`capacitor.config.ts` 中 `webDir: 'dist'`，`applicationId` 为 `app.nochat.client`。
- APK 内置的是**构建时的 `dist/` 快照**。网页版后续更新不会自动替换已安装 APK 内的 Web 资源，必须重新构建、重新签名并发布新 APK。
- 版本号有三个落点：`package.json`（网页版本）、`public/version.json`（在线版本与协议号）、`android/app/build.gradle`（`versionName` / `versionCode`）。发布前必须对齐。
- 当前 `android/app/build.gradle` 未配置 release `signingConfig`，`assembleRelease` 默认产出**未签名**包；必须经过本文第 5 节的签名步骤后才能分发。

## 2. 前置条件

- Windows 构建机，已安装 Node.js、pnpm、JDK，以及 Android SDK（含 platform 与 build-tools）。
- 本仓库依赖的 Android 配置见 `android/variables.gradle`：`minSdkVersion = 26`、`compileSdkVersion = 37`、`targetSdkVersion = 37`；JDK 版本需满足 Capacitor 9 与 Android Gradle Plugin 的要求。
- 已配置 `ANDROID_HOME`（或 `ANDROID_SDK_ROOT`），并能找到 `build-tools/<版本>/zipalign` 与 `apksigner`。
- 已准备**仓库外**的发布 keystore 与密码管理器。首次生成 keystore 见第 5 节；已有 keystore 时直接复用，不要重新生成。
- 网络可访问 Gradle 依赖仓库；构建机无可疑全局 Gradle 配置或未知插件。

检查环境：

```powershell
node -v
pnpm -v
java -version
echo $env:ANDROID_HOME
Get-ChildItem "$env:ANDROID_HOME\build-tools"
```

## 3. 对齐版本与协议

1. 确认 `package.json` 的 `version` 已递增，运行：

```powershell
node scripts/sync-version.mjs
```

2. 更新 `public/version.json` 的 `notes`（写清用户可见变化），确认 `protocol` 未变；如变更协议，按发布检查清单单独评审。
3. 打开 `android/app/build.gradle`，设置本次发布版本：

```gradle
defaultConfig {
    applicationId "app.nochat.client"
    versionCode <递增的整数>
    versionName "<与 package.json 一致的版本号，例如 0.6.1>"
}
```

- `versionCode` 必须严格大于上一版；Android 用它判断升级。
- 不要随意修改 `applicationId`；修改会被系统视为另一个应用，无法覆盖升级。
- 不要把 `versionName` 写成 `1.0` 之类的占位值后直接发布。
- 版本变更应走正常代码评审；不要把 keystore 路径或密码写进 `build.gradle`。

## 4. 构建 Web 产物并同步到 Android

在仓库根目录执行：

```powershell
pnpm install --frozen-lockfile
pnpm exec vue-tsc --noEmit
pnpm test
pnpm build
pnpm exec cap sync android
```

`pnpm build` 会先做类型检查再执行 `vite build`；`cap sync android` 会把 `dist/` 拷贝到 `android/app/src/main/assets/public`。

构建后先做发布检查清单里的静态检查：

```powershell
$hits = Select-String -Path .\dist\assets\* -Pattern 'wss://' -SimpleMatch
if ($hits) { $hits; throw 'dist/assets 仍含 wss:// 明文，停止发布' }
"dist/assets wss:// 命中数: 0"
```

并确认随包 relay 种子验签通过：

```powershell
pnpm exec vitest run src/tests/relay-seed.test.ts
```

## 5. 生成 release APK 并签名

### 5.1 生成未签名 release APK

```powershell
Set-Location .\android
.\gradlew.bat clean assembleRelease
```

默认产物路径：

```text
android\app\build\outputs\apk\release\app-release-unsigned.apk
```

如果 Gradle 报错，先修复构建问题；不要把未签名包改名后直接发布。

### 5.2 首次创建 keystore（已有则跳过）

keystore 必须放在**仓库外**，例如：

```powershell
$ksDir = Join-Path $env:USERPROFILE ".nochat-keystore"
New-Item -ItemType Directory -Force $ksDir | Out-Null
$ksPath = Join-Path $ksDir "nochat-release.jks"

keytool -genkeypair -v `
  -keystore $ksPath `
  -alias nochat `
  -keyalg RSA -keysize 4096 -validity 10000 `
  -dname "CN=NoChat Release, OU=Direct Distribution, O=NoChat, C=CN"
```

- `keytool` 会提示设置密钥库密码和密钥密码。请使用密码管理器生成并保存高强度随机密码；不要把密码写在命令行参数、脚本或文档里。
- `-dname` 只是证书主题标签；如填写真实姓名/组织，请先确认是否愿意随 APK 公开（证书主题会出现在安装包中）。
- **立刻做离线备份**：keystore 文件 + 两个密码 + 别名。keystore 或密码丢失后无法找回，也无法为同一 `applicationId` 发布可覆盖升级的新版本。
- 后续版本必须使用同一把 keystore；不要因为换机器而重新生成。

> 仓库的 `android/.gitignore` 中 `*.jks` / `*.keystore` 的忽略规则默认是注释状态。不要把 keystore 放进仓库再指望 `.gitignore` 兜底；提交前务必检查 `git status --short`。

### 5.3 对齐并签名

将 `<build-tools版本>` 替换为实际安装的版本（建议 `zipalign` 与 `apksigner` 使用同一版本）：

```powershell
$buildTools = Join-Path $env:ANDROID_HOME "build-tools\<build-tools版本>"
$unsigned = ".\app\build\outputs\apk\release\app-release-unsigned.apk"
$aligned = ".\app\build\outputs\apk\release\app-release-aligned.apk"

& "$buildTools\zipalign.exe" -p -f 4 $unsigned $aligned

$env:NOCHAT_KS_PASS = "<从密码管理器读取，不要写入脚本或 shell 历史>"
$env:NOCHAT_KEY_PASS = "<同上>"

$outDir = Join-Path $env:USERPROFILE "NoChat-releases"
New-Item -ItemType Directory -Force $outDir | Out-Null
$outApk = Join-Path $outDir "NoChat-v<versionName>-<versionCode>-release.apk"
$ksPath = Join-Path $env:USERPROFILE ".nochat-keystore\nochat-release.jks"

& "$buildTools\apksigner.bat" sign `
  --ks $ksPath `
  --ks-key-alias nochat `
  --ks-pass env:NOCHAT_KS_PASS `
  --key-pass env:NOCHAT_KEY_PASS `
  --out $outApk `
  $aligned
```

- 先 `zipalign` 再 `apksigner`；不要在签名后再对齐，否则会破坏签名。
- `--ks-pass env:...` / `--key-pass env:...` 从环境变量读取，避免密码出现在命令行历史；完成后可清除当前会话变量。
- 发布物放在仓库外（示例为 `%USERPROFILE%\NoChat-releases`），不要提交 APK。

### 5.4 验证签名

```powershell
& "$buildTools\apksigner.bat" verify --verbose --print-certs $outApk
```

记录输出中的证书 SHA-256 指纹（`Signer #1 certificate SHA-256 digest`），用于下载页公示。注意区分：

- **APK 文件 SHA-256**：文件内容校验，由 `scripts/apk-checksum.mjs` 生成；
- **签名证书 SHA-256 指纹**：发布者密钥身份，由 `apksigner verify --print-certs` 输出。

两者不能互相替代。

完成签名后回到仓库根目录，后续命令均在根目录执行：

```powershell
Set-Location ..
```

## 6. 产物命名

推荐文件名（避免空格、中文和特殊字符，便于下载与校验）：

```text
NoChat-v<versionName>-<versionCode>-release.apk
```

非官方 fork / 第三方构建必须带有可区分的标记，并显著标注“非官方版本”：

```text
NoChat-v<versionName>-<versionCode>-unofficial-<fork-id>.apk
```

示例（占位，不是已发布产物）：

```text
NoChat-v0.6.1-2-release.apk
NoChat-v0.6.1-2-unofficial-example-fork.apk
```

要求：

- `versionName` 与 `versionCode` 必须与 `android/app/build.gradle` 一致。
- 同一版本重新出包时，递增 `versionCode` 或使用明确的构建后缀；不要用同名文件覆盖已公示的旧包。
- 非官方 fork 的文件名、下载页、应用内“关于”页都要有“非官方版本”说明。

## 7. SHA-256 与 `apk-checksum.json`

使用仓库脚本（只读 APK，不修改 APK，不需要新增 npm 依赖）：

```powershell
node scripts/apk-checksum.mjs "C:\Users\<你>\NoChat-releases\NoChat-v<versionName>-<versionCode>-release.apk" --json
```

脚本会输出文件名、字节大小、可读大小和 SHA-256，并在 APK 同目录生成 `apk-checksum.json`。也可以显式指定输出路径：

```powershell
node scripts/apk-checksum.mjs "C:\path\to\NoChat-v0.6.1-2-release.apk" --json "C:\path\to\apk-checksum.json"
```

`apk-checksum.json` 字段：

```json
{
  "file": "NoChat-v0.6.1-2-release.apk",
  "sizeBytes": 12345678,
  "size": "11.77 MiB",
  "sha256": "<64位小写十六进制>",
  "algorithm": "SHA-256",
  "generatedAt": "<ISO 8601 UTC 时间>"
}
```

发布前用系统工具独立复核一次：

```powershell
Get-FileHash -Algorithm SHA256 "C:\path\to\NoChat-v0.6.1-2-release.apk"
```

Linux/macOS 可用 `sha256sum <apk>`。发布页应同时给出 SHA-256 文本和 `apk-checksum.json` 下载；不要只给网盘短链或二维码而不给校验值。

## 8. 下载页字段

下载页至少列出以下字段；非官方 fork 还应显著标注“非官方版本”：

| 字段 | 填写要求 |
| --- | --- |
| 文件名 | 与上传文件完全一致，例如 `NoChat-v0.6.1-2-release.apk` |
| versionName | 例如 `0.6.1`，与 `package.json`、`build.gradle` 一致 |
| versionCode | 递增整数，与 APK 内一致 |
| protocol | 与 `public/version.json` 的 `protocol` 一致 |
| 构建提交 | 短 SHA 或完整 SHA；标注是否包含未提交改动（发布包应为干净提交） |
| 构建时间 | ISO 8601 带时区，例如 `2026-12-14T16:00:00+08:00` |
| 文件大小 | 字节数 + 可读大小，与 `apk-checksum.json` 一致 |
| APK SHA-256 | 64 位小写十六进制，与脚本/系统工具复核一致 |
| 签名证书 SHA-256 指纹 | `apksigner verify --print-certs` 输出值 |
| applicationId | `app.nochat.client`（fork 如修改则如实标注） |
| minSdk / targetSdk | 与 `android/variables.gradle` 和实际构建一致，当前为 26 / 37 |
| 发布者 | 维护者/组织名称；说明“官方构建”或“非官方版本” |
| 对应源码 | 仓库地址 + 提交 SHA；AGPL-3.0 要求提供对应源码获取方式 |
| 已知限制 | 例如：直发侧载、不经过应用商店；通知能力受系统/浏览器限制；APK 内 Web 资源为构建时快照 |
| 下载链接 | 直链或可验证的发布页；不要只给会过期的中转页 |
| 校验文件 | `apk-checksum.json` 链接 |
| 撤回/回滚说明 | 如版本已撤回，明确标注原因和替代版本 |

## 9. 版本对照

### 9.1 三类分发物对照

| 项目 | 网页 / PWA | 离线种子 | Android APK |
| --- | --- | --- | --- |
| 版本来源 | `public/version.json` | 构建时的 `version.json` | `android/app/build.gradle` 的 `versionName`/`versionCode` + 内置 `dist` |
| 更新方式 | 重新部署；客户端刷新/更新 | 重新生成并分发文件 | 重新构建、签名、出包；用户覆盖安装 |
| 协议号 | `protocol` | 同左 | 同左（内置 Web 资源所用协议） |
| 校验方式 | 部署产物 / 构建证明 | 文件 SHA-256 | APK SHA-256 + 签名证书指纹 |
| 是否经过商店 | 否 | 否 | 否，直发/侧载 |

### 9.2 发布记录表（每次发布填写）

| 发布日 | package.json | public/version.json | protocol | versionName | versionCode | APK 文件 | APK SHA-256 | 构建提交 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 待填写 | 待填写 | 待填写 | 待填写 | 待填写 | 待填写 | 待填写 | 待填写 | 待填写 |

## 10. 回滚与撤回

- 发布前保留上一版 APK、`apk-checksum.json`、证书指纹和下载链接记录。
- 发现严重问题时：先从下载页撤回新 APK 链接，发布公告说明影响范围；不要删除仓库历史或伪造“从未发布”。
- Android 默认拒绝低 `versionCode` 覆盖安装。回滚通常应发布**更高 `versionCode`** 的修复包；如让用户卸载后安装旧版，必须明确告知会清空本地数据且无法用恢复码找回聊天记录。
- 网页版回滚与 APK 回滚分别处理；网页恢复不会改变已安装 APK 内的资源。
- 如果问题涉及 relay 种子，按 `.github/release-template.md` 的 relay-seed 回滚步骤处理；已应用坏种子的客户端无法被远程自动撤销。

## 11. 安全红线

- **签名材料不在仓库**：keystore、密码、别名、token 一律不入库、不入文档、不入日志。
- 不在 `build.gradle`、Gradle 属性文件、CI 配置中硬编码密码；使用密码管理器、本机环境变量或未入库的本地配置。
- 提交前执行 `git status --short`，确认没有 `*.jks`、`*.keystore`、`*.apk`、`keystore.properties`、`local.properties` 或含密码的文件。
- 发布包必须来自干净提交；不要用被修改过的 `dist` 或来历不明的 APK 签名。
- 只使用可信构建机与锁定的依赖；审查 Gradle 插件来源。
- 发布说明只写已发生的事实：**不要写“已签名”“已上架”“已通过审核”**，除非确实完成并有记录。
