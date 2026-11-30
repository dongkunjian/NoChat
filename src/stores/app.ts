// Pinia store：UI 与核心层的桥梁。所有页面通过它读写数据，不直接碰 core。
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Message, Contact, Group, Profile } from '../core/types'
import * as db from '../core/db'
import * as identity from '../core/identity'
import * as chat from '../core/chat'
import * as contacts from '../core/contacts'
import { relay } from '../core/relay'
import { parseCard, makeMyCard } from '../core/friend'
import { saveAndPublishProfile } from '../core/identity'

export const useAppStore = defineStore('app', () => {
  const ready = ref(false)
  const myPub = ref('')
  const recoveryConfirmed = ref(false)
  const messages = ref<Message[]>([])
  const contactList = ref<Contact[]>([])
  const groupList = ref<Group[]>([])
  const activeConv = ref('')
  const unread = ref<Record<string, number>>({})

  async function init() {
    const id = await db.getIdentity()
    if (id) {
      myPub.value = id.edPubHex
      recoveryConfirmed.value = id.recoveryConfirmed
    }
    await refresh()
    if (id) configureRelay()
    ready.value = true
  }

  function configureRelay() {
    db.listRelays().then(rs => relay.configure(myPub.value, rs, contactList.value.map(c => c.pubkey)))
  }

  async function refresh() {
    contactList.value = await db.listContacts()
    groupList.value = await db.listGroups()
  }

  async function loadMessages(convId: string) {
    activeConv.value = convId
    messages.value = await chat.listMessages(convId)
    unread.value[convId] = 0
  }

  // 中继事件统一入口，由 App.vue 注册一次
  function startListening() {
    relay.onEvent(async ev => {
      const msg = await chat.receiveEvent(ev)
      if (msg) {
        if (msg.convId === activeConv.value) messages.value.push(msg)
        else unread.value[msg.convId] = (unread.value[msg.convId] || 0) + 1
        await notifyNewMessage()
      }
    })
    relay.connect()
  }

  async function send(convId: string, body: { type: 'text'|'voice'|'image'|'emoji'; text?: string; media?: any }) {
    // 中继刚启动可能还没连上，短暂等待，避免首条消息丢失
    for (let i = 0; i < 10 && !relay.hasConnection(); i++) await new Promise(r => setTimeout(r, 200))
    const g = groupList.value.find(x => x.id === convId)
    const msg = g ? await chat.sendGroup(convId, body) : await chat.sendDM(convId, body)
    if (convId === activeConv.value) messages.value.push(msg)
    return msg
  }

  async function addFriend(cardJson: string, remark = '') {
    const p = await parseCard(cardJson)
    await contacts.addContact(p, remark)
    await refresh()
    configureRelay()
    return p
  }

  async function myCard(displayName: string) { return makeMyCard(displayName) }

  async function updateProfile(p: { displayName: string; realName: string; avatar: string; bio: string }) {
    return saveAndPublishProfile(p)
  }

  async function createGroup() { const id = await chat.createGroup(); await refresh(); return id }
  async function invite(groupId: string, pubkey: string) { await chat.inviteToGroup(groupId, pubkey); await refresh() }
  async function kick(groupId: string, pubkey: string) { const ok = await chat.kickFromGroup(groupId, pubkey); await refresh(); return ok }
  async function setRemark(pubkey: string, remark: string) { await contacts.setRemark(pubkey, remark); await refresh() }

  async function notifyNewMessage() {
    // Web Push 只送提醒不带内容——第一版用 Notification API（页面在前台才有效）
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('NoChat', { body: '你有新消息' })
      }
    } catch { /* ignore */ }
  }

  return {
    ready, myPub, recoveryConfirmed, messages, contactList, groupList, activeConv, unread,
    init, refresh, loadMessages, startListening, send, addFriend, myCard,
    updateProfile, createGroup, invite, kick, setRemark,
    configureRelay
  }
})
