/**
 * 中文语言包 —— **源语言 / 基准真源**（07 §1.2 P1：画布唯一真源）
 *
 * 规矩：
 * 1. 中文值**逐字**取自画布 `docs/画布/discussion-canvas.html` 屏内文案；画布没有的
 *    功能性文案（错误/aria）必须在 07 §3.5 的 key 表登记来源。
 * 2. 新增词条**先加在这里**，再补其它语言；扩其它语言不许改中文。
 * 3. **身份码 12 词永不进语言包**（见 `identityCode.ts`）：这里只有说明/警告/按钮文案。
 * 4. key 排序：按模块前缀字母序，模块内按画布流程顺序（读起来像一条用户路径）。
 */

export const zhCN = {
  // ── aria / 无障碍（07 §3.1：aria-label 必须进语言包） ──────────────
  'aria.close': '关闭',
  'aria.back': '返回',
  'aria.more': '更多操作',

  // ── common ─────────────────────────────────────────────────────
  'common.ok': '好的',
  'common.cancel': '取消',
  'common.confirm': '确认',
  'common.save': '保存',
  'common.delete': '删除',
  'common.copy': '复制',
  'common.copied': '已复制',
  'common.back': '返回',
  'common.close': '关闭',
  'common.next': '下一步',
  'common.done': '完成',
  'common.retry': '重试',
  'common.refresh': '刷新',
  'common.search': '搜索',
  'common.loading': '加载中…',
  'common.empty': '暂无内容',
  'common.more': '更多',
  'common.unreadOverflow': '99+',
  'common.copyFailed': '复制失败，请长按选择',

  // ── welcome（画布 -1 屏 / 落地页） ───────────────────────────────
  'welcome.tagline': '一种更安静的聊天方式',
  'welcome.claim': '畅快聊天，自由一点',
  'welcome.install': '安装 NoChat 到桌面',
  'welcome.open': '打开 NoChat',
  'welcome.installed': '已安装到桌面',
  'welcome.manualAdd': '手动添加到桌面',
  'welcome.pcQrTip': '手机扫码，把 NoChat 装到手机上',
  'welcome.sellingPoint.noServer': '密文传输不设服务器',
  'welcome.sellingPoint.noCensor': '好友聊天不受监管',
  'welcome.sellingPoint.noBan': '惟一账号永不被封',

  // ── identity（0 屏 / 0.1 屏 / 0.2 屏 / 身份码门禁） ──────────────
  'identity.create.title': '创建/登录身份',
  'identity.create.desc':
    '不依赖手机号、邮箱或任何第三方凭据，你的全球惟一身份由本机独立生成',
  'identity.create.cta': '创建身份',
  'identity.create.have': '我已有身份',
  'identity.code.title': '抄好你的身份码',
  'identity.code.desc': '这 12 个词是你找回身份的唯一凭据，只显示这一次。',
  'identity.code.warn': '请妥善保存，丢失身份码，身份将永远找不回来！',
  'identity.code.checked': '我已经抄好了',
  'identity.code.copy': '复制身份码',
  'identity.code.enter': '进入 NoChat',
  'identity.code.gateHint': '先用刷脸或指纹验证本人',
  'identity.code.notShared': '别截图、别发给任何人——它就是你的身份',
  'identity.import.title': '接入已有身份',
  'identity.import.scan': '扫描身份码',
  'identity.import.manual': '输入身份码',
  'identity.import.paste': '粘贴身份码',
  'identity.import.submit': '接入身份',
  'identity.import.fail': '身份码不对，请对照你抄下的 12 个词重试',
  'identity.fingerprint': '身份指纹',
  'identity.restored': '身份已恢复',

  // ── home（第一屏消息 / 空态） ───────────────────────────────────
  'home.tab.chats': 'NoChat',
  'home.tab.contacts': '通讯录',
  'home.tab.circle': '圈子',
  'home.tab.me': '我',
  'home.self': '发给自己',
  'home.empty.title': '还没有好友',
  'home.empty.desc': '添加 NoChat 好友，开始畅快聊天',
  'home.dnd': '消息免打扰已开启',

  // ── contacts（通讯录 / 新的朋友） ───────────────────────────────
  'contacts.title': '通讯录',
  'contacts.newFriends': '新的朋友',
  'contacts.groups': '群聊',
  'contacts.myFriends': '我的好友',
  'contacts.empty': '通讯录还是空的，先去加个好友吧',

  // ── friend（加好友 / 扫码 / 申请） ──────────────────────────────
  'friend.add.title': '添加好友',
  'friend.add.placeholder': '请输入 NC号',
  'friend.add.search': '查找',
  'friend.add.remark': '备注名（可选）',
  'friend.add.message': '留言',
  'friend.add.send': '发送申请',
  'friend.wait.title': '申请已发出',
  'friend.wait.desc': '等对方同意后，会出现在你的通讯录里。',
  'friend.wait.soft': '慢一点没关系。',
  'friend.scan.title': '扫一扫',
  'friend.scan.hint': '把朋友的身份二维码放进框里',
  'friend.scan.fail': '没识别到二维码，请把二维码完整放进框里，对准后重试。',
  'friend.accept': '接受',
  'friend.ignore': '忽略',
  'friend.request.empty': '新的朋友请求会显示在这里',

  // ── chat（单聊 / 群聊共用） ────────────────────────────────────
  'chat.placeholder': '发消息…',
  'chat.send': '发送',
  'chat.holdToTalk': '按住 说话',
  'chat.holdHint': '松开发送 · 上滑取消',
  'chat.recalled.self': '你撤回了一条消息',
  'chat.recalled.other': '{name} 撤回了一条消息',
  'chat.menu.recall': '撤回',
  'chat.menu.copy': '复制',
  'chat.menu.select': '多选',
  'chat.menu.forward': '转发',
  'chat.menu.quote': '引用',
  'chat.menu.delete': '删除',
  'chat.selection.count': '已选 {n} 条 · 转发 / 删除 / 收藏',
  'chat.status.sending': '发送中…',
  'chat.status.sent': '已送达',
  'chat.status.failed': '发送失败，点击重发',
  'chat.detail.title': '聊天详情',
  'chat.clear.title': '清空聊天记录？',
  'chat.clear.desc': '清空后只删本机记录，对方那边不受影响，且无法恢复。',

  // ── group（群管理全套） ────────────────────────────────────────
  'group.name': '群聊名称',
  'group.notice': '群公告',
  'group.members': '群成员',
  'group.role.owner': '群主',
  'group.role.admin': '管理员',
  'group.role.member': '成员',
  'group.myNickname': '我在本群的昵称',
  'group.qrCode': '群二维码',
  'group.invite': '邀请朋友进群',
  'group.invitePending': '需群主或管理员确认后才入群',
  'group.joinApproval': '入群确认',
  'group.transferOwner': '转让群主',
  'group.dissolve': '解散群聊',
  'group.dissolveDesc': '解散后所有成员都会被移出，聊天将无法继续。',
  'group.memberCount': '{count} 位成员',
  'group.mute': '消息免打扰',
  'group.pinned': '置顶聊天',
  'group.notice.empty': '还没有群公告',

  // ── circle（圈子） ────────────────────────────────────────────
  'circle.newPost': '发圈子',
  'circle.postPlaceholder': '这一刻的想法…',
  'circle.publish': '发表',
  'circle.all': '全部动态',
  'circle.mine': '我的动态',
  'circle.empty.title': '圈子还是空的',
  'circle.empty.desc': '发第一条动态，只有通讯录里的人看得到。',
  'circle.comment': '评论',
  'circle.like': '赞',
  'circle.delete': '删除这条动态',

  // ── me（个人中心） ────────────────────────────────────────────
  'me.title': '我',
  'me.identityCode': '我的身份码',
  'me.myQr': '我的二维码',
  'me.account': '账号与安全',
  'me.privacy': '隐私',
  'me.onlyFriends': '只收好友消息',
  'me.nickname': '昵称',
  'me.avatar': '头像',
  'me.qrSave': '保存图片',
  'me.logout': '退出登录',
  'me.logoutDesc': '退出只是锁上这台设备，聊天记录保留，不删除。',

  // ── settings（设置，含画布「语言」屏） ────────────────────────────
  'settings.title': '设置',
  'settings.notifications': '消息通知',
  'settings.darkMode': '深色模式',
  'settings.theme.light': '浅色',
  'settings.theme.dark': '深色',
  'settings.theme.system': '跟着系统走',
  'settings.language': '语言',
  'settings.language.zhCN': '简体中文',
  'settings.language.en': 'English',
  'settings.autostart': '开机自启',
  'settings.relayStation': '转话站设置',
  'settings.about': '关于 NoChat',
  'settings.clearHistory': '清除聊天记录',
  // 本屏 toast：开关反馈与浏览器通知权限引导（功能文案，07 §3.5）
  'settings.notify.disableHint': '要关掉提醒，请到浏览器设置 → 通知里关掉 NoChat',
  'settings.notify.unsupported': '这个浏览器不支持消息提醒，换 Chrome / Edge 或手机浏览器试试',
  'settings.notify.deniedHint': '浏览器里已关闭提醒，请到浏览器设置 → 通知里打开 NoChat',
  'settings.notify.on': '消息提醒已开启',
  'settings.notify.noPermission': '没拿到提醒权限，可在浏览器设置里打开',
  'settings.notify.permissionError': '提醒权限申请失败，可在浏览器设置里手动打开',
  'settings.darkMode.on': '深色模式已开启',
  'settings.darkMode.off': '深色模式已关闭',

  // ── security（PC 锁屏 / 扫码唤醒 / 远程下线 / 门禁） ──────────────
  'security.viewGate': '验证本人后查看',
  'security.faceOrFinger': '刷脸 / 指纹验证',
  'security.locked': 'NoChat 已锁定',
  'security.wakeByScan': '手机扫码唤醒',
  'security.qrTtl': '二维码 3 分钟有效，刷新可重新生成',
  'security.remoteLogout': '远程下线',
  'security.lastSeen': '上次在线：{time}',
  'security.gateFallback': '验证不可用？改用身份码进入',

  // ── time（只放模板词，格式化交给 Intl，见 format.ts） ──────────────
  'time.today': '今天',
  'time.yesterday': '昨天',
  'time.justNow': '刚刚',
  'time.minutesAgo': '{n} 分钟前',
  'time.hoursAgo': '{n} 小时前',

  // ── error（三段式：发生了什么 → 为什么 → 怎么办，07 §4.3） ─────────
  'error.net.offline': '网络不可用，请检查后重试',
  'error.relay.unreachable': '圈子暂时发不出去，换个转话站',
  'error.input.tooLong': '内容太长了，精简后再试',
  'error.unknown': '操作没成功，请重试',
} as const
