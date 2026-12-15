import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(p, 'utf8')

describe('页面审查 P1 第一批（Codex lead）', () => {
  it('隐私预览开关真实覆盖消息列表自聊摘要与聊天搜索结果', () => {
    const prefs = read('src/core/privacy-prefs.ts')
    expect(prefs).toContain('PRIVACY_PREFS_EVENT')
    expect(prefs).toContain('dispatchEvent(new Event(PRIVACY_PREFS_EVENT))')
    const msg = read('src/views/MessagesView.vue')
    expect(msg).toContain('PRIVACY_PREFS_EVENT')
    expect(msg).toContain('refreshPreview')
    expect(msg).toMatch(/if \(!q\.value \|\| !previewEnabled\.value\) return \[\]/)
    expect(msg).toMatch(/if \(!previewEnabled\.value\) \{/)
    const search = read('src/views/SearchView.vue')
    expect(search).toContain('PRIVACY_PREFS_EVENT')
    expect(search).toContain('refreshPreview')
    expect(search).toMatch(/if \(!hasQuery\.value \|\| !previewEnabled\.value\) return \[\]/)
  })

  it('ChatDetail 免打扰/置顶不再写不生效的 localStorage，置灰标暂未开放', () => {
    const v = read('src/views/ChatDetailView.vue')
    expect(v).not.toContain('nochat-chat-prefs')
    expect(v).not.toContain('localStorage.setItem')
    expect(v).toContain('暂未开放')
    expect(v).toContain(':disabled="true"')
  })

  it('GroupNotice 群角色改读 core getGroupRoles，不读 localStorage 假群主表', () => {
    const v = read('src/views/GroupNoticeView.vue')
    expect(v).not.toContain('nochat-group-roles')
    expect(v).toContain("import { getGroupRoles } from '../core/group'")
    expect(v).toContain('await getGroupRoles(gid.value, store.myPub)')
  })
})
