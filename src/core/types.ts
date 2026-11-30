// 核心数据模型与接口契约。所有模块以此为准。

// 身份密钥（全部仅存本地）。由 12 字节恢复码种子确定性派生。
export interface IdentityKeys {
  seedHex: string     // 12B 种子（=恢复码还原出的东西）
  edSeedHex: string   // 32B Ed25519 私钥种子
  xSeedHex: string    // 32B X25519 私钥种子
  edPubHex: string    // 身份 ID
  xPubHex: string     // 加密公钥
}

export interface Profile {
  pubkey: string        // Ed25519 公钥 = 身份 ID
  xpub: string          // X25519 公钥 = 加密用（随签名资料发布）
  displayName: string   // 昵称
  realName: string      // 真名，可空
  avatar: string        // dataURL 或内置头像标识，可空
  bio: string           // 签名，可空
  sig: string           // 私钥对资料规范串的签名
  updatedAt: number
}

export interface Contact {
  pubkey: string
  remark: string        // 仅本地，不传播
  profile?: Profile     // 缓存的名片
  addedAt: number
}

export interface Member {
  pubkey: string
  invitedBy: string     // 谁拉进来的（pubkey），用于「谁拉谁负责」
}

export interface Group {
  id: string            // 随机 group_id
  key: string           // base64 群对称密钥（仅本地）
  keyVersion: number    // 群钥匙版本号，递增防重放
  members: Member[]
  createdAt: number
}

export type MessageStatus = 'sending' | 'sent' | 'failed'
export type MessageType = 'text' | 'voice' | 'image' | 'emoji'

// 媒体载荷（图片/语音在发送前加密，明文仅本地留存用于展示）
export interface MediaPayload {
  mime: string
  dataUrl: string     // 本地明文 dataURL（仅本机存储展示）
  durationMs?: number // 语音时长
  cipher?: string     // 加密后的 dataURL（走中继传输）
}

export interface Message {
  id: string            // 事件 id
  convId: string        // 会话 id：单聊=对方 pubkey；群聊=group id
  kind: 'dm' | 'group'
  from: string          // 发送者 pubkey
  to?: string           // 单聊接收者
  groupId?: string
  type: MessageType     // 文字/语音/图片/表情
  plaintext: string     // 文本或表情；图片的 dataURL 见 media
  media?: MediaPayload  // 图片/语音载荷
  ciphertext: string    // 原始密文（审计/重解用）
  ts: number
  status: MessageStatus
}

// 中继上传输的事件（Nostr 风格），密文 + 签名，中继看不到内容
export interface WireEvent {
  id: string
  pub: string           // 发布者公钥
  created_at: number
  kind: number          // 1001=dm, 1002=group, 1003=profile, 1004=push-hint
  tags: string[][]      // [['p', 接收者], ['g', groupId], ['v','1']]
  content: string       // 密文（或资料签名包）
  sig: string
}

export const EVENT_KIND = {
  DM: 1001,
  GROUP: 1002,
  PROFILE: 1003,
  PUSH_HINT: 1004,
  BACKUP: 1005
} as const

export const PROTOCOL_VERSION = '1'

// 中继配置
export interface RelayConfig {
  url: string           // ws:// 或 wss://
  enabled: boolean
}
