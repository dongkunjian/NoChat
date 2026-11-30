// 分发地址配置。主开发在 GitHub；Gitee 是国内辅助镜像。
// 二维码里放的是这个地址 + 你的名片码。换地址只需改这里，不影响已加的好友。
export const APP_ORIGIN = 'https://dkj8.gitee.io/nochat-app/'

// 生成邀请链接：扫码的人打开它 → 自动加我为好友
export function inviteUrl(cardJson: string): string {
  return `${APP_ORIGIN}#/invite?c=${encodeURIComponent(cardJson)}`
}
