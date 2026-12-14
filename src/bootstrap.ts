// 主应用引导：从 main.ts 动态 import，确保启动守卫已先行放行。
// 这里保留原来的挂载逻辑，一行未改语义。
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import './styles/theme.css'
import { i18n } from './i18n' // i18n 挂载：唯一一处入口修改，视图模板不动

createApp(App).use(createPinia()).use(router).use(i18n).mount('#app')

// 层 1：注册 Service Worker（Web Push 必需；injectManifest 模式下需手动注册）。
// iOS PWA 必须从「主屏幕图标」打开才允许推送；普通标签页注册会被浏览器忽略，不报错。
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => { /* 注册失败不阻断应用 */ })
  })
}
