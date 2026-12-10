/**
 * 聊天内容翻译（消息正文翻译）—— 核心层（09 规格落地）
 *
 * 硬原则（对应 09 §1.2 T-P1..T-P8）：
 * - 本地优先、云端默认关闭；任何上传前必须显式 opt-in（T-P2/T-P3）。
 * - 12 词身份码 / NC号 / 系统通知永不翻译（T-P5）。
 * - 只增不改：译文存独立派生记录，绝不回写原消息、不进协议/中继/同步包（T-P4）。
 * - 与 UI i18n（07 篇）解耦：这里只管消息正文，目标语言独立存储（T-P6）。
 *
 * 设计说明：翻译能力通过可注入的 TranslationProvider 提供。默认走真实翻译——
 * 浏览器原生 Translator API（本地，不上传）优先，不可用时回退公共翻译端点（云端，需显式同意）。
 * 本地桩 localStubProvider 仅作显式降级/测试用，不再是默认实现（09 §1.1.4）。
 */
import { WORDLIST as MNEMONIC_WORDS } from './mnemonic'

/** 首批主流语言（09 §3）。默认 zh-CN，不自动跟随 UI locale。 */
export const SUPPORTED_LANGUAGES = [
  'zh-CN', 'en', 'ja', 'ko', 'fr', 'de', 'es', 'ru', 'ar', 'pt-BR',
] as const
export type Lang = (typeof SUPPORTED_LANGUAGES)[number]
export const DEFAULT_TARGET_LANG: Lang = 'zh-CN'

/** 云端翻译默认关闭（09 T-P3）：安装/升级后必须显式同意才开启。 */
export const CLOUD_DEFAULT_ENABLED = false

/** 永不翻译的类别（09 §2.3）。 */
export type NeverTranslateKind = 'identity-code' | 'nc-number' | 'system-notice'

export interface NeverTranslateHit {
  hit: true
  kind: NeverTranslateKind
}

export interface TranslationRecord {
  /** 派生记录 id：由原消息 id + 目标语言派生，保证一条消息每种语言一条译文 */
  id: string
  /** 原消息 id（只读引用，绝不持有/修改原消息本体） */
  sourceMessageId: string
  from: Lang
  to: Lang
  /** 译文正文 */
  text: string
  /** 生成时间戳 */
  createdAt: number
  /** 翻译来源：local（本地模型）/ cloud（云端，需同意） */
  engine: 'local' | 'cloud'
}

export interface TranslationProvider {
  readonly name: string
  /** 是否会把正文传出本机（云端 provider 必须为 true，UI 据此警示） */
  readonly sendsDataOffDevice: boolean
  translate(text: string, from: Lang, to: Lang): Promise<string>
}

export interface TranslateOptions {
  /** 显式同意云端翻译（默认 false；未同意时即使注入云端 provider 也不调用） */
  allowCloud?: boolean
  /** 覆盖 provider（默认本地桩） */
  provider?: TranslationProvider
  /** 来源语言；不传则自动检测 */
  from?: Lang
}

export interface TranslateResult {
  text: string
  /** 是否实际翻译（永不翻译命中时为 false，text 为原文） */
  translated: boolean
  /** 命中永不翻译的类别 */
  neverKind?: NeverTranslateKind
  /** 使用的引擎 */
  engine?: 'local' | 'cloud'
  /** 检测到的来源语言 */
  detectedFrom?: Lang
}

/** 本地桩 provider：不联网、不真正翻译，原样返回。仅作显式降级/测试用。 */
export const localStubProvider: TranslationProvider = {
  name: 'local-stub',
  sendsDataOffDevice: false,
  async translate(text: string): Promise<string> {
    return text
  },
}

/**
 * 公共翻译端点（云端）。默认 MyMemory 开放 GET 接口（无需 key），
 * 任何人可自建代理替换端点——这是分布式口径：不绑定本项目官方服务。
 * langpair 用 `from|to`，MyMemory 把 zh-CN / pt-BR 这类带地区的码直接接受。
 */
export const DEFAULT_CLOUD_ENDPOINT = 'https://api.mymemory.translated.net/get'
let cloudEndpoint = DEFAULT_CLOUD_ENDPOINT
/** 允许 UI/用户覆盖云端翻译端点（自建代理 / 其它无需 key 的服务）。 */
export function setCloudEndpoint(url: string) { cloudEndpoint = url }

export function langPair(from: Lang, to: Lang): string {
  return `${from}|${to}`
}

/**
 * 浏览器原生翻译 provider（Chrome 内建 Translator API，真·本地，不上传正文）。
 * 不可用时 translate 抛错，由 resolveProvider 回退到云端。
 * 语言码映射：内部用 zh-CN/pt-BR，原生 API 用 zh / pt。
 */
const NATIVE_LANG: Partial<Record<Lang, string>> = {
  'zh-CN': 'zh', 'pt-BR': 'pt',
}
interface NativeTranslator { translate(text: string): Promise<string> }
interface NativeTranslatorCtor {
  availability(opts: { sourceLanguage: string; targetLanguage: string }): Promise<string>
  create(opts: { sourceLanguage: string; targetLanguage: string }): Promise<NativeTranslator>
}
export function nativeTranslatorAvailable(): boolean {
  return typeof globalThis !== 'undefined'
    && typeof (globalThis as { Translator?: unknown }).Translator === 'object'
}

export const browserNativeProvider: TranslationProvider = {
  name: 'browser-native',
  sendsDataOffDevice: false,
  async translate(text: string, from: Lang, to: Lang): Promise<string> {
    const Ctor = (globalThis as unknown as { Translator?: NativeTranslatorCtor }).Translator
    if (!Ctor) throw new Error('native translator unavailable')
    const src = NATIVE_LANG[from] ?? from
    const dst = NATIVE_LANG[to] ?? to
    const avail = await Ctor.availability({ sourceLanguage: src, targetLanguage: dst })
    if (avail === 'unavailable') throw new Error('language pair unavailable')
    const translator = await Ctor.create({ sourceLanguage: src, targetLanguage: dst })
    return translator.translate(text)
  },
}

/**
 * 云端翻译 provider（公共端点，需显式同意才会被调用）。
 * 解析 MyMemory 响应 { responseData: { translatedText }, responseStatus }；
 * 非 200 或译文缺失都抛错，让上层回退并如实提示，绝不返回假译文。
 */
export const publicCloudProvider: TranslationProvider = {
  name: 'public-cloud',
  sendsDataOffDevice: true,
  async translate(text: string, from: Lang, to: Lang): Promise<string> {
    if (from === to) return text
    const url = `${cloudEndpoint}?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(langPair(from, to))}`
    const res = await fetch(url, { signal: AbortSignal.timeout?.(15000) })
    if (!res.ok) throw new Error(`cloud translate HTTP ${res.status}`)
    const data = await res.json() as { responseStatus?: number; responseData?: { translatedText?: string } }
    if (data.responseStatus && data.responseStatus !== 200) throw new Error('cloud translate refused')
    const out = data.responseData?.translatedText
    if (!out) throw new Error('cloud translate empty')
    return out
  },
}

/**
 * 默认 provider 选择：本地原生优先（不上传），不可用时返回云端 provider
 * （translateText 的 allowCloud 硬门槛会拦住未同意的外传）。
 * 两者都不可用由 translateText 顶层处理为 translated=false。
 */
export function resolveProvider(allowCloud: boolean): TranslationProvider | null {
  if (nativeTranslatorAvailable()) return browserNativeProvider
  if (allowCloud) return publicCloudProvider
  return null
}

const mnemonicSet = new Set<string>(MNEMONIC_WORDS.map(w => String(w)))

/**
 * 永不翻译守卫（09 §2.3 / T-P5）。
 * 命中顺序：系统通知 → NC号 → 12词身份码。
 */
export function checkNeverTranslate(text: string): NeverTranslateHit | null {
  const t = (text ?? '').trim()
  if (!t) return null

  // 1) 系统通知：本项目系统通知用固定前缀（与 07 篇一致）
  if (/^\s*\[系统\]|^\s*系统通知[:：]/.test(t)) {
    return { hit: true, kind: 'system-notice' }
  }

  // 2) NC号：NC号 + 3~20 位字母数字；可出现在句中（"加我 NC号：NoChat88"）。
  if (/\bNC号\s*[:：]?\s*[A-Za-z0-9]{3,20}\b/.test(t)) {
    return { hit: true, kind: 'nc-number' }
  }

  // 3) 12 词身份码：按空格/换行切成 ≥12 段，前 12 段全部命中词表 → 视为身份码。
  //    这不会误伤正常句子：正常句子的词极少恰好连续 12 个全部来自 256 密码学词表。
  const parts = t.split(/[\s,，、]+/).filter(Boolean)
  if (parts.length >= 12) {
    const first12 = parts.slice(0, 12)
    if (first12.every(w => mnemonicSet.has(w))) {
      return { hit: true, kind: 'identity-code' }
    }
  }
  return null
}

/** 守卫布尔封装，便于调用方一行判断。 */
export function isNeverTranslate(text: string): boolean {
  return checkNeverTranslate(text) !== null
}

/**
 * 简单语言检测（09 §10）。
 * 只做"够用"的启发式：按 Unicode 区块计数，取占比最高者。
 * 中文/日文/韩文/西里尔/阿拉伯各有独立区段；拉丁语系默认归 en（可由调用方覆盖）。
 */
export function detectLanguage(text: string): Lang {
  const s = text ?? ''
  let zh = 0, ja = 0, ko = 0, cyr = 0, arab = 0, latin = 0
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0
    if (c >= 0x3040 && c <= 0x30ff) ja++          // 平假名/片假名
    else if (c >= 0xac00 && c <= 0xd7af) ko++     // 韩文
    else if (c >= 0x4e00 && c <= 0x9fff) zh++     // 汉字
    else if (c >= 0x0400 && c <= 0x04ff) cyr++    // 西里尔
    else if (c >= 0x0600 && c <= 0x06ff) arab++   // 阿拉伯
    else if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a)) latin++
  }
  const scores: Array<[Lang, number]> = [
    ['ja', ja], ['ko', ko], ['zh-CN', zh], ['ru', cyr], ['ar', arab], ['en', latin],
  ]
  scores.sort((a, b) => b[1] - a[1])
  return scores[0][1] > 0 ? scores[0][0] : DEFAULT_TARGET_LANG
}

/** 派生记录 id：只由原消息 id + 语言对决定，不含译文正文。 */
export function translationRecordId(sourceMessageId: string, to: Lang): string {
  return `tr:${sourceMessageId}:${to}`
}

/**
 * 翻译一条正文（09 §4/§5/§7）。
 * - 先过永不翻译守卫，命中直接原样返回（translated=false）。
 * - 云端 provider 仅在 allowCloud=true 时调用；否则一律用本地 provider。
 * - 本函数只产出 TranslationRecord 数据，由调用方决定如何持久化（只增不改）。
 */
export async function translateText(
  text: string,
  to: Lang = DEFAULT_TARGET_LANG,
  opts: TranslateOptions = {},
): Promise<TranslateResult> {
  const never = checkNeverTranslate(text)
  if (never) {
    return { text, translated: false, neverKind: never.kind }
  }

  const from = opts.from ?? detectLanguage(text)
  if (from === to) {
    return { text, translated: false, engine: 'local', detectedFrom: from }
  }

  // 显式注入 provider 的路径：保留硬门槛（未同意绝不用会外传的 provider）。
  if (opts.provider) {
    const provider = opts.provider
    const useProvider = provider.sendsDataOffDevice && !opts.allowCloud
      ? localStubProvider
      : provider
    const translated = await useProvider.translate(text, from, to)
    return {
      text: translated,
      translated: true,
      engine: useProvider.sendsDataOffDevice ? 'cloud' : 'local',
      detectedFrom: from,
    }
  }

  // 默认路径：本地原生优先 → （同意后）云端公共端点 → 都不行如实返回未翻译。
  const provider = resolveProvider(opts.allowCloud ?? false)
  if (!provider) {
    return { text, translated: false, detectedFrom: from }
  }
  try {
    const translated = await provider.translate(text, from, to)
    return {
      text: translated,
      translated: true,
      engine: provider.sendsDataOffDevice ? 'cloud' : 'local',
      detectedFrom: from,
    }
  } catch {
    // 真实 provider 失败：绝不返回假译文，让 UI 如实提示"翻译失败/暂不可用"。
    return { text, translated: false, detectedFrom: from }
  }
}

/**
 * 构造派生译文记录（只增不改）。
 * 本模块不提供任何"写回原消息"的 API —— 这是 09 T-P4 的代码级保证。
 */
export function makeTranslationRecord(
  sourceMessageId: string,
  result: TranslateResult,
  to: Lang,
  from: Lang = result.detectedFrom ?? DEFAULT_TARGET_LANG,
): TranslationRecord {
  return {
    id: translationRecordId(sourceMessageId, to),
    sourceMessageId,
    from,
    to,
    text: result.text,
    createdAt: Date.now(),
    engine: result.engine ?? 'local',
  }
}

/** 云端同意状态读写键（存 KV，不改任何消息存储）。 */
export const CLOUD_CONSENT_KEY = 'translate-cloud-consent'

/**
 * 云端翻译「数据出境」知情同意文案。
 * - core 不依赖 i18n 模块：view 层通过 t 回调注入本地化文案（依赖倒置）。
 * - 无参调用返回中文兜底（历史调用点 / 测试契约：必须含「数据出境」）。
 */
export function cloudConsentPrompt(t?: (key: 'chat.trans.cloudConsent') => string): string {
  return t
    ? t('chat.trans.cloudConsent')
    : '云端翻译会把消息正文发送到第三方服务（数据出境）。本地翻译不可用时才需开启，你随时可以关闭。是否同意？'
}
