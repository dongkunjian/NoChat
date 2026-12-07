/**
 * 繁體中文語言包 —— zh-TW（台灣繁體習慣）
 *
 * 規矩：
 * 1. key 集合與 `zh-CN` **逐字完全一致**（168 條，不多不少），只轉值不轉 key。
 * 2. 台灣繁體習慣用語：設定 / 網路 / 訊息 / 裝置 / 二維碼 / 掃描 / 登入 / 隱私 / 關於 / 語言 等。
 * 3. 術語鐵律（全語種统一）：身份碼 / NC號 / 圈子 / 中繼站 / 群主 / 管理員；
 *    嚴禁「恢復碼 / Recovery Code」等舊口徑（源語言就沒有，別引入）。
 * 4. 佔位符 `{name}` / `{n}` / `{count}` / `{time}` 原樣保留。
 * 5. 身份碼 12 詞永不進語言包（見 `identityCode.ts`）。
 */

import type { MessageKey } from '../types'

export const zhTW = {
  // ── aria / 無障礙 ──────────────────────────────────────────────
  'aria.close': '關閉',
  'aria.back': '返回',
  'aria.more': '更多操作',

  // ── common ─────────────────────────────────────────────────────
  'common.ok': '好的',
  'common.cancel': '取消',
  'common.confirm': '確認',
  'common.save': '儲存',
  'common.delete': '刪除',
  'common.copy': '複製',
  'common.copied': '已複製',
  'common.back': '返回',
  'common.close': '關閉',
  'common.next': '下一步',
  'common.done': '完成',
  'common.retry': '重試',
  'common.refresh': '重新整理',
  'common.search': '搜尋',
  'common.loading': '載入中…',
  'common.empty': '暫無內容',
  'common.more': '更多',
  'common.unreadOverflow': '99+',
  'common.copyFailed': '複製失敗，請長按選擇',

  // ── welcome ────────────────────────────────────────────────────
  'welcome.tagline': '一種更安靜的聊天方式',
  'welcome.claim': '暢快聊天，自由一點',
  'welcome.install': '安裝 NoChat 到桌面',
  'welcome.open': '開啟 NoChat',
  'welcome.installed': '已安裝到桌面',
  'welcome.manualAdd': '手動添加到桌面',
  'welcome.pcQrTip': '手機掃碼，把 NoChat 裝到手機上',
  'welcome.sellingPoint.noServer': '密文傳輸不設伺服器',
  'welcome.sellingPoint.noCensor': '好友聊天不受監管',
  'welcome.sellingPoint.noBan': '唯一帳號永不被封',

  // ── identity ───────────────────────────────────────────────────
  'identity.create.title': '建立/登入身份',
  'identity.create.desc':
    '不依賴手機號碼、電子郵件或任何第三方憑證，你的全球唯一身份由本機獨立產生',
  'identity.create.cta': '建立身份',
  'identity.create.have': '我已有身份',
  'identity.code.title': '抄好你的身份碼',
  'identity.code.desc': '這 12 個詞是你找回身份的唯一憑據，只顯示這一次。',
  'identity.code.warn': '請妥善保存，遺失身份碼，身份將永遠找不回來！',
  'identity.code.checked': '我已經抄好了',
  'identity.code.copy': '複製身份碼',
  'identity.code.enter': '進入 NoChat',
  'identity.code.gateHint': '先用刷臉或指紋驗證本人',
  'identity.code.notShared': '別截圖、別發給任何人——它就是你的身份',
  'identity.import.title': '接入已有身份',
  'identity.import.scan': '掃描身份碼',
  'identity.import.manual': '輸入身份碼',
  'identity.import.paste': '貼上身份碼',
  'identity.import.submit': '接入身份',
  'identity.import.fail': '身份碼不對，請對照你抄下的 12 個詞重試',
  'identity.fingerprint': '身份指紋',
  'identity.restored': '身份已恢復',

  // ── home ───────────────────────────────────────────────────────
  'home.tab.chats': 'NoChat',
  'home.tab.contacts': '通訊錄',
  'home.tab.circle': '圈子',
  'home.tab.me': '我',
  'home.self': '發給自己',
  'home.empty.title': '還沒有好友',
  'home.empty.desc': '添加 NoChat 好友，開始暢快聊天',
  'home.dnd': '訊息免打擾已開啟',

  // ── contacts ───────────────────────────────────────────────────
  'contacts.title': '通訊錄',
  'contacts.newFriends': '新的朋友',
  'contacts.groups': '群組聊天',
  'contacts.myFriends': '我的好友',
  'contacts.empty': '通訊錄還是空的，先去加個好友吧',

  // ── friend ─────────────────────────────────────────────────────
  'friend.add.title': '加入好友',
  'friend.add.placeholder': '請輸入 NC號',
  'friend.add.search': '搜尋',
  'friend.add.remark': '備註名（可選）',
  'friend.add.message': '留言',
  'friend.add.send': '傳送申請',
  'friend.wait.title': '申請已送出',
  'friend.wait.desc': '等對方同意後，會出現在你的通訊錄裡。',
  'friend.wait.soft': '慢一點沒關係。',
  'friend.scan.title': '掃一掃',
  'friend.scan.hint': '把朋友的身份二維碼放進框裡',
  'friend.scan.fail': '沒辨識到二維碼，請把二維碼完整放進框裡，對準後重試。',
  'friend.accept': '接受',
  'friend.ignore': '忽略',
  'friend.request.empty': '新的朋友請求會顯示在這裡',

  // ── chat ───────────────────────────────────────────────────────
  'chat.placeholder': '傳訊息…',
  'chat.send': '傳送',
  'chat.holdToTalk': '按住 說話',
  'chat.holdHint': '鬆開傳送 · 上滑取消',
  'chat.recalled.self': '你收回了一則訊息',
  'chat.recalled.other': '{name} 收回了一則訊息',
  'chat.menu.recall': '收回',
  'chat.menu.copy': '複製',
  'chat.menu.select': '多選',
  'chat.menu.forward': '轉寄',
  'chat.menu.quote': '引用',
  'chat.menu.delete': '刪除',
  'chat.selection.count': '已選 {n} 則 · 轉寄 / 刪除 / 收藏',
  'chat.status.sending': '傳送中…',
  'chat.status.sent': '已送達',
  'chat.status.failed': '傳送失敗，點擊重送',
  'chat.detail.title': '聊天詳情',
  'chat.clear.title': '清空聊天記錄？',
  'chat.clear.desc': '清空後只刪本機記錄，對方那邊不受影響，且無法恢復。',

  // ── group ──────────────────────────────────────────────────────
  'group.name': '群組名稱',
  'group.notice': '群組公告',
  'group.members': '群組成員',
  'group.role.owner': '群主',
  'group.role.admin': '管理員',
  'group.role.member': '成員',
  'group.myNickname': '我在本群組的暱稱',
  'group.qrCode': '群組二維碼',
  'group.invite': '邀請朋友加入群組',
  'group.invitePending': '需群主或管理員確認後才會入群',
  'group.joinApproval': '入群確認',
  'group.transferOwner': '轉讓群主',
  'group.dissolve': '解散群聊',
  'group.dissolveDesc': '解散後所有成員都會被移出，聊天將無法繼續。',
  'group.memberCount': '{count} 位成員',
  'group.mute': '訊息免打擾',
  'group.pinned': '置頂聊天',
  'group.notice.empty': '還沒有群組公告',

  // ── circle ─────────────────────────────────────────────────────
  'circle.newPost': '發圈子',
  'circle.postPlaceholder': '這一刻的想法…',
  'circle.publish': '發表',
  'circle.all': '全部動態',
  'circle.mine': '我的動態',
  'circle.empty.title': '圈子還是空的',
  'circle.empty.desc': '發第一則動態，只有通訊錄裡的人看得到。',
  'circle.comment': '評論',
  'circle.like': '讚',
  'circle.delete': '刪除這則動態',

  // ── me ─────────────────────────────────────────────────────────
  'me.title': '我',
  'me.identityCode': '我的身份碼',
  'me.myQr': '我的二維碼',
  'me.account': '帳號與安全',
  'me.privacy': '隱私',
  'me.onlyFriends': '只收好友訊息',
  'me.nickname': '暱稱',
  'me.avatar': '頭像',
  'me.qrSave': '儲存圖片',
  'me.logout': '退出登入',
  'me.logoutDesc': '退出只是鎖上這台裝置，聊天記錄保留，不刪除。',

  // ── settings ───────────────────────────────────────────────────
  'settings.title': '設定',
  'settings.notifications': '訊息通知',
  'settings.darkMode': '深色模式',
  'settings.theme.light': '淺色',
  'settings.theme.dark': '深色',
  'settings.theme.system': '跟著系統走',
  'settings.language': '語言',
  'settings.language.zhCN': '簡體中文',
  'settings.language.en': 'English',
  'settings.autostart': '開機自動啟動',
  'settings.relayStation': '中繼站設定',
  'settings.about': '關於 NoChat',
  'settings.clearHistory': '清除聊天記錄',
  // 本畫面 toast：開關回饋與瀏覽器通知權限引導
  'settings.notify.disableHint': '要關閉提醒，請到瀏覽器設定 → 通知裡關閉 NoChat',
  'settings.notify.unsupported': '這個瀏覽器不支援訊息提醒，換 Chrome / Edge 或手機瀏覽器試試',
  'settings.notify.deniedHint': '瀏覽器裡已關閉提醒，請到瀏覽器設定 → 通知裡開啟 NoChat',
  'settings.notify.on': '訊息提醒已開啟',
  'settings.notify.noPermission': '沒取得提醒權限，可在瀏覽器設定裡開啟',
  'settings.notify.permissionError': '提醒權限申請失敗，可在瀏覽器設定裡手動開啟',
  'settings.darkMode.on': '深色模式已開啟',
  'settings.darkMode.off': '深色模式已關閉',

  // ── security ───────────────────────────────────────────────────
  'security.viewGate': '驗證本人後查看',
  'security.faceOrFinger': '刷臉 / 指紋驗證',
  'security.locked': 'NoChat 已鎖定',
  'security.wakeByScan': '手機掃碼喚醒',
  'security.qrTtl': '二維碼 3 分鐘有效，重新整理可重新產生',
  'security.remoteLogout': '遠端登出',
  'security.lastSeen': '上次上線：{time}',
  'security.gateFallback': '無法驗證？改用身份碼進入',

  // ── time ───────────────────────────────────────────────────────
  'time.today': '今天',
  'time.yesterday': '昨天',
  'time.justNow': '剛剛',
  'time.minutesAgo': '{n} 分鐘前',
  'time.hoursAgo': '{n} 小時前',

  // ── error ──────────────────────────────────────────────────────
  'error.net.offline': '網路不可用，請檢查後重試',
  'error.relay.unreachable': '圈子暫時發不出去，換個中繼站',
  'error.input.tooLong': '內容太長了，精簡後再試',
  'error.unknown': '操作沒成功，請重試',
} satisfies Record<MessageKey, string>
