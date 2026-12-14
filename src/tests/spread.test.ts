import { describe, expect, it } from 'vitest'
import { makeSpreadCommand, parseSpreadInput } from '../core/spread'

describe('P0-1 传播三件套 · NC口令', () => {
  const cardJson = JSON.stringify({ p: { pubkey: 'a'.repeat(64), xpub: 'b'.repeat(64), displayName: '张三', sig: 'c', updatedAt: 1 }, ts: 1 })

  it('编码→解码完全还原', () => {
    const cmd = makeSpreadCommand(cardJson)
    expect(cmd.startsWith('NCADD:')).toBe(true)
    const parsed = parseSpreadInput(cmd)
    expect(parsed?.type).toBe('command')
    if (parsed?.type === 'command') expect(parsed.cardJson).toBe(cardJson)
  })

  it('裸 NC号也能解析（退化形式）', () => {
    expect(parseSpreadInput('4C7JQKP9XM')).toEqual({ type: 'nc', nc: '4C7JQKP9XM' })
    // 容错：空格、短横线、小写
    expect(parseSpreadInput('  4c7j-qkp9xm  ')).toEqual({ type: 'nc', nc: '4C7JQKP9XM' })
  })

  it('非法输入返回 null', () => {
    expect(parseSpreadInput('')).toBeNull()
    expect(parseSpreadInput('NCADD:')).toBeNull()
    expect(parseSpreadInput('NCADD:!!!invalid')).toBeNull()
    expect(parseSpreadInput('')).toBeNull()
  })

  it('base64url 无 +/= 等易截断字符', () => {
    const cmd = makeSpreadCommand(cardJson)
    expect(cmd).not.toMatch(/[+/=]/)
    // 纯 ASCII 可打印，微信里可复制
    expect(cmd).toMatch(/^[\x20-\x7E]+$/)
  })

  it('口令不含 URL（微信不拦纯文本）', () => {
    const cmd = makeSpreadCommand(cardJson)
    expect(cmd).not.toMatch(/^https?:\/\//)
    expect(cmd).not.toContain('.github.io')
  })
})
