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

  // ── common · Phase 1 (honest / clipboard / phrase / busy) ─────────
  'common.clipboard.empty': 'Nothing on the clipboard',
  'common.clipboard.blocked':
    'The browser blocked clipboard access. Press and hold the field to paste manually.',
  'common.honest.lead': 'First, be clear:',
  'common.honest.contactsSynced':
    'Once restored, your contacts come with you — <strong>chat history doesn\'t</strong>. Those messages stay on the device where you had them.',
  'common.honest.loseWarning':
    'These 12 words are your account. Lose them and the contacts on that account are gone for good — nobody can help, including us.',
  'common.phrase.countShort': 'You need 12 words, separated by spaces. Not one fewer.',
  'common.phrase.faceFail': "That didn't match. Try again, or use your Identity Code below.",
  'common.phrase.wrongDevice':
    "These 12 words aren't the account on this device. Check them again.",
  'common.phrase.recheck': "That didn't match. Check them again.",
  'common.busy.recognizing': 'Verifying…',
  'common.busy.verifying': 'Verifying…',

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

  // ── identity · Phase 1 (create / scan / input) ──────────────────────
  'identity.create.existingError':
    'An identity already exists on this device. To view your Identity Code, go to Me → My Identity Code.',
  'identity.create.generateFail': "Couldn't create an identity. Try again.",
  'identity.code.lead':
    'These 12 words are the <b>only way</b> back to your identity. Shown once — write them down, screenshot, or copy them.',
  'identity.code.copySuccess': 'Identity Code copied',
  'identity.code.copyFail': "Couldn't copy. Write them down by hand.",
  'identity.code.enterFail': "Couldn't enter. Try again.",
  'identity.code.entering': 'Entering…',
  'identity.scan.noCamera':
    'This device/browser can\'t use the camera. Use "Enter Identity Code" below instead.',
  'identity.scan.noDetector':
    'This browser can\'t detect QR codes. Use "Enter Identity Code" below instead.',
  'identity.scan.cameraDenied':
    'Camera access was denied. Allow it in your browser settings, or use "Enter Identity Code" below.',
  'identity.scan.cameraBusy':
    "The camera won't open — another app may be using it. Try again, or use \"Enter Identity Code\" below.",
  'identity.scan.lead': 'Fit the Identity Code QR code from your other device into the frame.',
  'identity.scan.openingCamera': 'Opening camera…',
  'identity.scan.alignHint': 'Line up the QR code to scan automatically',
  'identity.scan.manualFallback': "Can't scan? Enter Identity Code",
  'identity.input.wordCount':
    'You need 12 words, but there are only {n}. Separate them with spaces.',
  'identity.input.badWord': "Word {n} isn't in the word list. Check that one.",
  'identity.input.restoredBoth': 'Restored {contacts} contacts and {groups} groups',
  'identity.input.restoredContacts': 'Restored {contacts} contacts',
  'identity.input.unrecognized': "That didn't match. Check the 12 words.",
  'identity.input.lead':
    'Nobody memorizes 12 words. Just paste the Identity Code you saved in your notes.',
  'identity.input.pastePlaceholder': 'Paste here, or type the 12 words (separated by spaces)',
  'identity.input.connecting': 'Connecting…',
  'identity.version': 'NoChat v{version}',

  // ── phrase (identity-code gate / temporary reveal) ─────────────────
  'phrase.gate.noFace':
    'No face verification is available on this device. Use your Identity Code below.',
  'phrase.gate.tooManyFails':
    'Still wrong. Check the 12 words you wrote down, or use face verification on this device.',
  'phrase.gate.lead':
    'These 12 words are your account — anyone who sees them can take it. Confirm it\'s you first.',
  'phrase.gate.noFaceHint':
    "Face verification isn't set up on this device. Use your Identity Code below.",
  'phrase.gate.codeLabel': 'Verify with Identity Code',
  'phrase.gate.codePlaceholder': 'Enter the 12 words in order, separated by spaces',
  'phrase.gate.verifyButton': 'Verify and view',
  'phrase.gate.localOnly':
    'Verification happens only on this device. <strong>Your Identity Code is never sent anywhere</strong>, and no network is used.',
  'phrase.gate.saveHint':
    'Once you\'ve seen it, write it on paper. Don\'t screenshot it, don\'t paste it into chats, and don\'t send it to anyone — not even "support".',

  // ── phrase.show (temporary reveal) ─────────────────────────────────
  'phrase.show.readFail': "Couldn't read your Identity Code. Go back and try again.",
  'phrase.show.copyFail': "Couldn't copy. Write down the 12 words above by hand.",
  'phrase.show.lead': 'These 12 words are your account',
  'phrase.show.autoHide':
    'Write them on paper, in order, without mistakes. Hides automatically in {n} seconds.',
  'phrase.show.reading': 'Reading…',
  'phrase.show.copiedHint': 'Copied! Write it on paper now',
  'phrase.show.copyWarning':
    "Copying isn't enough: write it on paper or save it offline, not just in the clipboard.",
  'phrase.show.hideNow': 'Done viewing — hide now',
  'phrase.show.saveNote':
    'Write it on paper, or store it offline. <strong>Don\'t screenshot it, don\'t paste it into chats, and don\'t send it to anyone</strong> — not even "support".',
  'phrase.show.loseWarning':
    'Lose these 12 words and the contacts on this account are gone for good — nobody can help, including us.',
  'phrase.show.othersAreYou':
    'Whoever has them becomes "you". The more people who see them, the less safe your account is.',

  // ── qr (my QR code) ────────────────────────────────────────────────
  'qr.buildFail': "Couldn't generate the code. Try again.",
  'qr.notReady': "The code isn't ready yet. Hang on.",
  'qr.saved': 'Saved to photos',
  'qr.ncLabel': 'NC ID: {nc}',
  'qr.noNcYet': 'No NC ID set yet',
  'qr.tip':
    'Scanning this code only shows my NC ID card.<br />To add me as a friend, I have to approve it.',
  'qr.savePressed': 'Saved',

  // ── nc (set NC ID) ─────────────────────────────────────────────────
  'nc.validate.empty': 'Enter a new NC ID',
  'nc.validate.space': "An NC ID can't contain spaces",
  'nc.validate.chars': 'Letters and numbers only — no symbols or Chinese characters',
  'nc.validate.tooShort': 'At least 2 characters',
  'nc.validate.tooLong': 'At most 16 characters',
  'nc.sameAsCurrent': "That's your current NC ID",
  'nc.saveOffline': "You're offline and the ID wasn't published. Check your connection and try again.",
  'nc.saveFail': "Couldn't save. Try again.",
  'nc.result.title': 'Result',
  'nc.edit.title': 'Set my NC ID',
  'nc.result.saved': 'NC ID saved',
  'nc.result.sub': 'Your NC ID is now {nc}.<br />People can find you by it.',
  'nc.edit.current': 'Current: {nc}',
  'nc.edit.currentEmpty': 'Current: no NC ID set yet',
  'nc.edit.placeholder': 'New NC ID (letters/numbers)',
  'nc.busy.saving': 'Saving…',

  // ── device (add device / verification code / approval) ─────────────
  'device.title': 'Add Device',
  'device.qr.genFail': "Couldn't generate the QR code. Try again.",
  'device.qr.genFailHint':
    'If the connection is shaky, use "Enter Identity Code" below instead.',
  'device.offer.legacyReject':
    'Received an outdated payload with no verification code — rejected. Ask the other device to update and scan again.',
  'device.offer.legacyWhy':
    "Without a verification code there's no way to confirm it's really your device, so it can't restore your identity.",
  'device.offer.formatReject':
    'The verification code or identity fingerprint is malformed — rejected.',
  'device.offer.regenHint': 'Ask the other device to regenerate its QR code and scan again.',
  'device.offer.expiredReject': 'This verification code has expired — rejected.',
  'device.claim.syncing': 'All set. Syncing…',
  'device.claim.contactsSynced': 'Contacts synced ({n} friends)',
  'device.claim.autoFill': 'Your contacts will fill in when you open your next device.',
  'device.claim.restoreFail': "Couldn't bring your account over. Try again.",
  'device.claim.manualHint':
    'You can also type your Identity Code instead: tap "Enter Identity Code" below.',
  'device.reject.done': 'You rejected this add request.',
  'device.reject.hint':
    "If you're sure it's your device, just scan again. If it doesn't match, stop — someone may be impersonating you.",
  'device.sas.computeFail': "Couldn't compute the verification code.",
  'device.sas.computeFailNoId':
    "This device has no identity set, or the new device's code is incomplete. Refresh the QR code and scan again.",
  'device.sas.computeFailNet':
    "Check this device's connection, then have the new device refresh its QR code and scan again.",
  'device.approve.sending': 'Added. The new device is joining…',
  'device.approve.fail': "Couldn't send it — you're offline. Try again later.",
  'device.approve.failHint':
    "Check this device's connection, then have the new device refresh its QR code and scan again.",
  'device.noIdentity':
    "NoChat isn't set up on this device, so it can't hand over the account.",
  'device.noIdentityHint':
    'Restore your account with "Enter Identity Code" first, then scan this code.',
  'device.new.lead': 'Scan this code with the NoChat you already use',
  'device.new.noScanHint': 'No phone to scan with? Tap "Enter Identity Code" below.',
  'device.new.qrAlt': 'QR code for adding a device',
  'device.qr.expiredTitle': 'This code expired',
  'device.qr.expiredDesc': "Get a new one — nothing you've done is lost.",
  'device.qr.countdown': 'Expires in <strong>{time}</strong>',
  'device.qr.refresh': 'Get a new QR code',
  'device.new.foot':
    'This code is valid for 3 minutes, one use only.<br />Only your own devices should scan it. Anyone who has it can use your account.',
  'device.verify.title': 'Check these 6 digits',
  'device.verify.lead':
    'The same 6 digits and the same identity fingerprint appear on your other device. They must match exactly.',
  'device.verify.expired':
    'This verification code expired. Ask that device to regenerate its QR code.',
  'device.fingerprint.label': 'Identity fingerprint · first 6 public-key chars',
  'device.valid.label': 'Still valid',
  'device.agree.check': 'The 6 digits and identity fingerprint match on both sides',
  'device.sas.expiredAction': 'Expired — scan again',
  'device.verify.confirm': 'They match — add this device',
  'device.verify.cancel': "Doesn't match — cancel",
  'device.verify.foot':
    "If it doesn't match, don't tap. Once added, your contacts sync over — chat history doesn't.",
  'device.approve.title': 'Add NoChat to this new device?',
  'device.approve.lead':
    'First check that the new device shows the same 6 digits and the same identity fingerprint. Scanning is not authorizing.',
  'device.approve.expired':
    'This verification code expired. Have the new device refresh its QR code and scan again.',
  'device.approve.targetLabel': "Which device you're authorizing",
  'device.approve.targetValue': 'The new device (the one that scanned this code)',
  'device.approve.timeLabel': 'Code generated at',
  'device.approve.point1': 'Once added, both devices can send and receive for the same account',
  'device.approve.point2': 'Contacts sync automatically',
  'device.approve.point3': "Chat history doesn't sync",
  'device.approve.aside': 'Only do this for your own devices.',
  'device.approve.busy': 'Adding…',
  'device.approve.confirm': 'They match — add',
  'device.approve.notMine': 'Not my device',
  'device.error.title': "Couldn't add",
  'device.error.retry': 'Try again',

  // ── recovery (restore identity) ────────────────────────────────────
  'recovery.title': 'Restore Identity',
  'recovery.state.idle': 'Getting ready to restore…',
  'recovery.state.awaiting':
    'Waiting for your other device to scan. If there\'s no response in 30 seconds, it switches to entering the 12-word Identity Code.',
  'recovery.state.phraseEntered':
    'Enter the 12 words you saved, separated by spaces. Your contacts and groups are found automatically after that.',
  'recovery.state.phraseError': "That Identity Code doesn't match. Check the 12 words.",
  'recovery.state.derived': 'Identity Code recognized. Connecting to the Relay Station.',
  'recovery.state.announcing': 'Broadcasting the restore request.',
  'recovery.state.collecting':
    'Request sent. Waiting for devices holding your data to respond.',
  'recovery.state.merging': 'Got a response. Merging contacts and groups.',
  'recovery.state.partialReady': 'Contacts are restored. Still searching in the background.',
  'recovery.state.partial': 'Some data was restored. Still searching in the background.',
  'recovery.state.complete': 'Restore complete.',
  'recovery.state.degradedEmpty':
    'The Identity Code works, but your contacts are empty for now. Still searching in the background.',
  'recovery.state.failedOffline': "Can't reach the Relay Station right now. Try again later.",
  'recovery.state.failedNoData':
    'No device on the network has your data yet. Wait a bit, or ask a friend to open NoChat once.',
  'recovery.backupBoth': 'Old backup restored too: {contacts} contacts and {groups} groups',
  'recovery.backupContacts': 'Old backup restored too: {contacts} contacts',
  'recovery.progress':
    'Restore {percent}% · Contacts {contacts} · Groups {groups} · Posts {posts} · Messages {messages}',
  'recovery.scanning':
    "Waiting for your other device to scan. No worries if it doesn't — after 30 seconds it switches to entering your Identity Code.",
  'recovery.skipScan': 'Enter Identity Code directly',
  'recovery.honest.last': "Don't enter it on someone else's device, and don't give it to anyone.",

  // ── lock (screen lock / wake / sign out) ───────────────────────────
  'lock.faceUnavailable':
    'No face verification is available on this device. Use your Identity Code below.',
  'lock.tooManyFails':
    'Still wrong. Check the 12 words you wrote down, or use face verification on this device.',
  'lock.logoutFlash': 'Logged out. Your chat history is still on this device.',
  'lock.logout.lead':
    'Logging out keeps your chat history on this device — <strong>nothing is deleted</strong>.<br />To get back in, verify with face or Identity Code.',
  'lock.logout.clearHint':
    'To delete your history too, go to Settings → Clear Local Data.',
  'lock.logout.confirm': 'Log out',
  'lock.logout.busy': 'Logging out…',
  'lock.wake.title': 'Scan this code with NoChat on your phone to wake this device',
  'lock.wake.qrAlt': 'QR code for waking this device',
  'lock.wake.valid': 'Valid for {time}. A new one is generated automatically when it expires.',
  'lock.wake.refresh': 'Get a new code',
  'lock.wake.hint':
    'This is a one-time wake request. It contains no Identity Code. Until phone support ships, enter with face verification or your Identity Code.',
  'lock.wake.fallback': 'Use face / Identity Code instead',
  'lock.locked.lead':
    'Chat content is hidden. Nothing was deleted — your history is still here.<br />Get back in with face verification, your Identity Code, or your phone.',
  'lock.locked.faceButton': 'Wake with face',
  'lock.locked.noFaceHint':
    "Face verification isn't set up on this device. Use your Identity Code below.",
  'lock.locked.codeLabel': 'Or enter your Identity Code (12 words, separated by spaces)',
  'lock.locked.codePlaceholder': 'Enter in order, separated by spaces',
  'lock.locked.verifyButton': 'Verify and wake',
  'lock.locked.foot':
    'Locking only hides the screen; nothing is encrypted. Your chat history stays on this device and nobody can take it.',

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
