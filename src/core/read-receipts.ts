// MSG-25 已读回执的本机状态表（只存 kv，不上行、不进通讯录）。
// 每个会话按“读者 pub”记录读到哪条消息；只保留更新的 msgTs，乱序/重复回执幂等。
import { getKV, setKV } from './db'

export const READ_TABLE_PREFIX = 'msg-read:'

export interface ReadEntry {
  /** 读者读到的最后一条消息 id */
  upTo: string
  /** 该消息的 ts（用于单调比较，避免乱序回执倒退） */
  msgTs: number
  /** 回执事件时间（仅审计/调试） */
  ts: number
}

export type ReadTable = Record<string, ReadEntry>

export async function loadReadTable(convId: string): Promise<ReadTable> {
  if (!convId) return {}
  const raw = await getKV<unknown>(`${READ_TABLE_PREFIX}${convId}`)
  if (!raw || typeof raw !== 'object') return {}
  const out: ReadTable = {}
  for (const [pub, v] of Object.entries(raw as Record<string, unknown>)) {
    const e = v as Partial<ReadEntry> | null
    if (!e || typeof e.upTo !== 'string') continue
    out[pub] = { upTo: e.upTo, msgTs: Number(e.msgTs) || 0, ts: Number(e.ts) || 0 }
  }
  return out
}

export async function saveReadTable(convId: string, table: ReadTable): Promise<void> {
  if (!convId) return
  await setKV(`${READ_TABLE_PREFIX}${convId}`, table)
}

/** 应用一条回执；只有 msgTs 更大（或目标变化）才写入，返回是否发生变化。 */
export async function applyReadReceipt(
  convId: string,
  readerPub: string,
  upTo: string,
  msgTs: number,
  ts: number,
): Promise<boolean> {
  if (!convId || !readerPub || !upTo) return false
  const table = await loadReadTable(convId)
  const prev = table[readerPub]
  if (prev && (prev.msgTs > msgTs || (prev.msgTs === msgTs && prev.upTo === upTo))) return false
  table[readerPub] = { upTo, msgTs, ts }
  await saveReadTable(convId, table)
  return true
}

/** 群聊已读人数：只数 msgTs 达到目标消息的读者（排除自己）。 */
export function countReadersAt(table: ReadTable, myPub: string, targetTs: number): number {
  let n = 0
  for (const [pub, e] of Object.entries(table)) {
    if (pub === myPub) continue
    if (e.msgTs >= targetTs) n++
  }
  return n
}
