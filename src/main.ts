import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import './styles/theme.css'
import { i18n } from './i18n' // i18n 挂载：唯一一处入口修改，视图模板不动

// 手机端禁用双指缩放：iOS Safari 忽略 viewport 的 user-scalable=no，
// 用 gesturestart 兜底（双指捏合会触发该事件，阻止默认行为即可固定缩放）。
document.addEventListener('gesturestart', (e) => e.preventDefault())
document.addEventListener('gesturechange', (e) => e.preventDefault())

createApp(App).use(createPinia()).use(router).use(i18n).mount('#app')
