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

  // ── Phase 1 · security group (handoff / security / privacy / network / about / clear / invite / device / grant / pair / welcome) ──
  // handoff (shared by GrantView ↔ PairView)
  'handoff.noIdentity': "This device has no identity yet, so it can't hand the account over.",
  'handoff.sasFail': "Couldn't compute the verification code.",
  'handoff.sasFailDetail': 'Have the new device regenerate its QR code and scan again.',
  'handoff.computing': 'Computing the verification code…',
  'handoff.done': 'Authorized. The new device is joining…',
  'handoff.sendFail': "Couldn't send it. You're offline.",
  'handoff.sendFailDetail':
    'Check that this device is online, then have the new device refresh its QR code and scan again.',
  'handoff.authorizing': 'Authorizing…',
  'handoff.expired': 'Expired. Scan again',

  // security
  'security.identityCode.label': 'Identity Code',
  'security.identityCode.recheckHint': 'Verification needed to view again',
  'security.device.label': 'Signed-in Devices',
  'security.device.count': '{count} devices',
  'security.device.verifyRequired': 'Verify new device sign-ins',
  'security.device.verifyOn': 'New device sign-ins now require verification',
  'security.device.verifyOff': 'New device sign-ins no longer require verification — proceed at your own risk',

  // privacy
  'privacy.searchable.label': 'Let others find me by NC ID',
  'privacy.online.label': 'Show online status',
  'privacy.friendsOnly.off': 'Strangers can message you now',
  'privacy.searchable.on': 'Others can find you by NC ID',
  'privacy.searchable.off': 'Others can no longer find you by NC ID',
  'privacy.online.on': "Friends can see when you're online",
  'privacy.online.off': 'Online status hidden',

  // network
  'network.status.connected': 'Connected ({online}/{total})',
  'network.status.partial': 'Partially connected ({online}/{total})',
  'network.status.connecting': 'Connecting…',
  'network.status.offline': 'Not connected',
  'network.node.online': 'Online',
  'network.node.connecting': 'Connecting',
  'network.retry.toast': 'Reconnecting…',
  'network.switch.empty': 'No other Relay Station to switch to',
  'network.switch.done': 'Switched to {host}',
  'network.title': 'Network & Relay Stations',
  'network.status.label': 'Connection status',
  'network.domestic.label': 'Domestic route',
  'network.domestic.enabled': 'Enabled',
  'network.domestic.disabled': 'Not enabled yet',
  'network.region.cn': 'Domestic',
  'network.region.overseas': 'International',
  'network.node.filing': 'ICP filing {icp}',
  'network.node.unfiled': 'Not filed',
  'network.node.switch': 'Switch',
  'network.reconnect': 'Reconnect',
  'network.gap.notice':
    'Domestic relays go live only with a real ICP filing number. Ops fills that in — no fake numbers in the code.',
  'network.honest.lead': 'What are these nodes:',
  'network.honest.relay':
    "A Relay Station only forwards your encrypted messages. It can't see the content or get your identity.",
  'network.honest.failover':
    'Domestic nodes are faster; international ones are backups. If one fails, it switches automatically — or you can switch manually here.',

  // about
  'about.repo.copied': 'Repo link copied',
  'about.repo.copyFailed': "Couldn't copy. Please copy it manually.",
  'about.check.fail': "Couldn't reach the update server. Try again later.",
  'about.check.available': 'Version v{version} is available',
  'about.check.latest': "You're up to date",
  'about.link.openFailed': "Couldn't open the link. Please visit it manually.",
  'about.version': 'Version',
  'about.e2ee': 'End-to-end encryption',
  'about.e2ee.desc': 'Keys stay on this device',
  'about.license': 'Open-source license',
  'about.check.action': 'Check for updates',
  'about.check.checking': 'Checking…',
  'about.repo': 'Source code',
  'about.repo.copyHint': 'Tap to copy',
  'about.download': 'Download v{version}',

  // clear
  'clear.confirmWord': 'Clear',
  'clear.phrase.readError': "Couldn't read your Identity Code. Try again later.",
  'clear.phrase.copyError': 'Couldn\'t copy. Write down the 12 words above by hand.',
  'clear.done': 'Local data cleared',
  'clear.fail': "Couldn't clear. Try again.",
  'clear.title': 'Clear local data',
  'clear.step1.lead': 'Write down your Identity Code first',
  'clear.step1.desc':
    "Clearing deletes this device's chat history, contacts, and identity for good. You can still recover the account — but only if you have these 12 words.",
  'clear.step1.warn':
    'Without these 12 words, the account is gone for good after clearing: no friends or groups can be recovered, and no one can help you restore it.',
  'clear.step1.reading': 'Reading…',
  'clear.step1.reveal': 'Show my 12-word Identity Code',
  'clear.step1.later': "I haven't written it down. Don't delete yet",
  'clear.step2.lead': 'Write down the 12 words, then confirm once more',
  'clear.step2.copyHint':
    'Copy them in order onto paper. Then check the box below and type "{confirmWord}" to confirm.',
  'clear.step2.copied': 'Copied! Write it on paper now',
  'clear.step2.offlineHint':
    "Copying isn't enough: write it on paper or save it offline. Don't leave it only in your clipboard.",
  'clear.step2.acked':
    "I've written these 12 words on paper and understand that local data can't be recovered after clearing.",
  'clear.step2.typeHint': 'Type "{confirmWord}" to confirm',
  'clear.step2.clearing': 'Clearing…',
  'clear.step2.clearAll': 'Clear all data on this device',
  'clear.honest.lead': 'What happens after clearing:',
  'clear.honest.local':
    'Chat history, contacts, groups, and identity on this device are all deleted — back to a first-run state.',
  'clear.honest.otherDevices': "Other devices are unaffected; this device won't receive new messages either.",
  'clear.honest.return':
    'To come back, use the 12 words you just wrote down and restore from "I already have one" — contacts come back, chat history doesn\'t.',
  'clear.honest.logout': 'Just stepping away? Log out instead: it only locks the screen and deletes nothing.',

  // settings / welcome
  'settings.language.zhTW': 'Traditional Chinese',
  'settings.language.zhTW.pending': 'Traditional Chinese is coming soon. Use Simplified Chinese or English for now.',
  'welcome.theme.system': 'Follow system',

  // invite
  'invite.invalid.noCard': 'This invite has no card. The link may be incomplete.',
  'invite.defaultName': 'Unnamed friend',
  'invite.invalid.unreadable': "Couldn't read this invite",
  'invite.networkError': "You're offline. Try again later.",
  'invite.title': 'Send friend request',
  'invite.loading': "Reading your friend's card…",
  'invite.sending': "Sending… No confirmation needed — it'll go out in a moment.",
  'invite.greeting.label': 'Who I am (optional — leave blank)',
  'invite.greeting.placeholder': "e.g. It's me, Xiaozhang",
  'invite.greeting.hint': 'Add a note above if you like. It sends either way.',
  'invite.done': 'Friend request sent to {name}. Waiting for them to accept.',
  'invite.done.hint': "You'll appear in each other's contacts once they accept.",
  'invite.back': 'Go back',
  'invite.failed': "Couldn't send the request",

  // device
  'device.remove.failed': "Couldn't remove. Try again later.",
  'device.remove.lastOne': 'Removed. This is now the only device using this account.',
  'device.remove.done': 'Removed.',
  'device.empty.title': 'No other devices yet',
  'device.empty.desc': 'Open NoChat on another phone or computer, tap Add Device, and scan.',
  'device.fallbackName': 'Device',
  'device.thisDevice': 'This device',
  'device.removedHint': "Removed · This device won't sync anymore",
  'device.lastSeen': 'Last seen {time}',
  'device.neverOnline': 'Never seen online',
  'device.remove': 'Remove',
  'device.add': 'Add device',
  'device.honest.sync': 'All these devices share your one account. Messages and contacts sync between them.',
  'device.honest.noServer':
    'NoChat has no server, so Remove only stops new messages from syncing — old ones stay on that device. To fully disconnect, you must reset your identity, which means re-adding everyone in your contacts.',
  'device.remove.confirmTitle': 'Remove this device?',
  'device.remove.confirmBody1': 'After removal, this device stops receiving new messages and syncing contacts.',
  'device.remove.confirmBody2':
    "But old messages and your identity stay on it, and it can still be viewed offline — we can't delete them because there's no central server to do it.",
  'device.remove.resetHint': 'Want a full disconnect? Reset your identity.',
  'device.remove.removing': 'Removing…',

  // grant
  'grant.device.phone': 'Phone',
  'grant.device.tablet': 'Tablet',
  'grant.device.desktop': 'Computer',
  'grant.device.unknown': "Not stated (the new device didn't say whether it's a phone or tablet)",
  'grant.thisDevice': 'This device',
  'grant.linkIncomplete': 'This authorization link is incomplete.',
  'grant.linkIncompleteDetail': 'Go back to the new device, regenerate the QR code, and scan it with this device again.',
  'grant.noIdentityDetail': 'Create or restore your identity in Me, then come back to authorize.',
  'grant.doneDetail': "Contacts will sync over; chat history won't.",
  'grant.title': 'Authorize this device',
  'grant.confirmTitle': 'Authorizing this device',
  'grant.confirmHint':
    "Check that every item below matches the new device's screen before tapping the button at the bottom.",
  'grant.field.newDeviceType': 'New device type',
  'grant.field.requestTime': 'Request received at',
  'grant.field.requestId': 'Request ID',
  'grant.field.authorizer': 'Authorized by (this device)',
  'grant.sas.caption': "Verification code · Must match the new device's screen",
  'grant.fp.caption': 'Identity fingerprint · First 6 characters of the public key; must match the other device',
  'grant.expired': 'This authorization has expired. Scan again.',
  'grant.countdown': '{countdown} remaining',
  'grant.check.sas': 'The 6-digit verification codes match',
  'grant.check.fp': 'The identity fingerprints match',
  'grant.approve': 'All match — authorize this device',
  'grant.notMine': "This isn't my device",
  'grant.foot.synced':
    "Once authorized, the new device can send and receive messages for the same account. Contacts sync; chat history doesn't.",
  'grant.foot.warning':
    'If either string differs anywhere, someone is impersonating — tap "This isn\'t my device".',
  'grant.boundary':
    "Note: the new device has no identity yet, so this device can't verify who it is. The signature here is only for later review — the real check is the two strings you just compared visually.",
  'grant.failed': "Couldn't authorize",
  'grant.retry': 'Try again',
  'grant.backToDevices': 'Back to devices',

  // pair
  'pair.title': 'Scan to pair',
  'pair.scan.lead':
    "Place the QR code shown on the new device inside the frame. Scanning isn't authorization — you'll still need to compare the verification code.",
  'pair.cam.noCamera': "This device/browser won't allow camera access. Use Manual entry below.",
  'pair.cam.noDetector': "This browser can't auto-detect QR codes. Use Manual entry below.",
  'pair.cam.denied': 'Camera permission was denied. Allow camera access in your browser settings, or use Manual entry below.',
  'pair.cam.failed': "The camera won't open — it may be in use by another app. Try once more, or use Manual entry below.",
  'pair.cam.wrongCode': "That's not an Add Device code. Point the camera at the QR code on the new device's screen.",
  'pair.manual.notFound':
    "No device code found in that text. Copy the entire line of link text below the new device's QR code.",
  'pair.cam.starting': 'Opening camera…',
  'pair.cam.align': 'Line up the QR code for auto-detection',
  'pair.cam.retry': 'Try once more',
  'pair.manual.hide': 'Hide manual entry',
  'pair.manual.show': "Can't scan? Enter manually",
  'pair.manual.placeholder': "Paste the entire line of link text below the new device's QR code here",
  'pair.manual.submit': 'Pair with this text',
  'pair.validity': 'This code is valid for 3 minutes and works once. Only scan it on your own device.',
  'pair.confirm.title': 'Check these 6 digits',
  'pair.confirm.lead': 'The new device shows the same string. Tap the button only if both match exactly.',
  'pair.sas.expired': 'This verification code has expired. Scan again.',
  'pair.sas.hint': 'Both devices must show the same string. Any difference means someone is in the middle.',
  'pair.validFor': 'Still valid',
  'pair.check.sas': 'The 6 digits match on both devices',
  'pair.approve': 'They match — authorize this device',
  'pair.reject': "They don't match — cancel",
  'pair.doneDetail': "Contacts will sync automatically; chat history won't.",
  'pair.doneHint':
    "Once authorized, this new device can send and receive messages for the same account. Contacts sync; chat history doesn't.",
  'pair.failed': "Couldn't complete pairing",
  'pair.rescan': 'Scan again',

  // welcome
  'welcome.install.noPrompt': "Your browser didn't offer to install. Open its menu and choose Add to Home Screen.",
  'welcome.install.dismissed': 'Installation cancelled. Tap again if you want to install.',
  'welcome.install.installing': 'Installing…',
  'welcome.install.tip': 'Once installed, it opens with one tap. Use the home screen icon next time.',

  // group + circle · Phase 1 append (128)
  'group.chat.nameUpdated': 'Group name updated',
  'group.chat.noticeUpdated': 'Group notice updated',
  'group.chat.rotateKeyConfirm': 'Rotate the group key? Everyone else must get the new key to keep chatting.',
  'group.chat.keyRotated': 'Group key rotated; members notified',
  'group.chat.keyRotateFail': 'Couldn\'t rotate the group key',
  'group.chat.leaveConfirm': 'Leave this group? This device\'s chat history will be cleared and your Identity Code can\'t be recovered.',
  'group.chat.sendFail': 'Couldn\'t send. Try again.',
  'group.chat.imageFail': 'Couldn\'t send the image',
  'group.chat.record.unsupported': 'Voice recording isn\'t supported here',
  'group.chat.record.sendFail': 'Couldn\'t send the voice message',
  'group.chat.record.micDenied': 'Can\'t use the microphone. Check permissions.',
  'group.chat.record.playFail': 'Couldn\'t play it back',
  'group.chat.voiceSeconds': '{n}s',
  'group.chat.kickConfirm': 'Remove this member? They won\'t see group messages anymore.',
  'group.chat.kicked': 'Removed',
  'group.chat.kickFail': 'Couldn\'t remove this member',
  'group.chat.invited': 'Invited to the group',
  'group.chat.inviteFail': 'Invite failed. Try again.',
  'group.chat.emptyTitle': 'No one has posted here yet',
  'group.chat.emptyDesc': 'Invite people you know to get things going.',
  'group.chat.inviteButton': 'Invite friends to the group',
  'group.chat.imageAlt': 'Image message',
  'group.chat.imagePlaceholder': '[Image]',
  'group.chat.messagePlaceholder': '[Message]',
  'group.chat.recording': 'Recording {n}s · tap again to send',
  'group.chat.placeholder': 'Say something…',
  'group.chat.nameLabel': 'Group name',
  'group.chat.noticeUnset': 'No notice written yet',
  'group.chat.noticePlaceholder': 'Write a notice…',
  'group.chat.memberSection': 'Group members ({count})',
  'group.chat.kickButton': 'Remove',
  'group.chat.inviteShort': 'Invite friends',
  'group.chat.rotateKey': 'Rotate group key',
  'group.chat.leave': 'Leave this group',
  'group.chat.inviteEmpty': 'No contacts available to invite',
  'group.manage.hint': 'Whoever invited someone is responsible. You can only remove people you invited; the group key changes after removal.',
  'group.manage.title': 'Group management',
  'group.manage.ownerOnlyApproval': 'Group Owner approval required',
  'group.manage.ownerOnlyTitle': 'Only the Group Owner can manage this group',
  'group.manage.ownerOnlyDesc': 'The Group Owner manages the notice, name and members. You can still chat here.',
  'group.manage.backToChat': 'Back to group chat',
  'group.create.title': 'New group chat',
  'group.create.done': 'Done ({n})',
  'group.create.minFriends': 'Pick at least 2 friends to create a group.',
  'group.create.notFound': 'No friend found',
  'group.create.notFoundDesc': 'Try another name, or add a friend first.',
  'group.create.emptyDesc': 'A group needs at least 2 friends. Add some first.',
  'group.create.hint': 'Pick at least 2 friends; you\'ll enter the group automatically.',
  'group.create.fail': 'Couldn\'t create the group. Check your connection and try again.',
  'group.info.title': 'Group chat info',
  'group.info.addMember': 'Add',
  'group.info.leave': 'Leave group',
  'group.defaultName': 'Group chat',
  'group.invite.fail': 'Couldn\'t send invites. Check your connection and try again.',
  'group.invite.empty': 'No friends to invite',
  'group.invite.emptyDesc': 'All your friends are already in the group. Add new friends first.',
  'group.invite.hint': 'A Group Owner or Admin must approve; members already in the group aren\'t listed.',
  'group.invite.sending': 'Sending',
  'group.invite.sendCount': 'Send invites ({count})',
  'group.invite.send': 'Send invites',
  'group.name.short': 'Group name',
  'group.members.manage': 'Manage group members',
  'group.members.remove': 'Remove',
  'group.members.empty': 'No members yet',
  'group.members.emptyDesc': 'Invite friends via "Invite to Group" and they\'ll show up here.',
  'group.members.hint': 'The Group Owner and Admins can\'t be removed; you can only remove people you invited.',
  'group.nameEdit.current': 'Current: {name}',
  'group.nameEdit.placeholder': 'Enter a new group name',
  'group.nameEdit.min': 'At least {n} characters.',
  'group.nameEdit.max': 'At most {n} characters.',
  'group.nameEdit.hint': '{min}–{max} characters. Everyone in the group will see the change.',
  'group.nameEdit.fail': 'Couldn\'t save the change. Check your connection and try again.',
  'group.nicknameEdit.empty': 'Your alias can\'t be empty.',
  'group.nicknameEdit.max': 'At most {n} characters for your alias.',
  'group.nicknameEdit.placeholder': 'Enter your alias',
  'group.nicknameEdit.hint': 'Shown only in this group; your name and friend aliases aren\'t affected.',
  'group.nicknameEdit.fail': 'Couldn\'t save. Try again later.',
  'group.noticeEdit.title': 'Edit group notice',
  'group.noticeEdit.placeholder': 'Write something for members, like rules, event times, or reminders…',
  'group.noticeEdit.hint': 'At most {n} characters. All members can see it.',
  'group.noticeEdit.left': '{n} characters left',
  'group.noticeEdit.fail': 'Couldn\'t save. Check your connection and try again.',
  'group.noticeEdit.clearConfirmTitle': 'Clear the group notice?',
  'group.noticeEdit.clearConfirmDesc': 'Once saved, members won\'t see any notice.',
  'group.noticeEdit.clear': 'Clear',
  'group.notice.emptyDesc': 'Use the notice for group rules and important updates; every member can see it.',
  'group.notice.writeFirst': 'Write the first notice',
  'group.notice.modify': 'Edit group notice',
  'group.qr.alt': '{name}\'s group QR code',
  'group.qr.joinHint': 'Scan to join; a Group Owner or Admin must approve',
  'group.qr.validity': 'The group QR code is valid for 7 days. Generate a new one after it expires.',
  'group.qr.generating': 'Generating',
  'group.qr.refresh': 'Get a new code',
  'group.transfer.offline': 'Saved on this device, but the Relay Station is unreachable, so others can\'t see it yet.',
  'group.transfer.fail': 'Transfer failed. Try again later.',
  'group.transfer.empty': 'No other members yet',
  'group.transfer.emptyDesc': 'Invite friends first before transferring the Group Owner role.',
  'group.transfer.hint': 'You become a regular member after transfer. This can\'t be undone.',
  'group.transfer.confirm': 'Confirm transfer',
  'group.transfer.confirmTitle': 'Transfer Group Owner to {name}?',
  'group.dismiss.fail': 'Couldn\'t dissolve the group. Check your connection and try again.',
  'group.dismiss.memberCount': '{count} members',
  'group.dismiss.confirmTitle': 'Dissolve group?',
  'group.dismiss.confirmDesc': 'All {count} members will be removed and chat history and files can\'t be recovered.',
  'group.dismiss.confirm': 'Dissolve',
  'common.unnamedFriend': 'Unnamed friend',
  'common.modify': 'Edit',
  'common.goContacts': 'Find friends',
  'common.view': 'View',
  'common.edit': 'Edit',
  'common.saving': 'Saving…',
  'common.unset': 'Not set',
  'time.monthDay': '{m}/{d} {time}',
  'circle.empty.sub': 'Nobody has posted yet',
  'circle.empty.postFirst': 'Post your first update',
  'circle.post.maxImages': 'At most {n} images',
  'circle.post.imageFail': 'Couldn\'t load one image',
  'circle.post.maxImagesExtra': 'At most {n} images; the rest weren\'t added',
  'circle.post.saveFail': 'Couldn\'t save locally; the post wasn\'t kept',
  'circle.post.empty': 'Write something first',
  'circle.post.relayReject': 'The Relay rejected it. The post is kept locally; try again later.',
  'circle.post.relayFail': 'Can\'t post to your Circle right now; the post is kept locally',
  'circle.post.deleteHint': 'Deleting only removes your local copy; others keep theirs',
  'circle.detail.title': 'Circle post',
  'circle.detail.commentLocal': 'Comments are stored locally and sync later once connected',
  'circle.detail.commentToast': 'Comments are only local for now; they sync after comment event 1020 is connected',
  'circle.detail.noComments': 'No comments yet. Say the first thing.',
  'circle.detail.commentPlaceholder': 'Comment…',
} satisfies Record<MessageKey, string>
