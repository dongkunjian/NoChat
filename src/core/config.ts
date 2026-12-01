// 分发地址配置。主开发在 GitHub；此地址是已上线的 PWA 入口。
// 二维码里放的是这个地址 + 你的名片码。换地址只需改这里，不影响已加的好友。
export const APP_ORIGIN = 'https://dongkunjian.github.io/NoChat/'

// 生成邀请链接：扫码的人打开它 → 自动加我为好友
export function inviteUrl(cardJson: string): string {
  return `${APP_ORIGIN}#/invite?c=${encodeURIComponent(cardJson)}`
}

// 跨设备配对链接：把恢复码装进 URL 片段（# 后面，不会发给任何服务器）。
// 还带上控制公钥：手机扫后能确认这是同一台号，随后 generate 自己的控制私钥来接管。
// 只给你自己的设备扫——谁拿到这个码，谁就是「你」。
export function pairingUrl(phrase: string, controlPub = ''): string {
  return `${APP_ORIGIN}#/pair?p=${encodeURIComponent(phrase)}${controlPub ? `&k=${encodeURIComponent(controlPub)}` : ''}`
}
