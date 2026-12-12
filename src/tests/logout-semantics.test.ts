import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import * as db from '../core/db'
import { randomSeed, bytesToPhrase } from '../core/mnemonic'
import { deriveIdentity } from '../core/crypto'
import { useAppStore } from '../stores/app'

// 退出语义回归测试（老板 2026-12-12 定案：锁屏机制整体废除）：
//   退出登录 = 停同步、清内存明文、回到身份入口流程；身份、通讯录、聊天记录一条不许删；
//   唯一会删数据的动作是 clearData()，只由 /settings/clear-data 触发。
// 这条测试就是防"顺手把 clearAll 写回 logout"的回归。
describe('退出语义 · 退出回到身份入口，数据一条不删', () => {
  const ss = new Map<string, string>()

  beforeEach(async () => {
    setActivePinia(createPinia())
    ss.clear()
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => (ss.has(k) ? ss.get(k)! : null),
      setItem: (k: string, v: string) => { ss.set(k, v) },
      removeItem: (k: string) => { ss.delete(k) },
      clear: () => ss.clear()
    })
    await db.clearAll()
  })
  afterEach(() => { vi.unstubAllGlobals() })

  /** 造一份"有身份 + 有好友 + 有聊天记录"的本机数据。 */
  async function seed() {
    const seedBytes = randomSeed()
    const keys = await deriveIdentity(seedBytes)
    await db.saveIdentity({ ...keys, recoveryConfirmed: true, createdAt: Date.now() })
    await db.putContact({
      pubkey: 'friend-pub', xpub: 'friend-x', displayName: '老王', realName: '', avatar: '', bio: '', sig: '', updatedAt: 1
    } as any)
    await db.putMessage({
      id: 'm1', convId: 'friend-pub', kind: 'dm', from: 'friend-pub', to: keys.edPubHex,
      type: 'text', plaintext: '这条消息不许被退出删掉', ts: Date.now(), status: 'sent'
    } as any)
    return { keys, phrase: bytesToPhrase(seedBytes) }
  }

  it('logout() 之后：身份、通讯录、聊天记录全部还在本机', async () => {
    const { keys } = await seed()
    const store = useAppStore()
    store.myPub = keys.edPubHex
    store.messages = [{ id: 'm1', plaintext: '这条消息不许被退出删掉' } as any]

    store.logout('self')

    // 数据一条没少
    expect((await db.getIdentity())?.edPubHex).toBe(keys.edPubHex)
    expect(await db.listContacts()).toHaveLength(1)
    expect(await db.listMessages('friend-pub')).toHaveLength(1)
    expect((await db.listMessages('friend-pub'))[0].plaintext).toBe('这条消息不许被退出删掉')
    // 身份还在，所以还是"已登录"的状态
    expect(store.myPub).toBe(keys.edPubHex)
  })

  it('logout() 清内存明文、标记退出原因，但不落任何锁标记', async () => {
    const { keys } = await seed()
    const store = useAppStore()
    store.myPub = keys.edPubHex
    store.messages = [{ id: 'm1', plaintext: '这条消息不许被退出删掉' } as any]

    store.logout('self')

    expect(store.logoutReason).toBe('self')
    expect(store.cleared).toBe(false)
    expect(store.messages).toEqual([])
    expect(JSON.stringify(store.messages)).not.toContain('不许被退出删掉')
    // 锁屏已废除：不再写 nochat_locked 会话标记
    expect(ss.has('nochat_locked')).toBe(false)
  })

  it('logout() 清空通讯录与请求的内存列表（回到入口页不残留界面数据）', async () => {
    const { keys } = await seed()
    const store = useAppStore()
    store.myPub = keys.edPubHex
    await store.refresh()

    store.logout('self')

    expect(store.contactList).toEqual([])
    expect(store.requests).toEqual([])
    // 但库里的数据原封不动
    expect(await db.listContacts()).toHaveLength(1)
  })
})

describe('清数据 · 唯一会删记录的入口', () => {
  const ss = new Map<string, string>()

  beforeEach(async () => {
    setActivePinia(createPinia())
    ss.clear()
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => (ss.has(k) ? ss.get(k)! : null),
      setItem: (k: string, v: string) => { ss.set(k, v) },
      removeItem: (k: string) => { ss.delete(k) },
      clear: () => ss.clear()
    })
    await db.clearAll()
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('clearData() 才是真删：身份 / 通讯录 / 聊天记录全部清空', async () => {
    const seedBytes = randomSeed()
    const keys = await deriveIdentity(seedBytes)
    await db.saveIdentity({ ...keys, recoveryConfirmed: true, createdAt: Date.now() })
    await db.putContact({ pubkey: 'p', displayName: '老王', updatedAt: 1 } as any)
    await db.putMessage({ id: 'm1', convId: 'p', kind: 'dm', type: 'text', plaintext: '会没的', ts: 1, status: 'sent' } as any)

    const store = useAppStore()
    store.myPub = keys.edPubHex
    await store.clearData()

    expect(await db.getIdentity()).toBeUndefined()
    expect(await db.listContacts()).toHaveLength(0)
    expect(await db.listMessages('p')).toHaveLength(0)
    expect(store.myPub).toBe('')
    expect(store.cleared).toBe(true)
  })

  it('revealPhrase() 取回的 12 词能重新派生出同一个号', async () => {
    const seedBytes = randomSeed()
    const keys = await deriveIdentity(seedBytes)
    await db.saveIdentity({ ...keys, recoveryConfirmed: true, createdAt: Date.now() })
    const store = useAppStore()

    const phrase = await store.revealPhrase()
    expect(phrase.split(' ')).toHaveLength(12)
    // 抄下来的码必须真能把这个号找回来（清数据前先抄，抄的得是有效码）
    const again = await deriveIdentity(
      (await import('../core/mnemonic')).phraseToBytes(phrase)
    )
    expect(again.edPubHex).toBe(keys.edPubHex)
  })
})
