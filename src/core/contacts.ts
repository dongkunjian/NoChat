// 通讯录服务：添加好友（存对方签名名片）、本地备注、删除。
import { putContact, getContact, listContacts, delContact, getIdentity } from './db'
import type { Profile, Contact } from './types'

export async function addContact(profile: Profile, remark = ''): Promise<Contact> {
  const c: Contact = { pubkey: profile.pubkey, remark, profile, addedAt: Date.now() }
  await putContact(c)
  return c
}

export async function setRemark(pubkey: string, remark: string) {
  const c = await getContact(pubkey)
  if (c) { c.remark = remark; await putContact(c) }
}

export async function removeContact(pubkey: string) { await delContact(pubkey) }
export { listContacts, getContact }

export async function displayNameOf(pubkey: string): Promise<string> {
  const c = await getContact(pubkey)
  if (!c) return pubkey.slice(0, 8)
  const me = await getIdentity()
  if (me && pubkey === me.edPubHex) return '我'
  if (c.remark) return c.remark
  return c.profile?.displayName || pubkey.slice(0, 8)
}
