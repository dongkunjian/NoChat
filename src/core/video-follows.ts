// 视频号关注列表（P3 最小版）：本地 kv，保存关注的作者 pubkey。
// 不做签名广播（跨设备/好友互粉留到后续），当前只影响本机 feed 筛选。
import { getKV, setKV } from './db'

const KEY = 'video-follows'

export async function listFollows(): Promise<string[]> {
  const raw = await getKV<unknown>(KEY)
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
}
export async function isFollowing(pub: string): Promise<boolean> {
  return (await listFollows()).includes(pub)
}
export async function toggleFollow(pub: string): Promise<boolean> {
  if (!pub) return false
  const list = await listFollows()
  const on = !list.includes(pub)
  await setKV(KEY, on ? [...list, pub] : list.filter(x => x !== pub))
  return on
}
