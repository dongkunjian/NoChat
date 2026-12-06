import { createRouter, createWebHashHistory, type RouteRecordRaw, type RouteLocation, type RouteLocationRaw } from 'vue-router'

// 路由总表：与 docs/dev-spec/02-前端架构规格.md §3.2（59 条）逐条对齐。
//
// 说明（重要，别当成漏做）：
//   · 表格里有 16 条已经落到真实组件（既有 12 个视图 + 本次新增 4 个：LockView / MyPhraseView /
//     MyPhraseShowView / ClearDataView）。
//   · 其余 43 条**暂时用 redirect 落到最接近的既有屏**，并带 meta.pending = '待交付组件名'。
//     这样做的原因：本任务的文件级隔离只允许新建 4 个视图，不允许替 ui 模块造 43 个壳，
//     而路由表又必须"先有契约"——否则页面上任何跳转都会 404。
//     ui 模块交付对应 *.vue 后，把该行的 redirect 换成 component 即可，路径/名字/query 都不用动。
//
// 兼容重定向（不算路由，§3.2 表末 4 条）保留在最后。
// 退出语义（A-3 硬红线）：退出 = 锁界面，不删任何记录；唯一删数据入口是 /settings/clear-data。

/** 形态：O=onboarding 壳，M=主壳，B=全屏独立。 */
export type ShellKind = 'O' | 'M' | 'B'

export interface RouteSpec {
  name: string
  path: string
  shell: ShellKind
  /** 已交付组件（懒加载）；与 redirectTo 二选一 */
  component?: () => Promise<unknown>
  /** 未交付时的临时落点（组件交付后删除本字段） */
  redirectTo?: string | ((to: RouteLocation) => RouteLocationRaw)
  /** 待交付的组件名（ui 模块用） */
  pending?: string
  /** 额外 meta（tab / pane / 动作等） */
  meta?: Record<string, unknown>
}

/**
 * 59 条路由的唯一真源（顺序与 02 篇 §3.2 表一致），测试直接断言这张表。
 */
export const ROUTE_SPECS: RouteSpec[] = [
  // ---- 1–11 onboarding / 门禁 ----
  { name: 'welcome', path: '/welcome', shell: 'O', redirectTo: '/messages', pending: 'WelcomeView' },
  { name: 'identity', path: '/identity', shell: 'O', redirectTo: '/messages', pending: 'IdentityView' },
  { name: 'identity-create', path: '/identity/create', shell: 'O', redirectTo: '/messages', pending: 'IdentityCreateView' },
  { name: 'identity-restore', path: '/identity/restore', shell: 'O', redirectTo: '/recovery', pending: 'IdentityRestoreView' },
  { name: 'identity-scan', path: '/identity/scan', shell: 'O', redirectTo: '/recovery', pending: 'IdentityScanView' },
  { name: 'identity-input', path: '/identity/input', shell: 'O', redirectTo: '/recovery', pending: 'IdentityInputView' },
  { name: 'add-device', path: '/add-device', shell: 'O', component: () => import('./views/AddDeviceView.vue') },
  { name: 'recovery', path: '/recovery', shell: 'O', component: () => import('./views/RecoveryView.vue') },
  { name: 'lock', path: '/lock', shell: 'B', component: () => import('./views/LockView.vue'), meta: { fullscreen: true } },
  { name: 'unlock', path: '/unlock', shell: 'B', component: () => import('./views/LockView.vue'), meta: { fullscreen: true } },
  // 退出：只锁界面、保留记录（A-3）。LockView 见到 meta.action='logout' 就先执行 store.logout()
  { name: 'logout', path: '/logout', shell: 'B', component: () => import('./views/LockView.vue'), meta: { fullscreen: true, action: 'logout' } },

  // ---- 12–18 主壳：消息 / 搜索 / 圈子 / 通讯录 ----
  { name: 'messages', path: '/messages', shell: 'M', component: () => import('./views/MessagesView.vue'), meta: { tab: 'messages', pane: 'list' } },
  { name: 'search', path: '/search', shell: 'M', redirectTo: '/messages', pending: 'SearchView' },
  { name: 'circle', path: '/circle', shell: 'M', redirectTo: '/messages', pending: 'CircleView' },
  { name: 'circle-post', path: '/circle/post', shell: 'M', redirectTo: '/messages', pending: 'CirclePostView' },
  { name: 'circle-detail', path: '/circle/:postId', shell: 'M', redirectTo: '/messages', pending: 'CircleDetailView' },
  { name: 'contacts', path: '/contacts', shell: 'M', component: () => import('./views/ContactsView.vue'), meta: { tab: 'contacts' } },
  { name: 'contacts-groups', path: '/contacts/groups', shell: 'M', redirectTo: '/contacts', pending: 'ContactsGroupsView' },

  // ---- 19–25 我 / 资料 / 身份码门禁 ----
  { name: 'me', path: '/me', shell: 'M', component: () => import('./views/MeView.vue'), meta: { tab: 'me' } },
  { name: 'me-qr', path: '/me/qr', shell: 'M', redirectTo: '/me', pending: 'MyQrView' },
  { name: 'me-phrase', path: '/me/phrase', shell: 'M', component: () => import('./views/MyPhraseView.vue') },
  { name: 'me-phrase-reveal', path: '/me/phrase/reveal', shell: 'M', component: () => import('./views/MyPhraseShowView.vue') },
  { name: 'my-profile', path: '/me/profile', shell: 'M', redirectTo: '/me', pending: 'MyProfileView' },
  { name: 'profile-edit', path: '/profile/edit', shell: 'M', component: () => import('./views/ProfileEditView.vue') },
  { name: 'friend-profile', path: '/contacts/:pub', shell: 'M', redirectTo: to => ({ path: '/contacts', query: { c: String(to.params.pub || '') } }), pending: 'FriendProfileView' },

  // ---- 26–32 加好友 / 新的朋友 ----
  { name: 'add-friend', path: '/add-friend', shell: 'M', component: () => import('./views/AddFriendView.vue') },
  { name: 'add-friend-no', path: '/add-friend/no', shell: 'M', redirectTo: '/add-friend', pending: 'AddFriendNoView' },
  { name: 'add-friend-search', path: '/add-friend/search', shell: 'M', redirectTo: to => ({ path: '/add-friend', query: { nc: String(to.query.nc || '') } }), pending: 'FriendSearchView' },
  { name: 'add-friend-send', path: '/add-friend/send', shell: 'M', redirectTo: to => ({ path: '/add-friend', query: { pub: String(to.query.pub || '') } }), pending: 'FriendAddView' },
  { name: 'add-friend-pending', path: '/add-friend/pending', shell: 'M', redirectTo: '/requests', pending: 'FriendPendingView' },
  { name: 'add-friend-scan', path: '/add-friend/scan', shell: 'M', redirectTo: to => ({ path: '/add-friend', query: { result: String(to.query.result || '') } }), pending: 'FriendScanView' },
  { name: 'requests', path: '/requests', shell: 'M', component: () => import('./views/RequestsView.vue') },

  // ---- 33–36 聊天 / 通话 / 群聊 ----
  { name: 'chat', path: '/chat/:convId', shell: 'M', component: () => import('./views/ChatView.vue') },
  { name: 'chat-detail', path: '/chat/:convId/detail', shell: 'M', redirectTo: to => ({ path: `/chat/${String(to.params.convId)}`, query: { pane: 'detail' } }), pending: 'ChatDetailView' },
  { name: 'call', path: '/call/:convId', shell: 'B', redirectTo: to => ({ path: `/chat/${String(to.params.convId)}`, query: { call: '1', video: String(to.query.video || '') } }), pending: 'CallView' },
  { name: 'group', path: '/group/:gid', shell: 'M', component: () => import('./views/GroupView.vue') },

  // ---- 37–49 群资料 / 群管理（组内子页，全部临时落回群聊，参数保留）----
  { name: 'group-info', path: '/group/:gid/info', shell: 'M', redirectTo: groupRedirect('info'), pending: 'GroupInfoView' },
  { name: 'group-manage', path: '/group/:gid/manage', shell: 'M', redirectTo: groupRedirect('manage'), pending: 'GroupManageView' },
  { name: 'group-members', path: '/group/:gid/members', shell: 'M', redirectTo: groupRedirect('members'), pending: 'GroupMembersView' },
  { name: 'group-notice', path: '/group/:gid/notice', shell: 'M', redirectTo: groupRedirect('notice'), pending: 'GroupNoticeView' },
  { name: 'group-notice-edit', path: '/group/:gid/notice/edit', shell: 'M', redirectTo: groupRedirect('notice-edit'), pending: 'GroupNoticeEditView' },
  { name: 'group-name-edit', path: '/group/:gid/name', shell: 'M', redirectTo: groupRedirect('name'), pending: 'GroupNameEditView' },
  { name: 'group-nickname-edit', path: '/group/:gid/nickname', shell: 'M', redirectTo: groupRedirect('nickname'), pending: 'GroupNicknameEditView' },
  { name: 'group-invite', path: '/group/:gid/invite', shell: 'M', redirectTo: groupRedirect('invite'), pending: 'GroupInviteView' },
  { name: 'group-transfer', path: '/group/:gid/transfer', shell: 'M', redirectTo: groupRedirect('transfer'), pending: 'GroupTransferView' },
  { name: 'group-dismiss', path: '/group/:gid/dismiss', shell: 'M', redirectTo: groupRedirect('dismiss'), pending: 'GroupDismissView' },
  { name: 'group-leave', path: '/group/:gid/leave', shell: 'M', redirectTo: groupRedirect('leave'), pending: 'GroupLeaveView' },
  { name: 'group-qr', path: '/group/:gid/qr', shell: 'M', redirectTo: groupRedirect('qr'), pending: 'GroupQrView' },
  { name: 'group-create', path: '/group/new', shell: 'M', redirectTo: '/contacts', pending: 'GroupCreateView' },

  // ---- 50–59 设备 / 设置 / 隐私 / 邀请 / 清数据 ----
  { name: 'devices', path: '/devices', shell: 'M', component: () => import('./views/DevicesView.vue') },
  { name: 'settings', path: '/settings', shell: 'M', redirectTo: '/me', pending: 'SettingsView' },
  { name: 'settings-language', path: '/settings/language', shell: 'M', redirectTo: '/me', pending: 'LanguageView' },
  { name: 'settings-nc', path: '/settings/nc', shell: 'M', redirectTo: '/me', pending: 'NcNumberView' },
  { name: 'settings-network', path: '/settings/network', shell: 'M', redirectTo: '/me', pending: 'NetworkView' },
  { name: 'about', path: '/about', shell: 'M', redirectTo: '/me', pending: 'AboutView' },
  { name: 'account-security', path: '/account/security', shell: 'M', redirectTo: '/me', pending: 'AccountSecurityView' },
  { name: 'privacy', path: '/privacy', shell: 'M', redirectTo: '/me', pending: 'PrivacyView' },
  { name: 'invite', path: '/invite', shell: 'O', component: () => import('./views/InviteView.vue') },
  // 唯一会删聊天记录的入口（A-3）：先抄身份码 → 二次确认 → 清本机数据 → 回欢迎页
  { name: 'clear-data', path: '/settings/clear-data', shell: 'M', component: () => import('./views/ClearDataView.vue'), meta: { danger: true } }
]

/** 群子页统一保留 gid 并带上来源，组件交付后自然被替换掉。 */
function groupRedirect(from: string) {
  return (to: RouteLocation): RouteLocationRaw => ({
    path: `/group/${String(to.params.gid)}`,
    query: { ...to.query, sub: from }
  })
}

/**
 * 每条路由的浏览器标题（02 篇 §3.1 `titleKey` 的落地形态）。
 * 独立成表而不是塞进上面 59 行，是为了让「路由契约」和「文案」分开演进：
 * i18n 模块接管后，把这里换成 t(titleKey) 即可，59 行结构一行都不用动。
 */
export const ROUTE_TITLES: Record<string, string> = {
  welcome: '欢迎来到 NoChat',
  identity: '你的身份',
  'identity-create': '创建身份',
  'identity-restore': '找回身份',
  'identity-scan': '扫码找回',
  'identity-input': '输入身份码',
  'add-device': '添加这台设备',
  recovery: '输入恢复码',
  lock: '已锁定',
  unlock: '扫码唤醒',
  logout: '退出登录',

  messages: '消息',
  search: '搜索',
  circle: '圈子',
  'circle-post': '发动态',
  'circle-detail': '动态详情',
  contacts: '通讯录',
  'contacts-groups': '群聊',

  me: '我',
  'me-qr': '我的二维码',
  'me-phrase': '我的身份码',
  'me-phrase-reveal': '我的身份码',
  'my-profile': '我的资料',
  'profile-edit': '编辑资料',
  'friend-profile': '联系人资料',

  'add-friend': '加好友',
  'add-friend-no': '加好友',
  'add-friend-search': '按 NC号查找',
  'add-friend-send': '发送好友请求',
  'add-friend-pending': '等待通过',
  'add-friend-scan': '扫码加好友',
  requests: '新的朋友',

  chat: '聊天',
  'chat-detail': '聊天详情',
  call: '通话',
  group: '群聊',

  'group-info': '群资料',
  'group-manage': '群管理',
  'group-members': '群成员',
  'group-notice': '群公告',
  'group-notice-edit': '编辑群公告',
  'group-name-edit': '修改群名',
  'group-nickname-edit': '我在本群的昵称',
  'group-invite': '邀请进群',
  'group-transfer': '转让群主',
  'group-dismiss': '解散群聊',
  'group-leave': '退出群聊',
  'group-qr': '群二维码',
  'group-create': '创建群聊',

  devices: '设备与安全',
  settings: '设置',
  'settings-language': '语言',
  'settings-nc': '我的 NC号',
  'settings-network': '网络与转话站',
  about: '关于 NoChat',
  'account-security': '账号与安全',
  privacy: '隐私',
  invite: '加我为好友',
  'clear-data': '清除本机数据'
}

/** 兜底标题：新增路由忘了配标题时不让浏览器标签空着。 */
export const DEFAULT_TITLE = 'NoChat'

function toRecord(spec: RouteSpec): RouteRecordRaw {
  const meta: Record<string, unknown> = {
    shell: spec.shell,
    name: spec.name,
    // titleKey 由 name 派生，i18n 接管后直接按 key 取词条
    titleKey: `route.${spec.name}`,
    title: ROUTE_TITLES[spec.name] || DEFAULT_TITLE,
    ...spec.meta
  }
  if (spec.pending) meta.pending = spec.pending
  const base = { path: spec.path, name: spec.name, meta }
  if (spec.component) return { ...base, component: spec.component } as RouteRecordRaw
  return { ...base, redirect: spec.redirectTo as RouteRecordRaw['redirect'] } as RouteRecordRaw
}

// 老链接兜底：旧的扫码/交接/上线码链接落到唯一入口，不让用户看到空白页。
const compat: RouteRecordRaw[] = [
  { path: '/', redirect: '/messages' },
  { path: '/claim', redirect: (to: RouteLocation) => ({ path: '/add-device', query: to.query }) },
  { path: '/pair', redirect: '/devices' },
  { path: '/grant', redirect: '/devices' },
  { path: '/:pathMatch(.*)*', redirect: '/messages' }
]

export const routes: RouteRecordRaw[] = [...ROUTE_SPECS.map(toRecord), ...compat]

const router = createRouter({
  history: createWebHashHistory(),
  routes
})

// 锁屏门禁（A-3）：锁着的时候只有 /lock /unlock /logout 能进，其余一律回锁屏页——
// 注意这里**只挡界面**，不碰任何数据（数据仍在 IndexedDB，S-7.2-2）。
// 带 ?next= 记住原目标，解锁后回跳（§3.1 守卫第 4 步）。
router.beforeEach((to) => {
  const locked = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('nochat_locked') === '1'
  if (!locked) return true
  if (to.name === 'lock' || to.name === 'unlock' || to.name === 'logout') return true
  // 目标是锁屏自己时不再套 next，否则解锁后会绕回锁屏
  return { name: 'lock', query: { next: to.fullPath } }
})

// 浏览器标题跟随路由（02 篇 §3.1 titleKey）。i18n 接管后这里改成按 titleKey 取词条即可。
router.afterEach((to) => {
  if (typeof document === 'undefined') return
  const title = (to.meta as Record<string, unknown>).title
  document.title = typeof title === 'string' && title ? `${title} · NoChat` : DEFAULT_TITLE
})

export default router
