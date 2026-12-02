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
  convId: string        // 会话 id：单聊=对方 pubkey；群聊=group id；文件传输助手='self'
  kind: 'dm' | 'group'
  from: string          // 发送者 pubkey
  to?: string           // 单聊接收者
  groupId?: string
  type: MessageType     // 文字/语音/图片/表情
  plaintext: string     // 文本或表情；图片的 dataURL 见 media
  media?: MediaPayload  // 图片/语音载荷
  ciphertext: string    // 原始密文（审计/重解用）
  ts: number            // 唯一排序依据（ev.created_at * 1000，秒级）
  status: MessageStatus
  seq?: number        // 发送端本地单调计数，只用于同一发送端内检测重放/丢失（不跨设备比较）
  clientId?: string   // 发送端生成的全局唯一 id，跨设备去重（L2 去重主键）
  syncedFrom?: string // 来自另一台设备的同步副本（记录发送端 deviceId，仅调试/角标用）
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
  DEVICE_ANNOUNCE: 1008, // 设备上线广播：让同号的其他设备发现彼此
  DEVICE_REVOKE: 1009,   // 移出某设备：身份私钥签名 + rev 防重放；目标设备软下线（不再同步，不全屏锁死）
  /** @deprecated 主副设备模型的遗留：三端平等后不再有「重新授权上线」，回来就走「添加设备」。仅保留常量值避免旧数据误判。 */
  DEVICE_GRANT: 1010,
  /** @deprecated 主副设备模型的遗留：不再有「控制权转移」。仅保留常量值。 */
  DEVICE_ROTATE: 1011,
  NC_CLAIM: 1012,        // NC号声明：签名公布「这个号 -> 我的名片」，供别人按号加我
  SELF_NOTE: 1013,       // 文件传输助手（旧版）：发给我自己的加密消息/文件/图片。兼容接收，新发送走 SELF_SYNC
  DIRECT_SIGNAL: 1014,    // 同一 WiFi 直连：交换 WebRTC 连接信息（加密给自己的设备），文件走点对点不经中继
  VERSION_BEACON: 1015,   // 版本信标：签名广播「我在用 vX」，让离线种子/老版本从用户网里发现有新版可自助升级
  IDENTITY_HANDOFF: 1016, // 身份交接：老设备用新设备临时公钥加密12词恢复码，按 session 标签发布；新设备凭临时私钥解密恢复
  SELF_SYNC: 1017         // 多端同步：发出去的消息副本 + 通讯录/群/设置/设备清单的增量同步包（用我自己的 xPub 加密，只有同号设备能解）
} as const

// 一台同号设备（三端平等，没有主副之分）
export interface DeviceInfo {
  id: string            // 设备唯一标识（本机首次启动生成，写进各端清单）
  type: 'phone' | 'tablet' | 'desktop'
  name: string          // 友好名称，如「我的手机」
  ts: number            // 最近一次上线时间
  addedBy?: string      // 谁把它加进清单的（deviceId）
  status?: 'active' | 'removed'  // 移出=软下线：不再同步，但本地旧数据仍在（无中心做不到远程销毁）
  rev?: number          // 最后一次变更的时间戳（冲突解决：rev 大者赢）
}

// ---------- 多端同步包（SELF_SYNC / kind 1017） ----------

/** 同步对象类别：联系人 / 群 / 设置项 / 设备清单 */
export type SyncOp =
  | { op: 'contact'; act: 'put'; entry: Contact; rev: number; device: string }
  | { op: 'contact'; act: 'del'; pubkey: string; rev: number; device: string }
  | { op: 'group'; act: 'put'; entry: Group; rev: number; device: string }
  | { op: 'group'; act: 'del'; id: string; rev: number; device: string }
  | { op: 'setting'; key: SyncSettingKey; value: any; rev: number; device: string }
  | { op: 'device'; entry: DeviceInfo; rev: number; device: string }

/** 会跨端同步的设置项（外观是 localStorage，由 theme.ts 单独走 setting 通道） */
export type SyncSettingKey = 'theme' | 'msgBackupEnabled' | 'relays'

/** 全量快照：新设备首次接入 / 离线太久补拉 */
export interface SyncSnapshot {
  op: 'snapshot'
  contacts: Contact[]
  groups: Group[]
  settings: Partial<Record<SyncSettingKey, any>>
  devices: DeviceInfo[]
  rev: number
  device: string
}

/** 消息副本：把「我发出去的那条」再给自己留一份，让同号的其他端也能看到 */
export interface SelfSyncMsg {
  op: 'msg'
  sid: string                       // = 消息 body.clientId
  conv: string                      // 对方pub / groupId / 'self'
  kind: 'dm' | 'group' | 'note'
  from: string                      // = myPub
  body: { v: string; type: MessageType | 'group-key'; text?: string; media?: MediaPayload; clientId: string; seq?: number }
  orig?: { kind: number; tags: string[][]; content: string }  // 原始对外事件（审计/重签）
  ts: number
}

/** 文件传输助手副本：op:'note'，body 与 op:'msg' 一致（统一处理路径） */
export interface SelfSyncNote {
  op: 'note'
  sid: string
  conv: string
  kind: 'note'
  from: string
  body: { v: string; type: MessageType | 'group-key'; text?: string; media?: MediaPayload; clientId: string; seq?: number }
  orig?: { kind: number; tags: string[][]; content: string }
  ts: number
}

/** 所有 SELF_SYNC(1017) 事件的可能载荷 */
export type SelfSyncPacket = SelfSyncMsg | SelfSyncNote | SyncOp | SyncSnapshot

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
