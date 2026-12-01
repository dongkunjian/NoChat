// NC号：像手机号一样，别人输入号码就能请求加你；通不通过你说了算。
// 组成：你选的名字(2-16位) + 身份派生的4位校验后缀，形如 小王7K3M / XIAOWANG7K3M。
// 后缀从身份算出来、无法伪造；号码声明必须由该身份签名，别人抢不走也冒充不了。
// 没有中心目录——声明发布在中继上，谁都能按号查到，但只有号的主人签得出来。
import { getIdentity } from './db'
import { toHex } from './crypto'
import { buildSignedEvent, verifyEvent, profileCanonical } from './events'
import { EVENT_KIND } from './types'
import type { WireEvent, Profile } from './types'
import { relay } from './relay'
import { makeMyCard } from './friend'
import { verify } from './crypto'
import { getProfile } from './db'

// 从身份公钥取 4 个 base32 字符作后缀（1600 万组合；配合名字足够唯一，且随身份固定）。
const A32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ234567'
function suffixOf(pubHex: string): string {
  const bytes = Array.from(pubHex.match(/.{2}/g) || []).slice(0, 4).map(h => parseInt(h, 16))
  let bits = 0, val = 0, out = ''
  for (const b of bytes) {
    val = (val << 8) | b; bits += 8
    // 字母表是 30 个字符（去掉易混的 I/O/0/1），不是 2 的幂，
    // 必须用取模不能用 & 31——否则索引 30/31 越界会拼出 undefined 的小写字母。
    while (bits >= 5) { out += A32[(val >>> (bits - 5)) % A32.length]; bits -= 5 }
  }
  return out.slice(0, 4)
}

export function makeNCNumber(name: string, myPub: string): string {
  const clean = name.trim().replace(/[-\s]/g, '').slice(0, 16).toUpperCase()
  return `${clean}${suffixOf(myPub)}`
}

// 发布号码声明：把「我的号 -> 我的身份公钥」签了名发到中继。
export async function publishNCNumber(name: string): Promise<string> {
  const id = await getIdentity()
  if (!id) throw new Error('还没有身份')
  const number = makeNCNumber(name, id.edPubHex)
  const prof = await getProfile(id.edPubHex)
  const card = await makeMyCard(prof?.displayName || '') // 签名名片：含身份+加密公钥
  const content = JSON.stringify({ number, card, ts: Date.now() })
  // 国内慢网络给 8 秒等待；仍连不上则明确提示，让用户知道该换转话站或联网
  if (!(await relay.waitForConnection(8000))) throw new Error('转话站还没连上，请检查网络或在「我」页添加国内可用的转话站')
  const ev = await buildSignedEvent(id.edSeedHex, id.edPubHex, EVENT_KIND.NC_CLAIM,
    [['p', id.edPubHex], ['n', number], ['v', '1']], content)
  if (!relay.publish(ev)) throw new Error('转话站暂时发不出去，请稍后再试或换一个转话站')
  return number
}

export interface NCResolution { number: string; pub: string; card: Profile }

// 输入号码找人：按号查声明，严格校验——声明里的号必须和签名者身份算出的后缀一致，否则是伪造。
export function resolveNCNumber(input: string, timeoutMs = 8000): Promise<NCResolution | null> {
  const number = input.trim().toUpperCase().replace(/[-\s]/g, '')
  if (!/^[A-Z0-9]{2,20}$/.test(number)) return Promise.resolve(null)
  return new Promise(resolve => {
    let done = false
    let close: (() => void) | null = null
    const finish = (r: NCResolution | null) => {
      if (done) return
      done = true
      if (close) close()
      resolve(r)
    }
    close = relay.queryOnce(
      [{ kinds: [EVENT_KIND.NC_CLAIM], '#n': [number] }],
      'nc-lookup-' + number,
      (ev: WireEvent) => {
        if (ev.kind !== EVENT_KIND.NC_CLAIM) return
        void (async () => {
        const okEv = await verifyEvent(ev)
        if (!okEv || done) return
        try {
          const body = JSON.parse(ev.content)
          if (body.number !== number || !body.card) return
          // 末 4 位是身份后缀；用签名者的真实身份重算，对不上就是伪造
          if (number.length < 6) return
          const namePart = number.slice(0, -4)
          if (makeNCNumber(namePart, ev.pub) !== number) return
          if (body.card.pubkey !== ev.pub) return
          // 名片本身也要验签（中继上的内容不可信）
          const ok = await verify(body.card.pubkey, body.card.sig, profileCanonical(body.card))
          if (!ok || done) return
          finish({ number, pub: ev.pub, card: body.card })
        } catch { /* ignore */ }
        })()
      },
      timeoutMs
    )
    setTimeout(() => finish(null), timeoutMs + 500) // 兜底关掉，即使一直没事件
  })
}
