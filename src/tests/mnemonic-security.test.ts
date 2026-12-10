import { describe, it, expect } from 'vitest'
import {
  WORDLIST, WORDLIST_ID, PHRASE_VERSION, WORD_COUNT,
  bytesToPhrase, formatPhrase, phraseToBytes, parsePhrase, phraseVersionOf, randomSeed
} from '../core/mnemonic'
import { deriveIdentity } from '../core/crypto'

// 身份码词表安全测试（04 篇 G01 越界别名 + G02 版本分派）
// 画布定稿的全站唯一样本：
const CANVAS_PHRASE = '苹果 山河 路灯 MKSE 飞鸟 冬天 海岸 清晨 松果 BOAT 星河 归途'

describe('G01 词表 nc-zh-256-v1：严格 256 词', () => {
  it('词表恰好 256 词，无重复，表名固定', () => {
    expect(WORD_COUNT).toBe(256)
    expect(WORDLIST.length).toBe(256)
    expect(new Set(WORDLIST).size).toBe(256)
    expect(WORDLIST_ID).toBe('nc-zh-256-v1')
    expect(PHRASE_VERSION).toBe('nc1')
  })

  it('画布 12 词样本全部在表内，且能来回还原', () => {
    const words = CANVAS_PHRASE.split(' ')
    expect(words.length).toBe(12)
    for (const w of words) expect(WORDLIST).toContain(w)

    const seed = phraseToBytes(CANVAS_PHRASE)
    expect(seed.length).toBe(12)
    // 索引顺序一致：抄写顺序 → 种子 → 词，逐词相同
    expect(bytesToPhrase(seed)).toBe(CANVAS_PHRASE)
    expect(Array.from(phraseToBytes(bytesToPhrase(seed)))).toEqual(Array.from(seed))
  })

  it('256 个词各自映射到不同的字节值（不可能有 mod 256 别名）', () => {
    const seen = new Set<number>()
    for (const w of WORDLIST) {
      const seed = phraseToBytes([w, w, w, w, w, w, w, w, w, w, w, w].join(' '))
      // 12 个词相同 → 12 个字节相同，且等于该词在表内的唯一索引
      expect(new Set(Array.from(seed)).size).toBe(1)
      seen.add(seed[0])
    }
    expect(seen.size).toBe(256) // 256 个词 → 256 个不同字节，无碰撞
  })

  it('旧英文表的词（历史 408 词表）必须抛错，不能静默恢复出别的身份', () => {
    // 这些词只存在于旧英文表，新表里没有对应词条 —— 一律不认识。
    // 注意：'boat' 不在此列，见下一条（新表有 BOAT，小写输入是有意的 1:1 映射）。
    for (const legacyWord of ['ability', 'credit', 'apple', 'about', 'absorb']) {
      const phrase = [legacyWord, ...Array(11).fill('天空')].join(' ')
      expect(() => phraseToBytes(phrase)).toThrow(/unknown recovery word/)
    }
  })

  it('大小写只做 1:1 归一，不存在两个词撞同一索引', () => {
    // 表内大小写词条（画布样本要求）允许小写输入，但映射必须唯一：
    // 'BOAT' 的小写 'boat' 命中同一个索引，绝不是"旧表的 boat"。
    const upper = phraseToBytes(['BOAT', ...Array(11).fill('天空')].join(' '))
    const lower = phraseToBytes(['boat', ...Array(11).fill('天空')].join(' '))
    expect(Array.from(lower)).toEqual(Array.from(upper))
    expect(WORDLIST[lower[0]]).toBe('BOAT')

    // 构建期已断言"小写去重后仍 256 个不同词"，这里在运行期再确认一次
    expect(new Set(WORDLIST.map(w => w.toLowerCase())).size).toBe(256)
  })

  it('表外词即使只差一个词也必须整条拒绝（不部分恢复）', () => {
    const good = '苹果 山河 路灯 MKSE 飞鸟 冬天 海岸 清晨 松果 BOAT 星河 归途'.split(' ')
    const tampered = [...good]
    tampered[5] = '不存在的词'
    expect(() => phraseToBytes(tampered.join(' '))).toThrow(/unknown recovery word/)
  })

  it('词数不是 12 一律抛错（绝不截断/补齐）', () => {
    expect(() => phraseToBytes('天空 太阳 月亮')).toThrow(/must be 12 words/)
    expect(() => phraseToBytes([...Array(13).fill('天空')].join(' '))).toThrow(/must be 12 words/)
    expect(() => phraseToBytes('')).toThrow(/must be 12 words/)
  })

  it('种子长度不是 12 字节一律抛错', () => {
    expect(() => bytesToPhrase(new Uint8Array(11))).toThrow(/must be 12 bytes/)
    expect(() => bytesToPhrase(new Uint8Array(13))).toThrow(/must be 12 bytes/)
  })

  it('200 组随机种子往返一致', () => {
    for (let i = 0; i < 200; i++) {
      const seed = randomSeed()
      expect(Array.from(phraseToBytes(bytesToPhrase(seed)))).toEqual(Array.from(seed))
    }
  })
})

describe('G02 身份码版本前缀 nc1', () => {
  it('formatPhrase 带 nc1 前缀，且能被 phraseToBytes 还原', () => {
    const seed = randomSeed()
    const text = formatPhrase(seed)
    expect(text.startsWith('nc1 ')).toBe(true)
    expect(text.split(' ').length).toBe(13) // 前缀 + 12 词
    expect(Array.from(phraseToBytes(text))).toEqual(Array.from(seed))
    expect(phraseVersionOf(text)).toBe('nc1')
  })

  it('裸 12 词视为当前版本（页面分词框兼容）', () => {
    const seed = randomSeed()
    const bare = bytesToPhrase(seed)
    expect(parsePhrase(bare).version).toBe('nc1')
    expect(Array.from(phraseToBytes(bare))).toEqual(Array.from(seed))
  })

  it('未知版本前缀必须抛错，不猜不降级', () => {
    const bare = bytesToPhrase(randomSeed())
    expect(() => phraseToBytes(`nc2 ${bare}`)).toThrow(/unsupported recovery phrase version/)
    expect(() => phraseToBytes(`nc9 ${bare}`)).toThrow(/unsupported recovery phrase version/)
    expect(() => phraseToBytes(`nc0 ${bare}`)).toThrow(/unsupported recovery phrase version/)
  })

  it('大小写、全角空格、多余空白都能归一化', () => {
    const seed = randomSeed()
    const words = bytesToPhrase(seed).split(' ')
    const messy = `  NC1\u3000${words.join('\u3000   ')}  `
    expect(Array.from(phraseToBytes(messy))).toEqual(Array.from(seed))
  })

  it('同一份身份码在任何设备派生出同一身份（版本前缀不影响种子）', async () => {
    const seed = randomSeed()
    const a = await deriveIdentity(phraseToBytes(bytesToPhrase(seed)))
    const b = await deriveIdentity(phraseToBytes(formatPhrase(seed)))
    expect(a.edPubHex).toBe(b.edPubHex)
    expect(a.xPubHex).toBe(b.xPubHex)
  })
})
