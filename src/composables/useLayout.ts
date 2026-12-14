import { computed, onMounted, onUnmounted, ref } from 'vue'

/**
 * 三端布局判定（批次 4 · ENG-06）
 *
 * 判定顺序：视口宽度优先，设备形态只用于「手机横屏不误判成平板」。
 *   < 768            → phone（单栏 + 底部 Tab）
 *   768–1023         → tablet（顶栏 70 + 列表 248 + 主区）
 *   ≥ 1024           → pc（标题栏 38 + 导轨 64 + 列表 300 + 主区 + 资料栏 290）
 *
 * 手机 UA 在 768–1023 区间仍保持单栏：手机横屏 844 宽不应该突然变两栏。
 * 断点与设计稿一致；resize 只更新共享 ref，不重建页面。
 */

export type LayoutMode = 'phone' | 'tablet' | 'pc'
export type Section = 'messages' | 'contacts' | 'circles' | 'me' | 'meet'
export type ListKind = Section | 'none'

export const LAYOUT_BREAKPOINTS = {
  /** 平板两栏起点 */
  tablet: 768,
  /** PC 三栏起点 */
  pc: 1024,
} as const

export interface PaneConfig {
  /** 中栏/导航归属 */
  section: Section
  /** 列表列内容；none = 不渲染列表列 */
  list: ListKind
  /** 当前路由本身就是列表页：PC/平板主区显示占位，不重复挂列表 */
  listRoute: boolean
  /** 详情居中（我 / 设置等表单页） */
  centered: boolean
  /** PC 右侧资料栏（聊天/群聊） */
  aside: boolean
  /** 全屏独立路由（通话/视频/身份）：不套主壳 */
  bare: boolean
}

/** 只按宽度 + 设备形态算，便于单测。 */
export function resolveLayout(width: number, device: 'phone' | 'tablet' | 'desktop' = 'desktop'): LayoutMode {
  const w = Number.isFinite(width) ? width : 0
  if (w >= LAYOUT_BREAKPOINTS.pc) return 'pc'
  if (w < LAYOUT_BREAKPOINTS.tablet) return 'phone'
  // 768–1023：平板默认两栏；手机横屏仍按单栏处理
  if (device === 'phone') return 'phone'
  return 'tablet'
}

function isBare(path: string): boolean {
  return path === '/v' || path === '/identity' || path === '/recovery' || path === '/add-device'
    || path.startsWith('/call/') || path.startsWith('/v/') || path.startsWith('/identity/')
}

/**
 * 路由 → 中栏/列表/资料栏配置（纯函数）。
 * 12 个高频族都在这张表里：01 消息、02 通讯录、03 聊天、21 群聊、26 圈子、
 * 27 圈子详情、11 我、12 设置、33 通话、44 广场、46 招呼收件箱、37 好友资料。
 */
export function resolvePane(path: string, hasContactQuery = false): PaneConfig {
  if (isBare(path)) {
    return { section: 'messages', list: 'none', listRoute: false, centered: false, aside: false, bare: true }
  }
  // 03 聊天 / 21 群聊主屏：列表列保持消息，右侧资料栏
  const chatMain = /^\/chat\/[^/]+$/.test(path)
  const groupMain = /^\/group\/[^/]+$/.test(path) && path !== '/group/new'
  if (chatMain || groupMain) {
    return { section: 'messages', list: 'messages', listRoute: false, centered: false, aside: true, bare: false }
  }
  // 群创建 / 群资料 / 群管理 / 聊天详情：不重复挂资料栏；新建群居中
  if (path.startsWith('/chat/') || path.startsWith('/group/')) {
    return {
      section: 'messages', list: 'messages', listRoute: false,
      centered: path === '/group/new', aside: false, bare: false,
    }
  }
  // 27 圈子详情
  if (path.startsWith('/circle')) {
    return { section: 'circles', list: 'circles', listRoute: path === '/circle', centered: false, aside: false, bare: false }
  }
  // 02 通讯录 / 37 好友资料 / 新的朋友 / 共同好友 / 介绍
  if (path.startsWith('/contacts') || path === '/requests' || path.startsWith('/mutual/')
    || path.startsWith('/introduce/') || path.startsWith('/intro/') || path.startsWith('/hello/')) {
    const listRoute = path === '/contacts' && !hasContactQuery
    return { section: 'contacts', list: 'contacts', listRoute, centered: false, aside: false, bare: false }
  }
  // 44 广场 / 46 招呼收件箱 / 遇见设置
  if (path.startsWith('/meet')) {
    return { section: 'meet', list: 'meet', listRoute: false, centered: false, aside: false, bare: false }
  }
  // 11 我 / 12 设置：同一组导航，详情居中
  if (path === '/me' || path.startsWith('/me/') || path.startsWith('/profile')
    || path === '/devices' || path.startsWith('/settings') || path === '/about'
    || path.startsWith('/account/') || path === '/privacy' || path === '/invite'
    || path.startsWith('/add-friend')) {
    return { section: 'me', list: 'me', listRoute: false, centered: true, aside: false, bare: false }
  }
  // 01 消息（含搜索、会话列表）
  return {
    section: 'messages',
    list: 'messages',
    listRoute: path === '/messages',
    centered: false,
    aside: false,
    bare: false,
  }
}

/** 极简设备形态读取，避免把 core/device 的副作用拉进布局层。 */
function deviceKind(): 'phone' | 'tablet' | 'desktop' {
  if (typeof navigator === 'undefined') return 'desktop'
  const ua = navigator.userAgent
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua)) return 'tablet'
  if (/Macintosh/i.test(ua) && (navigator as Navigator & { maxTouchPoints?: number }).maxTouchPoints! > 1) return 'tablet'
  if (/Android|iPhone|iPod|Mobile/i.test(ua)) return 'phone'
  return 'desktop'
}

function viewportWidth(): number {
  if (typeof window === 'undefined') return LAYOUT_BREAKPOINTS.pc
  return window.innerWidth || document.documentElement.clientWidth || LAYOUT_BREAKPOINTS.pc
}

const width = ref(viewportWidth())
let listeners = 0

function onResize() {
  width.value = viewportWidth()
}

/**
 * 组件内使用：响应 resize，返回当前模式。
 * 监听器按引用计数共享，多个壳同时挂载也只加一次。
 */
export function useLayout() {
  onMounted(() => {
    if (listeners === 0 && typeof window !== 'undefined') window.addEventListener('resize', onResize)
    listeners += 1
    onResize()
  })
  onUnmounted(() => {
    listeners = Math.max(0, listeners - 1)
    if (listeners === 0 && typeof window !== 'undefined') window.removeEventListener('resize', onResize)
  })

  const mode = computed(() => resolveLayout(width.value, deviceKind()))
  return {
    width,
    mode,
    isPhone: computed(() => mode.value === 'phone'),
    isTablet: computed(() => mode.value === 'tablet'),
    isPc: computed(() => mode.value === 'pc'),
  }
}

/** 测试用：重置共享视口值。 */
export function __setViewportWidthForTest(w: number) {
  width.value = w
}
