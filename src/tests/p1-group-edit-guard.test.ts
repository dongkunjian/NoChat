// @vitest-environment jsdom
// W5：群管理/公告/群名/群昵称编辑页的前端权限守卫与失败提示修正（纯 views，不碰 src/core）。
// ①无权访问（公告/群名：非群主且非管理员；群昵称：非本群成员，core setGroupNick 本身允许任意成员改自己）
//   不渲染可提交表单，显示无权限空态；②保存失败区分无权限（拦截态）与网络/其它失败（页面错误提示）；
// ③群主/管理员入口与 core getGroupRoles 真实角色一致；④GroupManageView 仍仅群主，加载中不闪空态。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { readFileSync } from 'node:fs'

const h = vi.hoisted(() => ({
  roles: null as any,
  nick: '' as string,
  getGroupRoles: vi.fn(),
  getGroupNick: vi.fn(),
  setGroupNick: vi.fn(),
  store: {
    groupList: [] as any[],
    myPub: 'me-pub',
    refresh: vi.fn(async () => {}),
    setGroupAnnouncement: vi.fn(),
    renameGroup: vi.fn(),
  },
}))

vi.mock('../i18n/composables/useI18n', () => ({ useI18n: () => ({ t: (k: string) => k, locale: { value: 'zh-CN' } }) }))
vi.mock('../stores/app', () => ({ useAppStore: () => h.store }))
vi.mock('../core/group', () => ({
  getGroupRoles: h.getGroupRoles,
  getGroupNick: h.getGroupNick,
  setGroupNick: h.setGroupNick,
}))

import GroupNoticeEditView from '../views/GroupNoticeEditView.vue'
import GroupNameEditView from '../views/GroupNameEditView.vue'
import GroupNicknameEditView from '../views/GroupNicknameEditView.vue'

const GID = 'g1'
const MEMBERS = [{ pubkey: 'me-pub' }, { pubkey: 'other-pub' }]
const ROLES_OWNER = { groupId: GID, owner: 'me-pub', admins: [], rev: 1, myRoleLabel: '群主', isOwner: true, isAdmin: false }
const ROLES_ADMIN = { groupId: GID, owner: 'other-pub', admins: ['me-pub'], rev: 2, myRoleLabel: '管理员', isOwner: false, isAdmin: true }
const ROLES_MEMBER = { groupId: GID, owner: 'other-pub', admins: [], rev: 3, myRoleLabel: '成员', isOwner: false, isAdmin: false }

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/group/:gid', component: { template: '<div />' } },
      { path: '/group/:gid/info', component: { template: '<div />' } },
      { path: '/group/:gid/notice', component: { template: '<div />' } },
      { path: '/group/:gid/notice/edit', component: { template: '<div />' } },
      { path: '/group/:gid/name', component: { template: '<div />' } },
      { path: '/group/:gid/manage', component: { template: '<div />' } },
      { path: '/group/:gid/nickname', component: { template: '<div />' } },
    ],
  })
}

async function mountAt(component: any, path: string, group: any = { id: GID, name: '测试群', announcement: '旧公告', members: MEMBERS }) {
  h.store.groupList = group ? [group] : []
  const router = makeRouter()
  await router.push(path)
  await router.isReady()
  const wrapper = mount(component, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  h.roles = ROLES_MEMBER
  h.getGroupRoles.mockReset().mockImplementation(async () => h.roles)
  h.getGroupNick.mockReset().mockImplementation(async () => h.nick)
  h.setGroupNick.mockReset().mockResolvedValue({ groupId: GID, nick: 'x', published: 0 })
  h.store.groupList = []
  h.store.refresh = vi.fn(async () => {})
  h.store.setGroupAnnouncement = vi.fn(async () => {})
  h.store.renameGroup = vi.fn(async () => {})
})

describe('GroupNoticeEditView 公告编辑权限守卫', () => {
  it('普通成员直接访问：不渲染表单与保存，显示无权限空态', async () => {
    const w = await mountAt(GroupNoticeEditView, `/group/${GID}/notice/edit`)
    expect(h.getGroupRoles).toHaveBeenCalledWith(GID, 'me-pub')
    expect(w.find('textarea').exists()).toBe(false)
    expect(w.find('.g-save').exists()).toBe(false)
    expect(w.find('.nc-empty-state').exists()).toBe(true)
    expect(w.text()).toContain('group.manage.ownerOnlyTitle')
  })

  it('群主/管理员可编辑：渲染表单与保存', async () => {
    for (const r of [ROLES_OWNER, ROLES_ADMIN]) {
      h.roles = r
      const w = await mountAt(GroupNoticeEditView, `/group/${GID}/notice/edit`)
      expect(w.find('textarea').exists()).toBe(true)
      expect(w.find('.g-save').exists()).toBe(true)
      expect(w.find('.nc-empty-state').exists()).toBe(false)
    }
  })

  it('保存时 core 抛无权限：切拦截态而不是网络提示', async () => {
    h.roles = ROLES_ADMIN
    const w = await mountAt(GroupNoticeEditView, `/group/${GID}/notice/edit`)
    h.store.setGroupAnnouncement = vi.fn(async () => { throw new Error('只有群主或管理员可以修改群信息') })
    await w.find('textarea').setValue('新公告')
    await w.find('.g-save').trigger('click')
    await flushPromises()
    expect(w.find('.nc-empty-state').exists()).toBe(true)
    expect(w.text()).not.toContain('group.noticeEdit.fail')
  })

  it('保存时网络失败：保留表单并显示网络失败提示，不切拦截态', async () => {
    h.roles = ROLES_OWNER
    const w = await mountAt(GroupNoticeEditView, `/group/${GID}/notice/edit`)
    h.store.setGroupAnnouncement = vi.fn(async () => { throw new Error('Failed to fetch') })
    await w.find('textarea').setValue('新公告')
    await w.find('.g-save').trigger('click')
    await flushPromises()
    expect(w.find('.nc-empty-state').exists()).toBe(false)
    expect(w.text()).toContain('group.noticeEdit.fail')
  })
})

describe('GroupNameEditView 群名称编辑权限守卫', () => {
  it('普通成员直接访问：不渲染输入与保存，显示无权限空态', async () => {
    const w = await mountAt(GroupNameEditView, `/group/${GID}/name`)
    expect(w.find('input.g-input').exists()).toBe(false)
    expect(w.find('button.g-btn').exists()).toBe(false)
    expect(w.find('.nc-empty-state').exists()).toBe(true)
  })

  it('群主/管理员可编辑', async () => {
    for (const r of [ROLES_OWNER, ROLES_ADMIN]) {
      h.roles = r
      const w = await mountAt(GroupNameEditView, `/group/${GID}/name`)
      expect(w.find('input.g-input').exists()).toBe(true)
      expect(w.find('.nc-empty-state').exists()).toBe(false)
    }
  })

  it('保存时 core 抛无权限：切拦截态；网络失败：显示 nameEdit.fail', async () => {
    h.roles = ROLES_OWNER
    const w = await mountAt(GroupNameEditView, `/group/${GID}/name`)
    h.store.renameGroup = vi.fn(async () => { throw new Error('Failed to fetch') })
    await w.find('input.g-input').setValue('新群名')
    await w.find('button.nc-btn').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('group.nameEdit.fail')
    expect(w.find('.nc-empty-state').exists()).toBe(false)

    h.store.renameGroup = vi.fn(async () => { throw new Error('只有群主或管理员可以修改群信息') })
    await w.find('button.nc-btn').trigger('click')
    await flushPromises()
    expect(w.find('.nc-empty-state').exists()).toBe(true)
  })
})

describe('GroupNicknameEditView 群昵称权限守卫（core：本群成员本人可改）', () => {
  it('非本群成员/群不存在：不渲染表单，显示无权限空态', async () => {
    h.roles = ROLES_MEMBER
    const w = await mountAt(GroupNicknameEditView, `/group/${GID}/nickname`, { id: GID, name: '测试群', members: [{ pubkey: 'other-pub' }] })
    expect(w.find('input.g-input').exists()).toBe(false)
    expect(w.find('.nc-empty-state').exists()).toBe(true)
  })

  it('普通成员（在成员名单内）可编辑自己的群昵称', async () => {
    h.roles = ROLES_MEMBER
    const w = await mountAt(GroupNicknameEditView, `/group/${GID}/nickname`)
    expect(w.find('input.g-input').exists()).toBe(true)
    expect(w.find('.nc-empty-state').exists()).toBe(false)
  })

  it('保存被 core 判无权限（你不在这个群里）：切拦截态；其它失败：nicknameEdit.fail', async () => {
    h.roles = ROLES_MEMBER
    const w = await mountAt(GroupNicknameEditView, `/group/${GID}/nickname`)
    h.setGroupNick = h.setGroupNick.mockRejectedValueOnce(new Error('连接中转站失败'))
    await w.find('input.g-input').setValue('新昵称')
    await w.find('button.nc-btn').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('group.nicknameEdit.fail')
    expect(w.find('.nc-empty-state').exists()).toBe(false)

    h.setGroupNick = h.setGroupNick.mockRejectedValueOnce(new Error('你不在这个群里'))
    await w.find('button.nc-btn').trigger('click')
    await flushPromises()
    expect(w.find('.nc-empty-state').exists()).toBe(true)
  })
})

describe('W5 源码契约（只动 4 views + 本测试）', () => {
  const files = {
    notice: readFileSync('src/views/GroupNoticeEditView.vue', 'utf-8'),
    name: readFileSync('src/views/GroupNameEditView.vue', 'utf-8'),
    nick: readFileSync('src/views/GroupNicknameEditView.vue', 'utf-8'),
    manage: readFileSync('src/views/GroupManageView.vue', 'utf-8'),
  }

  it('三编辑页均从 core/group 读 getGroupRoles 真实角色且不硬编码角色', () => {
    for (const k of ['notice', 'name', 'nick'] as const) {
      expect(files[k], `${k} 未读角色`).toContain("from '../core/group'")
      expect(files[k]).toContain('getGroupRoles(gid.value, store.myPub)')
      expect(files[k]).toContain('const canEdit = computed(')
      expect(files[k]).toContain('const denied = ref(false)')
      expect(files[k]).toContain('const rolesLoaded = ref(false)')
    }
  })

  it('公告/群名以 isOwner || isAdmin 判定，与 core updateGroupMeta 口径一致', () => {
    for (const k of ['notice', 'name'] as const) {
      expect(files[k]).toMatch(/roles\.value\.isOwner \|\| roles\.value\.isAdmin/)
    }
  })

  it('三编辑页保存失败区分无权限与网络/其它失败，不再 catch 一律写网络提示', () => {
    for (const k of ['notice', 'name', 'nick'] as const) {
      expect(files[k], `${k} 缺 isPermissionError`).toContain('function isPermissionError(')
      expect(files[k]).toMatch(/if \(isPermissionError\(e\)\) \{\s*\n\s*denied\.value = true/)
      expect(files[k]).toContain("icon=\"shield\"")
    }
    expect(files.notice).toContain("error.value = t('group.noticeEdit.fail')")
    expect(files.name).toContain("error.value = t('group.nameEdit.fail')")
    expect(files.nick).toContain("error.value = t('group.nicknameEdit.fail')")
  })

  it('保存/提交入口本身也做 canEdit 兜底（防止绕过 UI 触发提交）', () => {
    const guard = 'if (!canEdit.value) { denied.value = true; return }'
    expect(files.notice.split(guard).length - 1).toBeGreaterThanOrEqual(2) // save + commit 双兜底
    for (const k of ['name', 'nick'] as const) expect(files[k]).toContain(guard)
    for (const k of ['notice', 'name', 'nick'] as const) expect(files[k]).toContain('!denied.value &&')
  })

  it('GroupManageView 仅群主且加载完成后再显示无权限空态（不闪空态）', () => {
    expect(files.manage).toContain('const rolesLoaded = ref(false)')
    expect(files.manage).toContain('v-else-if="rolesLoaded"')
    expect(files.manage).toContain('const isOwner = computed(() => !!roles.value?.isOwner)')
  })
})
