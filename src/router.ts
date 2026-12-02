import { createRouter, createWebHashHistory, type RouteLocation } from 'vue-router'

// 设备相关的入口只留两个（方案 §2.3）：
//   /add-device  添加设备（新设备出码 + 批准页，取代旧 /pair 与 /claim）
//   /devices     我的设备（列表 + 添加 + 移出，取代 /me 里的设备弹层）
// 已删除：/pair /claim /grant
const routes = [
  { path: '/', redirect: '/messages' },
  { path: '/messages', component: () => import('./views/MessagesView.vue') },
  { path: '/contacts', component: () => import('./views/ContactsView.vue') },
  { path: '/requests', component: () => import('./views/RequestsView.vue') },
  { path: '/add-device', component: () => import('./views/AddDeviceView.vue') },
  { path: '/devices', component: () => import('./views/DevicesView.vue') },
  { path: '/me', component: () => import('./views/MeView.vue') },
  { path: '/chat/:id', component: () => import('./views/ChatView.vue') },
  { path: '/group/:id', component: () => import('./views/GroupView.vue') },
  { path: '/add-friend', component: () => import('./views/AddFriendView.vue') },
  { path: '/invite', component: () => import('./views/InviteView.vue') },
  { path: '/recovery', component: () => import('./views/RecoveryView.vue') },
  { path: '/profile/edit', component: () => import('./views/ProfileEditView.vue') },
  // 老链接兜底：旧的扫码/交接/上线码链接落到唯一入口，不让用户看到空白页
  { path: '/claim', redirect: (to: RouteLocation) => ({ path: '/add-device', query: to.query }) },
  { path: '/pair', redirect: '/devices' },
  { path: '/grant', redirect: '/devices' },
  { path: '/:pathMatch(.*)*', redirect: '/messages' }
]

export default createRouter({
  history: createWebHashHistory(),
  routes
})
