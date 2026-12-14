import { describe, expect, it } from 'vitest'
import { decideEntry } from '../core/install-flow'

describe('三端入口状态机', () => {
  it('手机浏览器无身份 → 安装页，不是创建身份', () => {
    const d = decideEntry({ hasIdentity: false, standalone: false, mobile: true, tablet: false })
    expect(d.surface).toBe('install')
    expect(d.showInstallSteps).toBe(true)
    expect(d.showInstalledHint).toBe(true)
  })
  it('手机已装 PWA 无身份 → 创建/恢复身份（存储被清）', () => {
    expect(decideEntry({ hasIdentity: false, standalone: true, mobile: true, tablet: false }).surface).toBe('identity')
  })
  it('PC 首次无身份 → 登录设备页', () => {
    expect(decideEntry({ hasIdentity: false, standalone: false, mobile: false, tablet: false }).surface).toBe('add-device')
  })
  it('平板首次无身份 → 登录设备页（不创建身份）', () => {
    expect(decideEntry({ hasIdentity: false, standalone: false, mobile: false, tablet: true }).surface).toBe('add-device')
  })
  it('平板已装 PWA 无身份 → 登录设备页', () => {
    expect(decideEntry({ hasIdentity: false, standalone: true, mobile: false, tablet: true }).surface).toBe('add-device')
  })
  it('已登录三端 → 消息页', () => {
    for (const mobile of [true, false]) for (const tablet of [false, true]) {
      expect(decideEntry({ hasIdentity: true, standalone: false, mobile, tablet }).surface).toBe('messages')
    }
  })
  it('从 PWA 跳到浏览器更新入口 → 更新/安装页，不落到 PC/平板登录页', () => {
    const d = decideEntry({ hasIdentity: false, standalone: false, mobile: true, tablet: false, fromUpdate: true, updateAvailable: true })
    expect(d.surface).toBe('update')
    expect(d.showInstalledHint).toBe(true)
  })
  it('PC/平板不因 from=update 落安装页', () => {
    expect(decideEntry({ hasIdentity: false, standalone: false, mobile: false, tablet: true, fromUpdate: true }).surface).toBe('add-device')
  })
})
