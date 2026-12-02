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
  name?: string         // 群名（本地可改；老数据无此字段，UI 显示「群聊」）
  announcement?: string // 群公告（本地可改）
  key: string           // base64 群对称密钥（仅本地）
  keyVersion: number    // 群钥匙版本号，递增防重放
  members: Member[]
  createdAt: number
}

export type MessageStatus = 'sending' | 'sent' | 'failed' | 'retrying'
export type MessageType = 'text' | 'voice' | 'image' | 'emoji' | 'file'

// 媒体载荷（图片/语音在发送前加密，明文仅本地留存用于展示）
export interface MediaPayload {
  mime: string
  dataUrl: string     // 本地明文 dataURL（仅本机存储展示）
  durationMs?: number // 语音时长
  fileName?: string   // 文件名（文件传输助手）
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
  seq?: number        // 会话内递增序号，防重放/乱序（老消息无此字段，兼容）
  clientId?: string   // 发送端生成的唯一 id，跨设备去重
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
  BACKUP: 1005,
  FRIEND_REQUEST: 1006,  // 扫码=拨号：请求加好友，content 加密给对方
  FRIEND_ACCEPT: 1007,   // 通过=接听：同意后互进通讯录，content 加密给请求方
  DEVICE_ANNOUNCE: 1008, // 设备上线广播：让主设备(手机)看到配过对的设备
  DEVICE_REVOKE: 1009,   // 主设备撤销某设备：目标设备收到后自锁，需重新配对
  DEVICE_GRANT: 1010,    // 主设备扫码登录码后重新授权：目标设备解锁
  DEVICE_ROTATE: 1011,   // 控制权转移给手机：副设备删掉本地控制私钥
  NC_CLAIM: 1012,        // NC号声明：签名公布「这个号 -> 我的名片」，供别人按号加我
  SELF_NOTE: 1013,       // 文件传输助手：发给我自己的加密消息/文件/图片，跨设备同步
  DIRECT_SIGNAL: 1014,    // 同一 WiFi 直连：交换 WebRTC 连接信息（加密给自己的设备），文件走点对点不经中继
  VERSION_BEACON: 1015,   // 版本信标：签名广播「我在用 vX」，让离线种子/老版本从用户网里发现有新版可自助升级
  IDENTITY_HANDOFF: 1016  // 身份交接：老设备用新设备临时公钥加密12词恢复码，按 session 标签发布；新设备凭临时私钥解密恢复
} as const

// 一台已配对的设备（手机用来管理）
export interface DeviceInfo {
  id: string            // 设备唯一标识（配对时生成，写进双方）
  type: 'phone' | 'tablet' | 'desktop'
  name: string          // 友好名称，如「我的手机」
  ts: number            // 最近一次上线时间
}

// 收到的好友请求（收件箱，临时状态，不进恢复码）
export interface FriendRequest {
  pub: string        // 请求方身份公钥
  card: Profile      // 请求方签名名片（已验签）
  greeting: string   // 请求方留的一句话，如「我是小王」
  ts: number
}

export const PROTOCOL_VERSION = '1'

// 中继配置
export interface RelayConfig {
  url: string           // ws:// 或 wss://
  enabled: boolean
}
