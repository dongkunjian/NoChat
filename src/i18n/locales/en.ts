/**
 * English locale —— en（首个目标语言，07 §9.1）
 *
 * 规矩：
 * 1. **不逐字直译中文**：用各语言主流 IM 的通行说法（07 §1.3）。
 * 2. 术语一律走 `glossary.ts`：NC号→NC ID、身份码→Identity Code、圈子→Circle、
 *    中继→Relay、转话站→Relay Station、群主→Group Owner、管理员→Admin、群公告→Group Notice。
 * 3. **禁词**：Recovery Code / NoChat ID / Moments / NoChat number。
 * 4. 布局纪律（07 §6.2）：底栏 4 项 ≤ 8 字符，破坏性按钮必须单行；宁短勿长，不缩字号。
 * 5. 语气：第二人称 `you`，避性别；祈使句简洁，不堆 please。
 */

import type { MessageKey } from '../types'

export const en = {
  // ── aria ──────────────────────────────────────────────────────
  'aria.close': 'Close',
  'aria.back': 'Back',
  'aria.more': 'More actions',

  // ── common ────────────────────────────────────────────────────
  'common.ok': 'OK',
  'common.cancel': 'Cancel',
  'common.confirm': 'Confirm',
  'common.save': 'Save',
  'common.delete': 'Delete',
  'common.copy': 'Copy',
  'common.copied': 'Copied',
  'common.back': 'Back',
  'common.close': 'Close',
  'common.next': 'Next',
  'common.done': 'Done',
  'common.retry': 'Retry',
  'common.refresh': 'Refresh',
  'common.search': 'Search',
  'common.loading': 'Loading…',
  'common.empty': 'Nothing here',
  'common.more': 'More',
  'common.unreadOverflow': '99+',
  'common.copyFailed': "Couldn't copy. Press and hold to select.",

  // ── welcome ──────────────────────────────────────────────────
  'welcome.tagline': 'A quieter way to chat',
  'welcome.claim': 'Chat freely. Stay free.',
  'welcome.install': 'Install NoChat',
  'welcome.open': 'Open NoChat',
  'welcome.installed': 'Installed on this device',
  'welcome.manualAdd': 'Add to home screen manually',
  'welcome.pcQrTip': 'Scan with your phone to install NoChat',
  'welcome.sellingPoint.noServer': 'No server ever holds your messages',
  'welcome.sellingPoint.noCensor': 'Friends talk without a censor',
  'welcome.sellingPoint.noBan': 'One account, never banned',

  // ── identity ─────────────────────────────────────────────────
  'identity.create.title': 'Create or restore identity',
  'identity.create.desc':
    'No phone number, no email, no third party. Your one global identity is generated on this device.',
  'identity.create.cta': 'Create identity',
  'identity.create.have': 'I already have one',
  'identity.code.title': 'Write down your Identity Code',
  'identity.code.desc':
    'These 12 words are the only way back to your identity. Shown once.',
  'identity.code.warn':
    'Keep it safe. Lose your Identity Code and the identity is gone forever.',
  'identity.code.checked': "I've written it down",
  'identity.code.copy': 'Copy Identity Code',
  'identity.code.enter': 'Enter NoChat',
  'identity.code.gateHint': 'Verify with face or fingerprint first',
  'identity.code.notShared':
    "Don't screenshot it. Don't send it to anyone — it is your identity.",
  'identity.import.title': 'Restore an existing identity',
  'identity.import.scan': 'Scan Identity Code',
  'identity.import.manual': 'Enter Identity Code',
  'identity.import.paste': 'Paste code',
  'identity.import.submit': 'Restore identity',
  'identity.import.fail':
    "That code doesn't match. Check the 12 words you wrote down and try again.",
  'identity.fingerprint': 'Identity fingerprint',
  'identity.restored': 'Identity restored',

  // ── home ─────────────────────────────────────────────────────
  'home.tab.chats': 'NoChat',
  'home.tab.contacts': 'Contacts',
  'home.tab.circle': 'Circle',
  'home.tab.me': 'Me',
  'home.self': 'Message yourself',
  'home.empty.title': 'No contacts yet',
  'home.empty.desc': 'Add a friend to start chatting',
  'home.dnd': 'Muted',

  // ── contacts ─────────────────────────────────────────────────
  'contacts.title': 'Contacts',
  'contacts.newFriends': 'New Friends',
  'contacts.groups': 'Group Chats',
  'contacts.myFriends': 'My Contacts',
  'contacts.empty': 'Your contacts are empty. Add someone first.',

  // ── friend ───────────────────────────────────────────────────
  'friend.add.title': 'Add Friend',
  'friend.add.placeholder': 'Enter NC ID',
  'friend.add.search': 'Search',
  'friend.add.remark': 'Alias (optional)',
  'friend.add.message': 'Message',
  'friend.add.send': 'Send request',
  'friend.wait.title': 'Request sent',
  'friend.wait.desc': "Once they accept, they'll show up in your contacts.",
  'friend.wait.soft': 'No rush.',
  'friend.scan.title': 'Scan',
  'friend.scan.hint': 'Fit their identity QR code in the frame',
  'friend.scan.fail':
    "No QR code found. Fit the whole code in the frame and try again.",
  'friend.accept': 'Accept',
  'friend.ignore': 'Ignore',
  'friend.request.empty': 'Friend requests will show up here',

  // ── chat ─────────────────────────────────────────────────────
  'chat.placeholder': 'Message…',
  'chat.send': 'Send',
  'chat.holdToTalk': 'Hold to talk',
  'chat.holdHint': 'Release to send · slide up to cancel',
  'chat.recalled.self': 'You recalled a message',
  'chat.recalled.other': '{name} recalled a message',
  'chat.menu.recall': 'Recall',
  'chat.menu.copy': 'Copy',
  'chat.menu.select': 'Select',
  'chat.menu.forward': 'Forward',
  'chat.menu.quote': 'Quote',
  'chat.menu.delete': 'Delete',
  'chat.selection.count': '{n} selected · Forward / Delete / Save',
  'chat.status.sending': 'Sending…',
  'chat.status.sent': 'Delivered',
  'chat.status.failed': 'Failed. Tap to retry',
  'chat.detail.title': 'Chat Info',
  'chat.clear.title': 'Clear chat history?',
  'chat.clear.desc':
    "This deletes only this device's copy. Their side is unaffected, and it can't be undone.",

  // ── group ────────────────────────────────────────────────────
  'group.name': 'Group Name',
  'group.notice': 'Group Notice',
  'group.members': 'Group Members',
  'group.role.owner': 'Group Owner',
  'group.role.admin': 'Admin',
  'group.role.member': 'Member',
  'group.myNickname': 'My Alias in This Group',
  'group.qrCode': 'Group QR Code',
  'group.invite': 'Invite to Group',
  'group.invitePending': 'A Group Owner or Admin must approve first',
  'group.joinApproval': 'Join Approval',
  'group.transferOwner': 'Transfer Group Owner',
  'group.dissolve': 'Dissolve Group',
  'group.dissolveDesc': 'Everyone is removed and the chat ends for all members.',
  'group.memberCount': '{count} members',
  'group.mute': 'Mute',
  'group.pinned': 'Pin to top',
  'group.notice.empty': 'No group notice yet',

  // ── circle ───────────────────────────────────────────────────
  'circle.newPost': 'New Post',
  'circle.postPlaceholder': "What's on your mind…",
  'circle.publish': 'Post',
  'circle.all': 'All Posts',
  'circle.mine': 'My Posts',
  'circle.empty.title': 'Your Circle is empty',
  'circle.empty.desc': 'Post something. Only people in your contacts can see it.',
  'circle.comment': 'Comment',
  'circle.like': 'Like',
  'circle.delete': 'Delete this post',

  // ── me ───────────────────────────────────────────────────────
  'me.title': 'Me',
  'me.identityCode': 'My Identity Code',
  'me.myQr': 'My QR Code',
  'me.account': 'Account & Security',
  'me.privacy': 'Privacy',
  'me.onlyFriends': 'Friends only',
  'me.nickname': 'Name',
  'me.avatar': 'Photo',
  'me.qrSave': 'Save image',
  'me.logout': 'Log out',
  'me.logoutDesc':
    'Logging out only locks this device. Your chat history stays and is never deleted.',

  // ── settings ─────────────────────────────────────────────────
  'settings.title': 'Settings',
  'settings.notifications': 'Notifications',
  'settings.darkMode': 'Dark Mode',
  'settings.theme.light': 'Light',
  'settings.theme.dark': 'Dark',
  'settings.theme.system': 'Match system',
  'settings.language': 'Language',
  'settings.language.zhCN': '简体中文',
  'settings.language.en': 'English',
  'settings.autostart': 'Launch at Login',
  'settings.relayStation': 'Relay Station Settings',
  'settings.about': 'About NoChat',
  'settings.clearHistory': 'Clear Chat History',
  // toasts: toggle feedback + browser notification permission guidance
  'settings.notify.disableHint':
    'To turn off alerts, disable NoChat in your browser settings → Notifications',
  'settings.notify.unsupported':
    'This browser does not support notifications. Try Chrome, Edge, or a mobile browser.',
  'settings.notify.deniedHint':
    'Notifications are blocked. Enable NoChat in your browser settings → Notifications',
  'settings.notify.on': 'Notifications on',
  'settings.notify.noPermission':
    "Couldn't get notification permission. Enable it in your browser settings.",
  'settings.notify.permissionError':
    'Permission request failed. Enable notifications manually in your browser settings.',
  'settings.darkMode.on': 'Dark mode on',
  'settings.darkMode.off': 'Dark mode off',

  // ── security ─────────────────────────────────────────────────
  'security.viewGate': "Verify it's you",
  'security.faceOrFinger': 'Face or fingerprint',
  'security.locked': 'NoChat is locked',
  'security.wakeByScan': 'Unlock with your phone',
  'security.qrTtl': 'Code expires in 3 minutes. Refresh to regenerate.',
  'security.remoteLogout': 'Sign out remotely',
  'security.lastSeen': 'Last seen {time}',
  'security.gateFallback': "Can't verify? Use your Identity Code",

  // ── time ─────────────────────────────────────────────────────
  'time.today': 'Today',
  'time.yesterday': 'Yesterday',
  'time.justNow': 'Just now',
  'time.minutesAgo': '{n} min ago',
  'time.hoursAgo': '{n} h ago',

  // ── error ────────────────────────────────────────────────────
  'error.net.offline': "You're offline. Check your connection and try again.",
  'error.relay.unreachable':
    "Can't post right now. Switch to another Relay Station.",
  'error.input.tooLong': 'Too long. Trim it and try again.',
  'error.unknown': "That didn't work. Please try again.",
} satisfies Record<MessageKey, string>
