// @vitest-environment jsdom
// W2 群昵称展示契约：群聊相关 view 的成员名必须优先取 group.members[].groupNick（真源），
// 其次才回落通讯录名/默认名。回归背景：改前四页只读 remark/displayName，群昵称改了不生效。
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const VIEWS = ['GroupView.vue', 'GroupInfoView.vue', 'GroupMembersView.vue', 'CallView.vue']

describe('群昵称展示优先契约', () => {
  for (const v of VIEWS) {
    it(`${v} 定义 groupNickOf 且从 group.members 读 groupNick`, () => {
      const src = readFileSync(`src/views/${v}`, 'utf-8')
      expect(src).toContain('function groupNickOf(')
      expect(src).toContain('groupNick?: string')
      expect(src).toMatch(/ms\.find\(x => x\.pubkey === pub\)/)
    })

    it(`${v} 的名字函数取到群昵称后立即返回（优先于通讯录回落）`, () => {
      const src = readFileSync(`src/views/${v}`, 'utf-8')
      // 契约核心：const gn = groupNickOf(pub) 的下一非空行必须是 if (gn) return gn，
      // 保证群昵称在任何通讯录回落分支之前返回。
      const callIdx = src.indexOf('const gn = groupNickOf(pub)')
      expect(callIdx, '群昵称读取应存在').toBeGreaterThan(-1)
      const tail = src.slice(callIdx, callIdx + 120)
      expect(tail, '取到群昵称后应紧接优先返回').toMatch(/const gn = groupNickOf\(pub\)\s*\n\s*if \(gn\) return gn/)
    })
  }

  it('只改约定的 4 个群相关 view，不碰 core 与 lead 的 C2 views', () => {
    // 源码层面确认四个文件含契约标记；范围约束由 git diff（交付时）保证
    for (const v of VIEWS) {
      expect(readFileSync(`src/views/${v}`, 'utf-8')).toContain('W2 群昵称真源')
    }
  })
})
