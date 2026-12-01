import { createRouter, createWebHashHistory } from 'vue-router'

const routes = [
  { path: '/', redirect: '/messages' },
  { path: '/messages', component: () => import('./views/MessagesView.vue') },
  { path: '/contacts', component: () => import('./views/ContactsView.vue') },
  { path: '/requests', component: () => import('./views/RequestsView.vue') },
  { path: '/pair', component: () => import('./views/PairView.vue') },
  { path: '/claim', component: () => import('./views/ClaimView.vue') },
  { path: '/grant', component: () => import('./views/GrantView.vue') },
  { path: '/me', component: () => import('./views/MeView.vue') },
  { path: '/chat/:id', component: () => import('./views/ChatView.vue') },
  { path: '/group/:id', component: () => import('./views/GroupView.vue') },
  { path: '/add-friend', component: () => import('./views/AddFriendView.vue') },
  { path: '/invite', component: () => import('./views/InviteView.vue') },
  { path: '/recovery', component: () => import('./views/RecoveryView.vue') },
  { path: '/profile/edit', component: () => import('./views/ProfileEditView.vue') }
]

export default createRouter({
  history: createWebHashHistory(),
  routes
})
