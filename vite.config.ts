import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './', // 相对路径，适配 GitHub Pages 子路径部署
  plugins: [
    vue(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon-v2.png'],
      manifest: {
        name: 'NoChat 无聊',
        short_name: 'NoChat',
        description: '去中心化、无账号、端到端加密的熟人聊天工具',
        theme_color: '#2E3A8C',
        background_color: '#FFFFFF',
        display: 'standalone',
        start_url: './',
        scope: './',
        // 换成带版本号的文件名，强制已安装 PWA 重新抓取图标（修复桌面旧 LOGO）
        icons: [
          { src: 'icon-v2.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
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
