import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import './styles/theme.css'
import { i18n } from './i18n' // i18n 挂载：唯一一处入口修改，视图模板不动

createApp(App).use(createPinia()).use(router).use(i18n).mount('#app')
