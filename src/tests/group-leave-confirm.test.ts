import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(p, 'utf8')

describe('退群二次确认（NC-412 / 全局审查）', () => {
  it('群资料的「退出群聊」不再直接跳走，先开二次确认层', () => {
    const v = read('src/views/GroupInfoView.vue')
    expect(v).toMatch(/@click="openLeave"/)
    expect(v).toMatch(/v-if="leaveOpen"/)
    expect(v).toMatch(/confirmLeave/)
    expect(v).toMatch(/group\.leave\.title/)
    expect(v).toMatch(/group\.leave\.desc1/)
    expect(v).toMatch(/group\.leave\.cancel/)
    expect(v).toMatch(/group\.leave\.confirm/)
  })

  it('确认后才调用 store.leaveGroup 并回到消息页', () => {
    const v = read('src/views/GroupInfoView.vue')
    expect(v).toMatch(/await store\.leaveGroup\(gid\.value\)/)
    expect(v).toMatch(/router\.push\('\/messages'\)/)
    // 不允许再出现「菜单直接 go('leave')」
    expect(v).not.toMatch(/menuOpen = false; go\('leave'\)/)
  })
})
