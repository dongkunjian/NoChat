import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(p, 'utf8')

describe('页面审查 P0 第一批修复守卫（2026-12-15）', () => {
  it('P0-1 游客公开视频：App.vue 无身份守卫白名单包含 /v', () => {
    const app = read('src/App.vue')
    expect(app).toMatch(/\['\/identity', '\/add-device', '\/recovery', '\/install', '\/v'\]/)
  })

  it('P0-2 新建身份后启动监听与设备上线广播', () => {
    const v = read('src/views/IdentityCreateView.vue')
    expect(v).toMatch(/store\.startListening\(\)/)
    expect(v).toMatch(/store\.announceDevice\(\)/)
  })

  it('P0-3 动态详情：远端 core 动态按 id 查找，去掉 DEMO 假数据兜底，缺省显示「动态不存在」', () => {
    const v = read('src/views/CircleDetailView.vue')
    expect(v).toMatch(/loadCirclePosts/)
    expect(v).toMatch(/`core-\$\{p\.q\}` === postId\.value/)
    expect(v).not.toMatch(/DEMO/)
    expect(v).not.toMatch(/demo-lizhou/)
    expect(v).toMatch(/动态不存在/)
    expect(v).toMatch(/addCircleComment/)
    expect(v).toMatch(/setCircleLike/)
  })

  it('说法与行为一致：聊天空态不写消息同步（自聊除外）；退群/邀请文案按真实行为', () => {
    const zh = read('src/i18n/locales/zh-CN.ts')
    expect(zh).not.toMatch(/'chat\.empty\.desc': "[^"]*同步到你自己的其他设备/)
    expect(zh).toContain("'group.leave.desc2': '本机的群聊记录会一并清除。'")
    expect(zh).toContain("'group.chat.leaveConfirm': '退出这个群？退出后不再收到该群消息，本机的群聊记录会一并清除。'")
    expect(zh).not.toMatch(/'group\.invite\.hint': '需群主或管理员确认后才入群/)
    expect(zh).toMatch(/'group\.invite\.hint': '邀请后对方会直接加入群聊/)
  })
})
