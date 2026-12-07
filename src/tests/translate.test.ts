import { describe, it, expect } from 'vitest'
import { WORDLIST } from '../core/mnemonic'
import {
  SUPPORTED_LANGUAGES, DEFAULT_TARGET_LANG, CLOUD_DEFAULT_ENABLED,
  checkNeverTranslate, isNeverTranslate, detectLanguage,
  translationRecordId, translateText, makeTranslationRecord,
  type TranslationProvider, type Lang,
} from '../core/translate'

describe('09 聊天内容翻译 · 核心层', () => {
  it('首批10语种 + 默认zh-CN + 云端默认关闭', () => {
    expect(SUPPORTED_LANGUAGES).toHaveLength(10)
    expect(SUPPORTED_LANGUAGES).toContain('zh-CN')
    expect(DEFAULT_TARGET_LANG).toBe('zh-CN')
    expect(CLOUD_DEFAULT_ENABLED).toBe(false)
  })

  describe('永不翻译守卫 (T-P5)', () => {
    it('12词身份码(真词表)命中 identity-code', () => {
      const phrase = WORDLIST.slice(0, 12).join(' ')
      const hit = checkNeverTranslate(phrase)
      expect(hit).toEqual({ hit: true, kind: 'identity-code' })
      expect(isNeverTranslate(phrase)).toBe(true)
    })

    it('NC号命中 nc-number', () => {
      expect(checkNeverTranslate('NC号 AbC123')).toEqual({ hit: true, kind: 'nc-number' })
      expect(checkNeverTranslate('加我 NC号：NoChat88')?.kind).toBe('nc-number')
    })

    it('系统通知命中 system-notice', () => {
      expect(checkNeverTranslate('[系统] 你已加入群聊')?.kind).toBe('system-notice')
      expect(checkNeverTranslate('系统通知：对方撤回了一条消息')?.kind).toBe('system-notice')
    })

    it('普通聊天正文不命中', () => {
      expect(isNeverTranslate('明天一起吃饭吗')).toBe(false)
      expect(isNeverTranslate('Hello, how are you?')).toBe(false)
      // 词表词出现在普通句子里、但不足12个连续 → 不误伤
      expect(isNeverTranslate('这个苹果不错')).toBe(false)
    })

    it('永不翻译命中时 translateText 原样返回且不翻译', async () => {
      const phrase = WORDLIST.slice(0, 12).join(' ')
      const r = await translateText(phrase, 'en')
      expect(r.translated).toBe(false)
      expect(r.text).toBe(phrase)
      expect(r.neverKind).toBe('identity-code')
      expect(r.engine).toBeUndefined()
    })
  })

  describe('语言检测 (§10)', () => {
    it('按 Unicode 段识别主要语言', () => {
      expect(detectLanguage('明天一起去爬山吧')).toBe('zh-CN')
      expect(detectLanguage('hello world how are you')).toBe('en')
      expect(detectLanguage('Привет мир')).toBe('ru')
      expect(detectLanguage('안녕하세요')).toBe('ko')
      expect(detectLanguage('こんにちは世界')).toBe('ja')
      expect(detectLanguage('مرحبا بالعالم')).toBe('ar')
    })
  })

  describe('云端默认关闭 (T-P2/T-P3)', () => {
    const cloudProvider: TranslationProvider = {
      name: 'cloud-test',
      sendsDataOffDevice: true,
      async translate() { return 'CLOUD_TRANSLATED' },
    }

    it('未显式同意时，即使注入云端provider也不外传', async () => {
      const r = await translateText('明天吃饭', 'en', { provider: cloudProvider })
      expect(r.engine).toBe('local')
      expect(r.text).not.toBe('CLOUD_TRANSLATED')
    })

    it('显式 allowCloud=true 才用云端', async () => {
      const r = await translateText('明天吃饭', 'en', { provider: cloudProvider, allowCloud: true })
      expect(r.engine).toBe('cloud')
      expect(r.text).toBe('CLOUD_TRANSLATED')
    })
  })

  describe('只增不改派生表 (T-P4)', () => {
    it('派生 id 只由消息id+目标语言决定', () => {
      expect(translationRecordId('msg-1', 'en')).toBe('tr:msg-1:en')
      expect(translationRecordId('msg-1', 'en')).toBe(translationRecordId('msg-1', 'en'))
      expect(translationRecordId('msg-1', 'en')).not.toBe(translationRecordId('msg-1', 'ja'))
    })

    it('makeTranslationRecord 产独立记录，不携带/修改原消息本体', async () => {
      const r = await translateText('明天吃饭', 'en', { from: 'zh-CN' })
      const rec = makeTranslationRecord('msg-1', r, 'en', 'zh-CN')
      expect(rec.id).toBe('tr:msg-1:en')
      expect(rec.sourceMessageId).toBe('msg-1')
      expect(rec.from).toBe('zh-CN')
      expect(rec.to).toBe('en')
      expect(rec.engine).toBe('local')
      expect(rec.createdAt).toBeGreaterThan(0)
      // 记录里没有任何原消息字段(content/sig/ts) —— 只持有引用 id
      expect(rec).not.toHaveProperty('content')
      expect(rec).not.toHaveProperty('sig')
    })
  })
})
