import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(p, 'utf8')

describe('画布整改批 1 接线守卫（2026-12-15）', () => {
  it('InstallView：安装引导三态 + 接入方式选择（NC-329/413/415/417）+ 平板消费端', () => {
    const v = read('src/views/InstallView.vue')
    for (const s of ['一种更安静的聊天方式', '想聊就聊', '去中心化 永不封号', '我们受够了！NoChat！', '我们的聊天自己做主！', '密文传输，不设服务器', '好友聊天，不受监管', '惟一账号，永不被封', '畅快聊天，自由一点', '安装 NoChat 到这台电脑', '暂时不安装？直接接入已有身份 →', '用手机相机扫一扫，安装到手机', '扫一扫打开分布式中继页，安装到手机', '如果浏览器没有弹出安装按钮', '改用 Chrome / Edge 安装', '已安装到这台电脑，请从桌面或开始菜单打开 NoChat', '已在独立窗口打开？直接接入已有身份', '用手机上的 NoChat 接入，或输入 12 词身份码', '登录码接入', '显示登录码', '输入身份码接入', '通讯录/群/动态同步，聊天记录不同步', '接入后：通讯录 / 群 / 动态会同步；聊天记录不同步（留在原设备）。', '手机上还没有 NoChat？用手机浏览器打开同一网址安装。', '← 返回安装引导']) {
      expect(v, s).toContain(s)
    }
    expect(v).toMatch(/isTabletUA/)
    expect(v).toMatch(/desktopGuideMode.*!tabletMode/)
  })

  it('AddDeviceView：登录码等待扫描 / 已过期 / 三步 / 重新生成（旧码作废）', () => {
    const v = read('src/views/AddDeviceView.vue')
    for (const s of ['请用手机上的 NoChat 扫一扫扫描下方登录码', '登录码 3 分钟内有效 · 仅限单次使用', '手机上确认，才会接入', '手机打开 NoChat 扫一扫，扫描登录码', '手机确认请求并显示 12 词身份码', '电脑上核对两端 12 词一致，点「接入」；不一致就取消', '扫到登录码 ≠ 授权，手机上确认才生效', '输入身份码', '重新生成登录码（旧码作废）', '← 换一种接入方式', '登录码已过期', '出于安全，过期码不可再用，请重新生成。', '重新生成登录码']) {
      expect(v, s).toContain(s)
    }
    expect(v).toMatch(/route\.query\.role === 'new'/)
  })

  it('方向铁律：PC / 平板不进扫码角色；错误态兜底直达 /identity/input', () => {
    const v = read('src/views/AddDeviceView.vue')
    expect(v).toMatch(/deviceType\(\) !== 'phone'/)
    expect(v).toMatch(/router\.replace\('\/devices'\)/)
    expect(v).toMatch(/function goInput\(\) \{ router\.push\('\/identity\/input'\) \}/)
    // 关键兜底按钮用 goInput，不再把错误态送去 /recovery
    expect(v).toMatch(/@click="goInput">\{\{ t\('identity\.import\.manual'\) \}\}/)
    expect(v).not.toMatch(/@click="goRecovery"/)
  })
})
