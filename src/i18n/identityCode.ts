/**
 * 身份码（12 词）——**密码学编码层，永不走翻译管道**
 *
 * 口径来源：07 §4.1（本文只为它做代码落地）+ 03 §6.2（词表终裁 `nc-zh-256-v1`）。
 *
 * 一句话结论：**12 个词是 96 bit 种子的显示编码（码表 256 项、8 bit/词），不是 UI 文案。**
 * 所以本文件：
 * - **不 import 任何语言包**，也不提供"把词换成别的语言"的 API；
 * - 只做**与 locale 无关**的字符串归一化、切分、拼接、校验；
 * - 词表本体（256 项）在 `src/core/mnemonic.ts`（`wordlistVersion = nc-zh-256-v1`），
 *   本文件**绝不复制一份**——复制就会出现"两张表、两套身份"，这是不可回滚的数据事故。
 *
 * 为什么不能翻译（给 reviewer 的理由）：翻译会破坏 `index ↔ 词` 的双射 →
 * 跨语言恢复失败，或两个 index 撞到同一个词 → 解码"成功"但派生出的
 * Ed25519/X25519 密钥不是原身份 → 表现为"恢复成功却是空账号 / 进了另一个同号身份"（冒充面）。
 */

/** 词表版本（唯一合法值，03 §6.2 终裁） */
export const WORDLIST_VERSION = 'nc-zh-256-v1'

/** 词表长度（固定 256，一项不多一项不少） */
export const WORDLIST_LENGTH = 256

/** 身份码词数（12 词 = 96 bit） */
export const IDENTITY_CODE_WORD_COUNT = 12

/**
 * 画布 `my-phrase` 屏的 12 个样本词 —— **只作词表审查基准与测试夹具**，
 * 不是词表副本、不得用于解码、不得作为"第二套词表"引入。
 */
export const CANVAS_SAMPLE_WORDS: readonly string[] = [
  '苹果',
  '山河',
  '路灯',
  'MKSE',
  '飞鸟',
  '冬天',
  '海岸',
  '清晨',
  '松果',
  'BOAT',
  '星河',
  '归途',
]

/**
 * 这些 key 前缀一律禁止出现在任何语言包里（`t()` 会直接抛错）。
 * 用途：拦住"把 12 个词挪进语言包，好让 en 显示英文词"这种致命改法。
 */
export const FORBIDDEN_KEY_PREFIXES: readonly string[] = [
  'identity.code.word',
  'identityCode.word',
  'mnemonic.word',
]

export class IdentityCodeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'IdentityCodeError'
  }
}

/** 该 key 是否属于"身份码词"禁区（`t()` 调用前先问这里） */
export function isForbiddenKey(key: string): boolean {
  return FORBIDDEN_KEY_PREFIXES.some(
    (prefix) => key === prefix || key.startsWith(prefix + '.'),
  )
}

/**
 * 单个词的归一化：NFKC（吞掉全角 `ＭＫＳＥ` → `MKSE`）+ 去首尾空白。
 * 大小写**不**在这里改：显示保持词表原样（`MKSE`/`BOAT` 全大写），
 * 比对用的折叠见 `identityCodeMatchKey()`。
 */
export function normalizeWord(word: string): string {
  return word.normalize('NFKC').trim()
}

/**
 * 比对用的折叠形态（NFKC + casefold）。只用于"是否同一个词"的判断，
 * **永远不要**把它的结果拿去显示或写进身份码。
 */
export function identityCodeMatchKey(word: string): string {
  return normalizeWord(word).toLowerCase()
}

/**
 * 整串归一化：NFKC + 半角空格化 + 折叠连续空白（含换行/制表/全角空格）。
 * canonical 形态 = 单个半角空格分隔的 12 个词。
 */
export function normalizeIdentityCode(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\s\u3000]+/g, ' ')
    .trim()
}

/** 切分成词（不做词表校验，校验归 core） */
export function splitIdentityCode(text: string): string[] {
  const normalized = normalizeIdentityCode(text)
  return normalized ? normalized.split(' ') : []
}

/** 拼接成 canonical 形态（单个半角空格） */
export function joinIdentityCode(words: readonly string[]): string {
  return words.map(normalizeWord).join(' ')
}

/**
 * 渲染身份码的唯一入口 —— **不经过 `t()`**。
 * 任何语言下都必须输出同一串词；这就是"身份码永不翻译"的代码级保证。
 */
export function formatIdentityCode(words: readonly string[]): string {
  return joinIdentityCode(words)
}

/** 校验词数（12）与空词；不校验"是否在词表内"（那是 core 的职责） */
export function assertIdentityCode(words: readonly string[]): void {
  if (words.length !== IDENTITY_CODE_WORD_COUNT) {
    throw new IdentityCodeError(
      `identity code must have ${IDENTITY_CODE_WORD_COUNT} words, got ${words.length}`,
    )
  }
  for (const [index, word] of words.entries()) {
    if (!normalizeWord(word)) {
      throw new IdentityCodeError(`identity code word #${index + 1} is empty`)
    }
  }
}

/** 画布 12 词是否可被原样往返（审查基准自检，测试与 CI 都会用到） */
export function sampleRoundTrip(): string {
  return formatIdentityCode(CANVAS_SAMPLE_WORDS)
}
