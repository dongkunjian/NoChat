// @vitest-environment jsdom
/** 视频 UI 红线段：游客只读、新组件无阴影/渐变、路由契约。静态检查，防止后续回退。 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { ROUTE_SPECS } from '../router'

const read = (p: string) => readFileSync(p, 'utf8')

describe('视频 UI 契约', () => {
  it('游客页不写本机数据、不依赖登录态', () => {
    const src = read('src/views/VGuestView.vue')
    expect(src).toMatch(/fetchAuthorVideos/)
    expect(src).not.toMatch(/setKV\(|saveIdentity\(|toggleFollow\(|useAppStore\(/)
  })

  it('视频组件不引入阴影/渐变', () => {
    const files = ['VideoPickerSheet', 'PostVideoCard', 'VideoPlayerFull', 'VideoSkeleton', 'VideoTooLargeDialog', 'VEntryCard', 'ShareSheet', 'VideoCommentsSheet']
    for (const f of files) {
      const src = read(`src/components/${f}.vue`)
      expect(src.replace(/box-shadow\s*:\s*none/g, ''), f).not.toMatch(/box-shadow\s*:/)
      expect(src, f).not.toMatch(/gradient\(/)
    }
  })

  it('视频号三条路由都在：feed / 作者 / 游客只读', () => {
    expect(ROUTE_SPECS.find(s => s.name === 'video-feed')?.shell).toBe('B')
    expect(ROUTE_SPECS.find(s => s.name === 'video-author')?.shell).toBe('B')
    const guest = ROUTE_SPECS.find(s => s.name === 'video-guest')
    expect(guest?.path).toBe('/v/:pub/:q')
    expect(guest?.shell).toBe('B')
  })
})
