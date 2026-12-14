import type { CapacitorConfig } from '@capacitor/cli'

// NoChat 安卓原生壳（层 2）：WebView 加载 PWA 构建产物。
// - webDir 指向 vite build 输出（先 pnpm build 再 npx cap sync android）
// - serverscheme：本地 WebView 直接加载 dist 文件，离线可用；中继走 wss 由后端提供。
const config: CapacitorConfig = {
  appId: 'app.nochat.client',
  appName: 'NoChat',
  webDir: 'dist',
  android: {
    // WebView 允许混合内容与远程调试（开发期）
    allowMixedContent: false
  },
  server: {
    // 不填 url：走本地 dist（离线优先）。若要联调远程站点，注释打开：
    // url: 'http://localhost:5173',
    androidScheme: 'https'
  }
}

export default config
