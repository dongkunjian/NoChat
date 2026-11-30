// 分发地址配置。主开发在 GitHub；此地址是已上线的 PWA 入口。
// 二维码里放的是这个地址 + 你的名片码。换地址只需改这里，不影响已加的好友。
export const APP_ORIGIN = 'https://dongkunjian.github.io/NoChat/'

// 生成邀请链接：扫码的人打开它 → 自动加我为好友
export function inviteUrl(cardJson: string): string {
  return `${APP_ORIGIN}#/invite?c=${encodeURIComponent(cardJson)}`
}
