import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './', // 相对路径，适配 GitHub Pages 子路径部署
  plugins: [
    vue(),
    VitePWA({
      // autoUpdate：新版本 SW 自动激活，老用户下次打开就是新版（不会被旧缓存卡住）。
      // 安装到桌面的提示仍由应用内 doInstall() 自行控制，不冲突。
      registerType: 'autoUpdate',
      // manifest 换全新文件名：破 Chromium 已装 PWA 对旧 manifest 的缓存，
      // 让系统重新读取图标地址（否则桌面一直显示旧 logo）。
      manifestFilename: 'nc-manifest-v4.webmanifest',
      includeAssets: ['nc-logo-v4.png'],
      manifest: {
        name: 'NoChat 无聊',
        short_name: 'NoChat',
        description: '去中心化、无账号、端到端加密的熟人聊天工具',
        theme_color: '#2E3A8C',
        background_color: '#FFFFFF',
        display: 'standalone',
        start_url: './',
        scope: './',
        // 换成带版本号的文件名，强制已安装 PWA 重新抓取图标（修复桌面旧 LOGO）。
        // v4 用老板修好的无白边 maskable 图；文件名全新，破操作系统图标缓存。
        icons: [
          { src: 'nc-logo-v4.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // 相对路径，适配 GitHub Pages 子路径部署（/NoChat/）。
        // 用绝对路径 '/index.html' 会错误指向站点根，导致子路径离线导航失效。
        navigateFallback: 'index.html'
      }
    })
  ],
  build: { target: 'es2022' },
  test: {
    environment: 'node',
    setupFiles: ['./src/tests/setup.ts']
  }
} as any)
