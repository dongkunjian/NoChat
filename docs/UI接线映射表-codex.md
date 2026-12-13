# UI 接线映射表（codex 前置物）

> 生成日期：2026-12-13 ｜ 范围：FigCraft 浅色帧 173 个唯一状态 ｜ 仅映射，不改产品代码。
> 来源：figcraft-bridge `frames`（`FIGCRAFT_PORT=7979`，346 帧）｜`ui-redesign/docs/design/新旧编号对照表-20261213.csv`｜`comm-speed/src/router.ts`｜`comm-speed/docs/UI接线书-给codex-20261213.md`（冻结区口径）。
> 说明：编号表未覆盖的欢迎页帧按要求写“待确认”；全局壳/覆盖层/浮层无独立路由，路由列写“—（全局壳，无路由）”。

| 序号 | 设计稿浅色帧名 | 帧ID | 设计稿页面名 | 旧编号 | 目标组件文件 | 路由 name/path | 备注 |
|---:|---|---:|---|---|---|---|---|
| 1 | NC-001｜浅色｜消息列表-有内容 | 470494 | 消息列表-有内容 | 001 | src/views/MessagesView.vue | name: messages；path: /messages | 处置：保留原位 |
| 2 | NC-003｜浅色｜消息列表-空态引导 | 470628 | 消息列表-空态引导 | 003 | src/views/MessagesView.vue | name: messages；path: /messages | 处置：保留原位 |
| 3 | NC-005｜浅色｜消息列表-搜索结果态 | 470690 | 消息列表-搜索结果态 | 005 | src/views/MessagesView.vue | name: messages；path: /messages | 处置：保留原位 |
| 4 | NC-007｜浅色｜消息列表-发起会话菜单 | 470792 | 消息列表-发起会话菜单 | 007 | src/views/MessagesView.vue | name: messages；path: /messages | 处置：保留原位 |
| 5 | NC-009｜浅色｜消息列表-选择联系人弹层 | 470832 | 消息列表-选择联系人弹层 | 009 | src/views/MessagesView.vue | name: messages；path: /messages | 处置：保留原位 |
| 6 | NC-011｜浅色｜搜索页-引导态 | 470884 | 搜索页-引导态 | 011 | src/views/SearchView.vue | name: search；path: /search | 处置：保留原位 |
| 7 | NC-013｜浅色｜搜索页-结果态 | 470906 | 搜索页-结果态 | 013 | src/views/SearchView.vue | name: search；path: /search | 处置：保留原位 |
| 8 | NC-015｜浅色｜聊天详情 | 470964 | 聊天详情 | 015 | src/views/ChatDetailView.vue | name: chat-detail；path: /chat/:convId/detail | 冻结区｜Lead：聊天详情（ChatDetailView）；处置：保留原位 |
| 9 | NC-017｜浅色｜聊天详情-清空确认弹窗 | 471044 | 聊天详情-清空确认弹窗 | 017 | src/views/ChatDetailView.vue | name: chat-detail；path: /chat/:convId/detail | 冻结区｜Lead：聊天详情弹窗（ChatDetailView）；处置：保留原位 |
| 10 | NC-019｜浅色｜聊天详情-删除确认弹窗 | 471072 | 聊天详情-删除确认弹窗 | 019 | src/views/ChatDetailView.vue | name: chat-detail；path: /chat/:convId/detail | 冻结区｜Lead：聊天详情弹窗（ChatDetailView）；处置：保留原位 |
| 11 | NC-021｜浅色｜通讯录列表-有内容 | 471116 | 通讯录列表-有内容 | 021 | src/views/ContactsView.vue | name: contacts；path: /contacts | 处置：保留原位 |
| 12 | NC-023｜浅色｜通讯录列表-空态 | 471222 | 通讯录列表-空态 | 023 | src/views/ContactsView.vue | name: contacts；path: /contacts | 处置：保留原位 |
| 13 | NC-025｜浅色｜通讯录-好友详情 | 471274 | 通讯录-好友详情 | 025 | src/views/FriendProfileView.vue | name: friend-profile；path: /contacts/:pub | 处置：保留原位 |
| 14 | NC-027｜浅色｜群聊列表 | 471324 | 群聊列表 | 027 | src/views/ContactsGroupsView.vue | name: contacts-groups；path: /contacts/groups | 处置：保留原位 |
| 15 | NC-029｜浅色｜我-个人中心 | 471360 | 我-个人中心 | 029 | src/views/MeView.vue | name: me；path: /me | 处置：保留原位 |
| 16 | NC-031｜浅色｜我的资料 | 471516 | 我的资料 | 031 | src/views/MyProfileView.vue | name: my-profile；path: /me/profile | 处置：保留原位 |
| 17 | NC-033｜浅色｜编辑资料 | 471552 | 编辑资料 | 033 | src/views/ProfileEditView.vue | name: profile-edit；path: /profile/edit | 处置：保留原位 |
| 18 | NC-035｜浅色｜编辑资料-头像裁切弹层 | 471598 | 编辑资料-头像裁切弹层 | 035 | src/views/ProfileEditView.vue | name: profile-edit；path: /profile/edit | ProfileEditView 内头像裁切弹层，无独立路由；处置：保留原位 |
| 19 | NC-037｜浅色｜我的二维码 | 471640 | 我的二维码 | 037 | src/views/MyQrView.vue | name: me-qr；path: /me/qr | 处置：保留原位 |
| 20 | NC-039｜浅色｜好友资料-已加好友态 | 471986 | 好友资料-已加好友态 | 039 | src/views/FriendProfileView.vue | name: friend-profile；path: /contacts/:pub | 处置：保留原位 |
| 21 | NC-041｜浅色｜好友资料-等待验证态 | 472042 | 好友资料-等待验证态 | 041 | src/views/FriendProfileView.vue | name: friend-profile；path: /contacts/:pub | 处置：保留原位 |
| 22 | NC-043｜浅色｜好友资料-刚通过态 | 472080 | 好友资料-刚通过态 | 043 | src/views/FriendProfileView.vue | name: friend-profile；path: /contacts/:pub | 处置：保留原位 |
| 23 | NC-045｜浅色｜好友资料-未添加态 | 472102 | 好友资料-未添加态 | 045 | src/views/FriendProfileView.vue | name: friend-profile；path: /contacts/:pub | 处置：保留原位 |
| 24 | NC-047｜浅色｜加好友-NC号输入态 | 472124 | 加好友-NC号输入态 | 047 | src/views/AddFriendNoView.vue | name: add-friend-no；path: /add-friend/no | 判定：REWORK；处置：原位改造 |
| 25 | NC-049｜浅色｜加好友-查找结果态 | 472150 | 加好友-查找结果态 | 049 | src/views/AddFriendNoView.vue | name: add-friend-no；path: /add-friend/no | AddFriendNoView 同页四步之一，无独立路由；处置：保留原位 |
| 26 | NC-051｜浅色｜加好友-发送申请态 | 472180 | 加好友-发送申请态 | 051 | src/views/AddFriendNoView.vue | name: add-friend-no；path: /add-friend/no | AddFriendNoView 同页四步之一；/add-friend/send 为别名；处置：保留原位 |
| 27 | NC-053｜浅色｜加好友-已发出态 | 472220 | 加好友-已发出态 | 053 | src/views/AddFriendNoView.vue | name: add-friend-no；path: /add-friend/no | AddFriendNoView 同页四步之一，无独立路由；处置：保留原位 |
| 28 | NC-055｜浅色｜新的朋友-列表态 | 472244 | 新的朋友-列表态 | 055 | src/views/RequestsView.vue | name: requests；path: /requests | 处置：保留原位 |
| 29 | NC-057｜浅色｜新的朋友-空态 | 472276 | 新的朋友-空态 | 057 | src/views/RequestsView.vue | name: requests；path: /requests | 处置：保留原位 |
| 30 | NC-059｜浅色｜群聊会话-群管理抽屉 | 472298 | 群聊会话-群管理抽屉 | 059 | src/views/GroupView.vue | name: group；path: /group/:gid | GroupView 内群管理抽屉，非 /group/:gid/manage 独立页；处置：保留原位 |
| 31 | NC-061｜浅色｜群聊会话-邀请弹层 | 472370 | 群聊会话-邀请弹层 | 061 | src/views/GroupView.vue | name: group；path: /group/:gid | GroupView 内邀请弹层，非 /group/:gid/invite 独立页；处置：保留原位 |
| 32 | NC-063｜浅色｜群资料 | 472406 | 群资料 | 063 | src/views/GroupInfoView.vue | name: group-info；path: /group/:gid/info | 处置：保留原位 |
| 33 | NC-065｜浅色｜群管理-群主态 | 472514 | 群管理-群主态 | 065 | src/views/GroupManageView.vue | name: group-manage；path: /group/:gid/manage | 处置：保留原位 |
| 34 | NC-067｜浅色｜群管理-非群主态 | 472584 | 群管理-非群主态 | 067 | src/views/GroupManageView.vue | name: group-manage；path: /group/:gid/manage | 处置：保留原位 |
| 35 | NC-069｜浅色｜群成员管理-列表态 | 472608 | 群成员管理-列表态 | 069 | src/views/GroupMembersView.vue | name: group-members；path: /group/:gid/members | 处置：保留原位 |
| 36 | NC-071｜浅色｜群成员管理-空态 | 472658 | 群成员管理-空态 | 071 | src/views/GroupMembersView.vue | name: group-members；path: /group/:gid/members | 处置：保留原位 |
| 37 | NC-073｜浅色｜群公告-有内容态 | 472682 | 群公告-有内容态 | 073 | src/views/GroupNoticeView.vue | name: group-notice；path: /group/:gid/notice | 处置：保留原位 |
| 38 | NC-075｜浅色｜群公告-空态 | 472706 | 群公告-空态 | 075 | src/views/GroupNoticeView.vue | name: group-notice；path: /group/:gid/notice | 处置：保留原位 |
| 39 | NC-077｜浅色｜编辑群公告 | 472730 | 编辑群公告 | 077 | src/views/GroupNoticeEditView.vue | name: group-notice-edit；path: /group/:gid/notice/edit | 处置：保留原位 |
| 40 | NC-079｜浅色｜修改群名 | 472752 | 修改群名 | 079 | src/views/GroupNameEditView.vue | name: group-name-edit；path: /group/:gid/name | 处置：保留原位 |
| 41 | NC-081｜浅色｜我在本群的昵称 | 472784 | 我在本群的昵称 | 081 | src/views/GroupNicknameEditView.vue | name: group-nickname-edit；path: /group/:gid/nickname | 处置：保留原位 |
| 42 | NC-083｜浅色｜邀请进群-列表态 | 472816 | 邀请进群-列表态 | 083 | src/views/GroupInviteView.vue | name: group-invite；path: /group/:gid/invite | 处置：保留原位 |
| 43 | NC-085｜浅色｜邀请进群-空态 | 472856 | 邀请进群-空态 | 085 | src/views/GroupInviteView.vue | name: group-invite；path: /group/:gid/invite | 处置：保留原位 |
| 44 | NC-087｜浅色｜转让群主-选择态 | 472878 | 转让群主-选择态 | 087 | src/views/GroupTransferView.vue | name: group-transfer；path: /group/:gid/transfer | 处置：保留原位 |
| 45 | NC-089｜浅色｜转让群主-确认弹窗 | 472918 | 转让群主-确认弹窗 | 089 | src/views/GroupTransferView.vue | name: group-transfer；path: /group/:gid/transfer | 处置：保留原位 |
| 46 | NC-091｜浅色｜转让群主-空态 | 472946 | 转让群主-空态 | 091 | src/views/GroupTransferView.vue | name: group-transfer；path: /group/:gid/transfer | 处置：保留原位 |
| 47 | NC-093｜浅色｜解散群聊-确认弹窗 | 472968 | 解散群聊-确认弹窗 | 093 | src/views/GroupDismissView.vue | name: group-dismiss；path: /group/:gid/dismiss | 处置：保留原位 |
| 48 | NC-095｜浅色｜群二维码 | 473014 | 群二维码 | 095 | src/views/GroupQrView.vue | name: group-qr；path: /group/:gid/qr | 处置：保留原位 |
| 49 | NC-097｜浅色｜创建群聊-选择态 | 473340 | 创建群聊-选择态 | 097 | src/views/GroupCreateView.vue | name: group-create；path: /group/new | 处置：保留原位 |
| 50 | NC-099｜浅色｜创建群聊-空态 | 473392 | 创建群聊-空态 | 099 | src/views/GroupCreateView.vue | name: group-create；path: /group/new | 处置：保留原位 |
| 51 | NC-101｜浅色｜我的设备 | 473414 | 我的设备 | 101 | src/views/DevicesView.vue | name: devices；path: /devices | 判定：REWORK；处置：原位改造 |
| 52 | NC-103｜浅色｜我的设备-空态 | 473460 | 我的设备-空态 | 103 | src/views/DevicesView.vue | name: devices；path: /devices | 处置：保留原位 |
| 53 | NC-105｜浅色｜设置 | 473480 | 设置 | 105 | src/views/SettingsView.vue | name: settings；path: /settings | 处置：保留原位 |
| 54 | NC-107｜浅色｜设置-语言胶囊展开 | 473566 | 设置-语言胶囊展开 | 107 | src/views/SettingsView.vue | name: settings；path: /settings | SettingsView 内目标语言胶囊展开态，无独立路由；处置：保留原位 |
| 55 | NC-109｜浅色｜语言 | 473616 | 语言 | 109 | src/views/SettingsLanguageView.vue | name: settings-language；path: /settings/language | 处置：保留原位 |
| 56 | NC-111｜浅色｜我的NC号-展示态 | 473668 | 我的NC号-展示态 | 111 | src/views/NcEditView.vue | name: settings-nc；path: /settings/nc | 处置：保留原位 |
| 57 | NC-113｜浅色｜我的NC号-公布成功态 | 473694 | 我的NC号-公布成功态 | 113 | src/views/NcEditView.vue | name: settings-nc；path: /settings/nc | NcEditView 已公布态，无独立路由；处置：保留原位 |
| 58 | NC-115｜浅色｜外观 | 473718 | 外观 | 115 | src/views/AppearanceView.vue | name: settings-appearance；path: /settings/appearance | 处置：保留原位 |
| 59 | NC-117｜浅色｜字体大小 | 473744 | 字体大小 | 117 | src/views/FontSizeView.vue | name: settings-font；path: /settings/font | 处置：保留原位 |
| 60 | NC-119｜浅色｜网络与转话站 | 473780 | 网络与转话站 | 119 | src/views/NetworkView.vue | name: settings-network；path: /settings/network | 处置：保留原位 |
| 61 | NC-121｜浅色｜网络-缺口提示态 | 473854 | 网络-缺口提示态 | 121 | src/views/NetworkView.vue | name: settings-network；path: /settings/network | NetworkView 缺口提示态，无独立路由；处置：保留原位 |
| 62 | NC-123｜浅色｜关于 NoChat | 473878 | 关于 NoChat | 123 | src/views/AboutView.vue | name: about；path: /about | 处置：保留原位 |
| 63 | NC-125｜浅色｜账号与安全 | 473946 | 账号与安全 | 125 | src/views/AccountSecurityView.vue | name: account-security；path: /account/security | 判定：REWORK；处置：原位改造 |
| 64 | NC-127｜浅色｜隐私 | 473986 | 隐私 | 127 | src/views/PrivacyView.vue | name: privacy；path: /privacy | 处置：保留原位 |
| 65 | NC-129｜浅色｜清除本机数据-第一步 | 474028 | 清除本机数据-第一步 | 129 | src/views/ClearDataView.vue | name: clear-data；path: /settings/clear-data | 处置：保留原位 |
| 66 | NC-131｜浅色｜清除本机数据-第二步 | 474062 | 清除本机数据-第二步 | 131 | src/views/ClearDataView.vue | name: clear-data；path: /settings/clear-data | 判定：REWORK；处置：原位改造 |
| 67 | NC-133｜浅色｜加我为好友-发送中 | 474148 | 加我为好友-发送中 | 133 | src/views/InviteView.vue | name: invite；path: /invite | 判定：REWORK；处置：原位改造 |
| 68 | NC-135｜浅色｜加我为好友-成功 | 474174 | 加我为好友-成功 | 135 | src/views/InviteView.vue | name: invite；path: /invite | 处置：保留原位 |
| 69 | NC-137｜浅色｜加我为好友-失败 | 474196 | 加我为好友-失败 | 137 | src/views/InviteView.vue | name: invite；path: /invite | 处置：保留原位 |
| 70 | NC-139｜浅色｜PC设置-通用 | 474222 | PC设置-通用 | 139 | src/views/PCSettingsView.vue | name: pc-settings；path: /pc/settings | 处置：保留原位 |
| 71 | NC-141｜浅色｜PC设置-消息通知 | 474372 | PC设置-消息通知 | 141 | src/views/PCSettingsView.vue | name: pc-settings；path: /pc/settings | 处置：保留原位 |
| 72 | NC-143｜浅色｜PC设置-外观 | 474520 | PC设置-外观 | 143 | src/views/PCSettingsView.vue | name: pc-settings；path: /pc/settings | 处置：保留原位 |
| 73 | NC-145｜浅色｜PC设置-关于 | 474662 | PC设置-关于 | 145 | src/views/PCSettingsView.vue | name: pc-settings；path: /pc/settings | 处置：保留原位 |
| 74 | NC-147｜浅色｜身份入口 | 474806 | 身份入口 | 147 | src/views/IdentityView.vue | name: identity；path: /identity | 处置：保留原位 |
| 75 | NC-149｜浅色｜添加设备-新设备出码态 | 474846 | 添加设备-新设备出码态 | 149 | src/views/AddDeviceView.vue | name: add-device；path: /add-device | 处置：保留原位 |
| 76 | NC-151｜浅色｜添加设备-身份码核对态 | 475192 | 添加设备-身份码核对态 | 151 | src/views/AddDeviceView.vue | name: add-device；path: /add-device | 处置：保留原位 |
| 77 | NC-153｜浅色｜添加设备-批准态 | 475302 | 添加设备-批准态 | 153 | src/views/AddDeviceView.vue | name: add-device；path: /add-device | 处置：保留原位 |
| 78 | NC-155｜浅色｜添加设备-完成态 | 475416 | 添加设备-完成态 | 155 | src/views/AddDeviceView.vue | name: add-device；path: /add-device | 处置：保留原位 |
| 79 | NC-157｜浅色｜添加设备-失败态 | 475466 | 添加设备-失败态 | 157 | src/views/AddDeviceView.vue | name: add-device；path: /add-device | 处置：保留原位 |
| 80 | NC-159｜浅色｜找回身份-扫码等待态 | 475526 | 找回身份-扫码等待态 | 159 | src/views/RecoveryView.vue | name: recovery；path: /recovery | 处置：保留原位 |
| 81 | NC-161｜浅色｜找回身份-合并进度态 | 475596 | 找回身份-合并进度态 | 161 | src/views/RecoveryView.vue | name: recovery；path: /recovery | 处置：保留原位 |
| 82 | NC-163｜浅色｜聊天-文字消息 | 475688 | 聊天-文字消息 | 163 | src/views/ChatView.vue | name: chat；path: /chat/:convId | 处置：保留原位 |
| 83 | NC-165｜浅色｜聊天-图片消息 | 475824 | 聊天-图片消息 | 165 | src/views/ChatView.vue | name: chat；path: /chat/:convId | 处置：保留原位 |
| 84 | NC-167｜浅色｜聊天-语音消息 | 475912 | 聊天-语音消息 | 167 | src/views/ChatView.vue | name: chat；path: /chat/:convId | 处置：保留原位 |
| 85 | NC-169｜浅色｜聊天-文件消息 | 476038 | 聊天-文件消息 | 169 | src/views/ChatView.vue | name: chat；path: /chat/:convId | 处置：保留原位 |
| 86 | NC-171｜浅色｜聊天-空态 | 476130 | 聊天-空态 | 171 | src/views/ChatView.vue | name: chat；path: /chat/:convId | 处置：保留原位 |
| 87 | NC-173｜浅色｜聊天-长按菜单 | 476186 | 聊天-长按菜单 | 173 | src/views/ChatView.vue | name: chat；path: /chat/:convId | 处置：保留原位 |
| 88 | NC-175｜浅色｜聊天-直连传文件 | 476270 | 聊天-直连传文件 | 175 | src/views/ChatView.vue | name: chat；path: /chat/:convId | 处置：保留原位 |
| 89 | NC-177｜浅色｜聊天-录音态 | 476382 | 聊天-录音态 | 177 | src/views/ChatView.vue | name: chat；path: /chat/:convId | 处置：保留原位 |
| 90 | NC-179｜浅色｜扫一扫-取景态 | 476576 | 扫一扫-取景态 | 179 | src/views/FriendScanView.vue | name: add-friend-scan；path: /add-friend/scan | 判定：REWORK；处置：原位改造 |
| 91 | NC-181｜浅色｜扫一扫-成功态 | 476608 | 扫一扫-成功态 | 181 | src/views/FriendScanView.vue | name: add-friend-scan；path: /add-friend/scan | 处置：保留原位 |
| 92 | NC-183｜浅色｜扫一扫-失败态 | 476636 | 扫一扫-失败态 | 183 | src/views/FriendScanView.vue | name: add-friend-scan；path: /add-friend/scan | 处置：保留原位 |
| 93 | NC-185｜浅色｜扫一扫-相机权限 | 476664 | 扫一扫-相机权限 | 185 | src/views/FriendScanView.vue | name: add-friend-scan；path: /add-friend/scan | 处置：保留原位 |
| 94 | NC-187｜浅色｜通话-语音态 | 476706 | 通话-语音态 | 187 | src/views/CallView.vue | name: call；path: /call/:convId | 冻结区｜Lead：通话页（CallView）；判定：REWORK；处置：原位改造 |
| 95 | NC-189｜浅色｜通话-视频态 | 476768 | 通话-视频态 | 189 | src/views/CallView.vue | name: call；path: /call/:convId | 冻结区｜Lead：通话页（CallView）；处置：保留原位 |
| 96 | NC-191｜浅色｜圈子-有内容 | 476836 | 圈子-有内容 | 191 | src/views/CircleView.vue | name: circle；path: /circle | 处置：保留原位 |
| 97 | NC-193｜浅色｜圈子-空态 | 476976 | 圈子-空态 | 193 | src/views/CircleView.vue | name: circle；path: /circle | 处置：保留原位 |
| 98 | NC-195｜浅色｜发圈子 | 477028 | 发圈子 | 195 | src/views/CirclePostView.vue | name: circle-post；path: /circle/post | 处置：保留原位 |
| 99 | NC-197｜浅色｜圈子详情 | 477104 | 圈子详情 | 197 | src/views/CircleDetailView.vue | name: circle-detail；path: /circle/:postId | 处置：保留原位 |
| 100 | NC-199｜浅色｜引导-抄写12词 | 477180 | 引导-抄写12词 | 203 | src/App.vue | —（全局壳，无路由） | 冻结区｜Lead：12词覆盖层（App.vue）；处置：编号变更 |
| 101 | NC-201｜浅色｜我的身份码-显示态 | 477280 | 我的身份码-显示态 | 205 | src/views/MyPhraseView.vue | name: me-phrase；path: /me/phrase | 判定：REWORK；处置：原位改造 |
| 102 | NC-203｜浅色｜引导-输入身份码 | 477378 | 引导-输入身份码 | 207 | src/views/IdentityInputView.vue | name: identity-input；path: /identity/input | 处置：编号变更 |
| 103 | NC-205｜浅色｜引导-添加设备扫码 | 477488 | 引导-添加设备扫码 | 213 | src/views/AddDeviceView.vue | name: add-device；path: /add-device | AddDeviceView scan 角色（旧编号引导态）；处置：编号变更 |
| 104 | NC-207｜浅色｜引导-身份码强制确认 | 477556 | 引导-身份码强制确认 | 223 | src/App.vue | —（全局壳，无路由） | 冻结区｜Lead：12词覆盖层强制确认（App.vue）；处置：编号变更 |
| 105 | NC-209｜浅色｜PC主界面-三栏 | 477648 | PC主界面-三栏 | 225 | src/views/PCMainView.vue | name: pc-main；path: /pc | 处置：编号变更 |
| 106 | NC-211｜浅色｜PC通讯录 | 478008 | PC通讯录 | 227 | src/views/PCContactsView.vue | name: pc-contacts；path: /pc/contacts | 处置：编号变更 |
| 107 | NC-213｜浅色｜PC圈子 | 478210 | PC圈子 | 229 | src/views/PCCircleView.vue | name: pc-circle；path: /pc/circle | 处置：编号变更 |
| 108 | NC-215｜浅色｜PC欢迎页-登录码 | 478406 | PC欢迎页-登录码 | 233 | src/views/AddDeviceView.vue | name: add-device；path: /add-device | 冻结区｜Lead：欢迎页分支（Lead）；判定：REWORK；处置：原位改造 |
| 109 | NC-217｜浅色｜PC欢迎页-接入身份 | 478778 | PC欢迎页-接入身份 | 235 | src/views/AddDeviceView.vue | name: add-device；path: /add-device | 冻结区｜Lead：欢迎页分支（Lead）；判定：REWORK；处置：原位改造 |
| 110 | NC-219｜浅色｜平板-单栏消息 | 478910 | 平板-单栏消息 | 237 | src/views/TabletChatView.vue | name: tablet-chat；path: /tablet | 处置：编号变更 |
| 111 | NC-221｜浅色｜平板-两栏消息 | 479088 | 平板-两栏消息 | 239 | src/views/TabletChatView.vue | name: tablet-chat；path: /tablet | 处置：编号变更 |
| 112 | NC-223｜浅色｜平板-三栏消息 | 479350 | 平板-三栏消息 | 241 | src/views/TabletChatView.vue | name: tablet-chat；path: /tablet | 处置：编号变更 |
| 113 | NC-225｜浅色｜来电浮层 | 479666 | 来电浮层 | — | src/App.vue | —（全局壳，无路由） | 冻结区｜Lead：来电浮层（App.vue）；处置：新增 |
| 114 | NC-227｜浅色｜群聊会话主态 | 479708 | 群聊会话主态 | — | src/views/GroupView.vue | name: group；path: /group/:gid | 处置：新增 |
| 115 | NC-229｜浅色｜群聊会话空态 | 479846 | 群聊会话空态 | — | src/views/GroupView.vue | name: group；path: /group/:gid | 处置：新增 |
| 116 | NC-231｜浅色｜找回-输入身份码 | 479902 | 找回-输入身份码 | — | src/views/RecoveryView.vue | name: recovery；path: /recovery | 处置：新增 |
| 117 | NC-233｜浅色｜移出设备二次确认 | 480006 | 移出设备二次确认 | — | src/views/DevicesView.vue | name: devices；path: /devices | DevicesView 内移出二次确认，无独立路由；处置：新增 |
| 118 | NC-235｜浅色｜全屏加载 | 480090 | 全屏加载 | — | src/App.vue | —（全局壳，无路由） | 冻结区｜Lead：全屏加载（App.vue）；处置：新增 |
| 119 | NC-237｜浅色｜消息-转话站掉线 | 480116 | 消息-转话站掉线 | — | src/views/MessagesView.vue | name: messages；path: /messages | MessagesView 转话站掉线告警态，无独立路由；处置：新增 |
| 120 | NC-239｜浅色｜找回-词有误 | 480226 | 找回-词有误 | — | src/views/RecoveryView.vue | name: recovery；path: /recovery | 处置：新增 |
| 121 | NC-241｜浅色｜找回-派生与广播 | 480352 | 找回-派生与广播 | — | src/views/RecoveryView.vue | name: recovery；path: /recovery | 处置：新增 |
| 122 | NC-243｜浅色｜找回-收集与合并 | 480454 | 找回-收集与合并 | — | src/views/RecoveryView.vue | name: recovery；path: /recovery | 处置：新增 |
| 123 | NC-245｜浅色｜找回-完成态 | 480566 | 找回-完成态 | — | src/views/RecoveryView.vue | name: recovery；path: /recovery | 处置：新增 |
| 124 | NC-247｜浅色｜找回-降级与失败 | 480648 | 找回-降级与失败 | — | src/views/RecoveryView.vue | name: recovery；path: /recovery | 处置：新增 |
| 125 | NC-249｜浅色｜添加设备-过期 | 480754 | 添加设备-过期 | — | src/views/AddDeviceView.vue | name: add-device；path: /add-device | 处置：新增 |
| 126 | NC-251｜浅色｜扫设备码-启动中 | 480814 | 扫设备码-启动中 | — | src/views/AddDeviceView.vue | name: add-device；path: /add-device | AddDeviceView scan 角色启动态；处置：新增 |
| 127 | NC-253｜浅色｜扫设备码-扫描中 | 480842 | 扫设备码-扫描中 | — | src/views/AddDeviceView.vue | name: add-device；path: /add-device | AddDeviceView scan 角色扫描态；处置：新增 |
| 128 | NC-255｜浅色｜扫设备码-权限被拒 | 480882 | 扫设备码-权限被拒 | — | src/views/AddDeviceView.vue | name: add-device；path: /add-device | AddDeviceView 相机权限被拒态；处置：新增 |
| 129 | NC-257｜浅色｜扫设备码-不支持 | 480912 | 扫设备码-不支持 | — | src/views/AddDeviceView.vue | name: add-device；path: /add-device | AddDeviceView 不支持扫码态；处置：新增 |
| 130 | NC-259｜浅色｜扫设备码-失败 | 480942 | 扫设备码-失败 | — | src/views/AddDeviceView.vue | name: add-device；path: /add-device | AddDeviceView 相机打开失败态；处置：新增 |
| 131 | NC-261｜浅色｜扫设备码-空闲 | 480972 | 扫设备码-空闲 | — | src/views/AddDeviceView.vue | name: add-device；path: /add-device | AddDeviceView 相机空闲态；处置：新增 |
| 132 | NC-263｜浅色｜好友扫码-相机细分 | 481010 | 好友扫码-相机细分 | — | src/views/FriendScanView.vue | name: add-friend-scan；path: /add-friend/scan | FriendScanView 相机错误细分态，无独立路由；处置：新增 |
| 133 | NC-265｜浅色｜通话-idle | 481064 | 通话-idle | — | src/views/CallView.vue | name: call；path: /call/:convId | 冻结区｜Lead：通话状态（CallView）；处置：新增 |
| 134 | NC-267｜浅色｜通话-接通中 | 481106 | 通话-接通中 | — | src/views/CallView.vue | name: call；path: /call/:convId | 冻结区｜Lead：通话状态（CallView）；处置：新增 |
| 135 | NC-269｜浅色｜通话-已结束 | 481146 | 通话-已结束 | — | src/views/CallView.vue | name: call；path: /call/:convId | 冻结区｜Lead：通话状态（CallView）；处置：新增 |
| 136 | NC-271｜浅色｜通话-未接通 | 481184 | 通话-未接通 | — | src/views/CallView.vue | name: call；path: /call/:convId | 冻结区｜Lead：通话状态（CallView）；处置：新增 |
| 137 | NC-273｜浅色｜消息搜索无结果 | 481224 | 消息搜索无结果 | — | src/views/MessagesView.vue | name: messages；path: /messages | MessagesView 搜索无结果态，无独立路由；处置：新增 |
| 138 | NC-275｜浅色｜NC加人-错误态 | 481296 | NC加人-错误态 | — | src/views/AddFriendNoView.vue | name: add-friend-no；path: /add-friend/no | AddFriendNoView 同页错误态，无独立路由；处置：新增 |
| 139 | NC-277｜浅色｜清除数据-过程态 | 481360 | 清除数据-过程态 | — | src/views/ClearDataView.vue | name: clear-data；path: /settings/clear-data | 处置：新增 |
| 140 | NC-279｜浅色｜创建身份-分支 | 481436 | 创建身份-分支 | — | src/views/IdentityCreateView.vue | name: identity-create；path: /identity/create | IdentityCreateView 生成/抄写分支；处置：新增 |
| 141 | NC-281｜浅色｜接入身份-分支 | 481512 | 接入身份-分支 | — | src/views/IdentityInputView.vue | name: identity-input；path: /identity/input | IdentityInputView 输入12词分支；处置：新增 |
| 142 | NC-283｜浅色｜12词覆盖层-分支 | 481576 | 12词覆盖层-分支 | — | src/App.vue | —（全局壳，无路由） | 冻结区｜Lead：12词覆盖层分支（App.vue）；处置：新增 |
| 143 | NC-285｜浅色｜字体大小-三分支 | 481650 | 字体大小-三分支 | — | src/views/FontSizeView.vue | name: settings-font；path: /settings/font | 处置：新增 |
| 144 | NC-287｜浅色｜通知与翻译出境 | 481704 | 通知与翻译出境 | — | src/views/SettingsView.vue | name: settings；path: /settings | 处置：新增 |
| 145 | NC-289｜浅色｜关于-检查更新 | 481806 | 关于-检查更新 | — | src/views/AboutView.vue | name: about；path: /about | 处置：新增 |
| 146 | NC-291｜浅色｜群聊动作-分支 | 481870 | 群聊动作-分支 | — | src/views/GroupView.vue | name: group；path: /group/:gid | GroupView 内群动作分支，含抽屉/确认层；处置：新增 |
| 147 | NC-293｜浅色｜聊天-翻译直连分支 | 481950 | 聊天-翻译直连分支 | — | src/views/ChatView.vue | name: chat；path: /chat/:convId | 处置：新增 |
| 148 | NC-295｜浅色｜身份码-自动隐藏 | 482068 | 身份码-自动隐藏 | — | src/views/MyPhraseView.vue | name: me-phrase；path: /me/phrase | MyPhraseView 显示态的 60 秒自动隐藏分支；处置：新增 |
| 149 | NC-297｜浅色｜欢迎页-手机-身份入口 | 482160 | 欢迎页-手机-身份入口 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 150 | NC-299｜浅色｜欢迎页-手机-生成中 | 482198 | 欢迎页-手机-生成中 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 151 | NC-301｜浅色｜欢迎页-手机-已生成 | 482262 | 欢迎页-手机-已生成 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 152 | NC-303｜浅色｜欢迎页-手机-创建错误 | 482358 | 欢迎页-手机-创建错误 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 153 | NC-305｜浅色｜欢迎页-手机-输入空 | 482404 | 欢迎页-手机-输入空 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 154 | NC-307｜浅色｜欢迎页-手机-输入错误 | 482498 | 欢迎页-手机-输入错误 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 155 | NC-309｜浅色｜欢迎页-手机-接入成功 | 482590 | 欢迎页-手机-接入成功 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 156 | NC-311｜浅色｜欢迎页-手机-12词覆盖层 | 482630 | 欢迎页-手机-12词覆盖层 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 157 | NC-313｜浅色｜欢迎页-手机-复制成功 | 482730 | 欢迎页-手机-复制成功 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 158 | NC-315｜浅色｜欢迎页-手机-复制失败 | 482834 | 欢迎页-手机-复制失败 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 159 | NC-317｜浅色｜欢迎页-平板-出码 | 482938 | 欢迎页-平板-出码 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 160 | NC-319｜浅色｜欢迎页-平板-扫码 | 483318 | 欢迎页-平板-扫码 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 161 | NC-321｜浅色｜欢迎页-平板-双确认 | 483346 | 欢迎页-平板-双确认 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 162 | NC-323｜浅色｜欢迎页-平板-过期 | 483444 | 欢迎页-平板-过期 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 163 | NC-325｜浅色｜欢迎页-平板-完成 | 483538 | 欢迎页-平板-完成 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 164 | NC-327｜浅色｜欢迎页-平板-失败 | 483588 | 欢迎页-平板-失败 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 165 | NC-329｜浅色｜欢迎页-PC-品牌首屏 | 483636 | 欢迎页-PC-品牌首屏 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 166 | NC-331｜浅色｜欢迎页-PC-登录码 | 483710 | 欢迎页-PC-登录码 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 167 | NC-333｜浅色｜欢迎页-PC-扫码 | 484096 | 欢迎页-PC-扫码 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 168 | NC-335｜浅色｜欢迎页-PC-双确认 | 484124 | 欢迎页-PC-双确认 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 169 | NC-337｜浅色｜欢迎页-PC-批准设备 | 484232 | 欢迎页-PC-批准设备 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 170 | NC-339｜浅色｜欢迎页-PC-过期 | 484366 | 欢迎页-PC-过期 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 171 | NC-341｜浅色｜欢迎页-PC-完成 | 484470 | 欢迎页-PC-完成 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 172 | NC-343｜浅色｜欢迎页-PC-失败 | 484530 | 欢迎页-PC-失败 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |
| 173 | NC-345｜浅色｜欢迎页-PC-输入身份码 | 484588 | 欢迎页-PC-输入身份码 | 待确认 | 待确认 | 待确认 | 冻结区｜Lead：欢迎页分支；编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接 |

## 统计

- 唯一状态：173
- 总帧数：346（浅色 173 + 深色 173）
- 冻结区行数：41
- 未匹配行数：25

## 未匹配项清单

- 序号 149｜NC-297｜浅色｜欢迎页-手机-身份入口｜帧ID 482160：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 150｜NC-299｜浅色｜欢迎页-手机-生成中｜帧ID 482198：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 151｜NC-301｜浅色｜欢迎页-手机-已生成｜帧ID 482262：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 152｜NC-303｜浅色｜欢迎页-手机-创建错误｜帧ID 482358：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 153｜NC-305｜浅色｜欢迎页-手机-输入空｜帧ID 482404：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 154｜NC-307｜浅色｜欢迎页-手机-输入错误｜帧ID 482498：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 155｜NC-309｜浅色｜欢迎页-手机-接入成功｜帧ID 482590：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 156｜NC-311｜浅色｜欢迎页-手机-12词覆盖层｜帧ID 482630：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 157｜NC-313｜浅色｜欢迎页-手机-复制成功｜帧ID 482730：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 158｜NC-315｜浅色｜欢迎页-手机-复制失败｜帧ID 482834：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 159｜NC-317｜浅色｜欢迎页-平板-出码｜帧ID 482938：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 160｜NC-319｜浅色｜欢迎页-平板-扫码｜帧ID 483318：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 161｜NC-321｜浅色｜欢迎页-平板-双确认｜帧ID 483346：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 162｜NC-323｜浅色｜欢迎页-平板-过期｜帧ID 483444：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 163｜NC-325｜浅色｜欢迎页-平板-完成｜帧ID 483538：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 164｜NC-327｜浅色｜欢迎页-平板-失败｜帧ID 483588：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 165｜NC-329｜浅色｜欢迎页-PC-品牌首屏｜帧ID 483636：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 166｜NC-331｜浅色｜欢迎页-PC-登录码｜帧ID 483710：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 167｜NC-333｜浅色｜欢迎页-PC-扫码｜帧ID 484096：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 168｜NC-335｜浅色｜欢迎页-PC-双确认｜帧ID 484124：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 169｜NC-337｜浅色｜欢迎页-PC-批准设备｜帧ID 484232：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 170｜NC-339｜浅色｜欢迎页-PC-过期｜帧ID 484366：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 171｜NC-341｜浅色｜欢迎页-PC-完成｜帧ID 484470：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 172｜NC-343｜浅色｜欢迎页-PC-失败｜帧ID 484530：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接
- 序号 173｜NC-345｜浅色｜欢迎页-PC-输入身份码｜帧ID 484588：编号表未覆盖；冻结区｜Lead：欢迎页/全局壳分支，codex 不接

