/**
 * 启动守卫（boot guard）——纯 ES5，必须在任何应用代码之前执行。
 *
 * 为什么单独一个文件：
 *  · iOS 12/13 等老浏览器缺少某些现代能力时，一旦解析到依赖它们的模块就会抛
 *    ReferenceError，整页白屏。守卫必须在这些模块加载之前跑完判断。
 *  · 因此本文件只允许 ES5 语法：var / function，不用箭头函数、可选链、模板字符串、
 *    解构、class、BigInt 字面量、async/await。也不要 import 任何模块。
 *  · main.ts 在动态 import 主应用之前调用 runBootGuard()；被拦设备根本不会去解析 App 等重模块。
 *
 * 判定口径（与 docs/兼容性矩阵.md 一致）：
 *  · 必需能力：Promise、Symbol、Map、Set、TextEncoder/TextDecoder、BigInt、
 *    crypto.getRandomValues、crypto.subtle、indexedDB。
 *  · 缺任何一项 → 显示友好提示页，不加载主应用。
 *
 * 2026-12-15：签名改成 secp256k1（BIP340，@noble/curves 需要 BigInt）才能被公网 Nostr 中继接受，
 * 所以 BigInt 从"非必需"变成必需能力 → iOS 13 及以下（无 BigInt）会看到升级提示，不再白屏。
 * 这是诚实兜底：真缺能力的设备给明确升级提示，绝不白屏。
 */

declare const document: any
declare const navigator: any

export interface BootGuardResult {
  ok: boolean
  missing: string[]
}

/** 能力探测：只做同步 try/catch，不碰任何应用模块。 */
export function detectMissingCapabilities(): string[] {
  var missing: string[] = []
  function has(name: string, fn: Function): void {
    var ok = false
    try {
      ok = !!fn()
    } catch (e) {
      ok = false
    }
    if (!ok) missing.push(name)
  }

  has('Promise', function () { return typeof Promise === 'function' })
  has('Symbol', function () { return typeof Symbol === 'function' })
  has('Map', function () { return typeof Map === 'function' })
  has('Set', function () { return typeof Set === 'function' })
  has('TextEncoder', function () { return typeof TextEncoder === 'function' })
  has('TextDecoder', function () { return typeof TextDecoder === 'function' })
  // 事件签名用 secp256k1/@noble（依赖 BigInt）；缺它时给升级提示页，别让主模块解析时报错白屏
  has('BigInt', function () { return typeof BigInt === 'function' })
  has('crypto.getRandomValues', function () {
    return typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
  })
  has('crypto.subtle', function () {
    return typeof crypto !== 'undefined' && !!crypto.subtle
  })
  has('indexedDB', function () { return typeof indexedDB !== 'undefined' })

  return missing
}

/** HTML 转义：把能力名安全放进提示页，防注入。 */
export function escapeHtml(s: string): string {
  var AMP = String.fromCharCode(38)
  return String(s)
    .split(AMP).join(AMP + 'amp;')
    .split('<').join(AMP + 'lt;')
    .split('>').join(AMP + 'gt;')
    .split('"').join(AMP + 'quot;')
}

/**
 * 渲染友好提示页（纯 DOM 操作，不依赖框架与样式表）。
 * 文案只说明不支持与怎么办，不吓人、不甩技术名词。
 */
export function renderUnsupportedPage(missing: string[]): void {
  var doc = document
  var root = doc.getElementById('app')
  if (!root) {
    root = doc.body
  }
  var lang = (navigator && navigator.language) || 'zh-CN'
  var isZh = lang.indexOf('zh') === 0
  var title = isZh ? '此设备暂时打不开 NoChat' : 'This device cannot open NoChat yet'
  var body = isZh
    ? '你的系统或浏览器版本偏旧，缺少 NoChat 必需的运行能力。请升级到 iOS 14 及以上，或换用较新的 Chrome / Edge / Safari 再试。你的身份和数据都在本机，不会因为这次打不开而丢失。'
    : 'Your system or browser is too old for NoChat. Please update to iOS 14 or later, or use a recent Chrome / Edge / Safari. Your identity and data stay on this device and are not lost.'
  var hint = isZh ? '缺少的能力：' : 'Missing capabilities: '
  var font = '-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica Neue,Arial,PingFang SC,Microsoft YaHei,sans-serif'

  var html = ''
  html += '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;background:#f5f6fa;font-family:' + font + ';">'
  html += '<div style="max-width:420px;width:100%;background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:28px 24px;text-align:center;">'
  html += '<div style="width:56px;height:56px;margin:0 auto 16px;border-radius:14px;background:#eef1ff;display:flex;align-items:center;justify-content:center;font-size:26px;">&#9888;</div>'
  html += '<h1 style="font-size:19px;line-height:1.4;margin:0 0 12px;color:#1c2333;">' + escapeHtml(title) + '</h1>'
  html += '<p style="font-size:14px;line-height:1.75;color:#5a6273;margin:0 0 18px;text-align:left;">' + escapeHtml(body) + '</p>'
  html += '<p style="font-size:12px;line-height:1.6;color:#9aa2b1;margin:0;text-align:left;word-break:break-word;">' + escapeHtml(hint + missing.join(', ')) + '</p>'
  html += '</div></div>'
  root.innerHTML = html
}

/**
 * 启动守卫主入口：返回是否放行。
 * 被拦时已渲染提示页，调用方（main.ts）直接 return，不再 import 主应用。
 */
export function runBootGuard(): BootGuardResult {
  var missing = detectMissingCapabilities()
  if (missing.length > 0) {
    renderUnsupportedPage(missing)
    return { ok: false, missing: missing }
  }
  return { ok: true, missing: [] }
}
