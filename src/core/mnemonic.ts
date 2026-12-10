// 身份码词表（唯一真源）：nc-zh-256-v1
//
// 规格依据：docs/dev-spec/04-加密与安全规格.md
//   §2.2 熵口径（256 词 = 8 bit/词，12 词 = 96 bit，无校验位）
//   §2.6 S-2.6-1 词表严格 256、越界必须抛错（严禁 %256 / &255 静默别名）
//   §2.6 S-2.6-2 身份码文本带版本前缀 nc1，解析按版本分派
//
// 历史 bug（G01，2026-12-05 修）：旧表实际 408 条，bytesToPhrase 只用索引 0–255，
// 而 phraseToBytes 接受 0–407，写入 Uint8Array 时被 mod 256 别名 —— 同一身份
// 可对应 2^12 = 4096 种拼法，抄错一个词也能"恢复成功"，错误被静默掩盖。
// 现在：表=256、索引越界/表外词一律抛错，别名路径不存在。
//
// 铁律：这是唯一一张表。不按语言分表、不做翻译映射；换表 = 换身份码版本（nc2…）。

export const WORDLIST_ID = 'nc-zh-256-v1'
export const PHRASE_VERSION = 'nc1'
export const WORD_COUNT = 256

// 8 bit/词 × 12 词 = 96 bit 熵。
// 画布定稿里的 12 词样本（苹果 山河 路灯 MKSE 飞鸟 冬天 海岸 清晨 松果 BOAT 星河 归途）
// 全部在表内，可直接抄写恢复 —— 由 mnemonic-security.test.ts 逐词断言。
const WORDS = [
  '天空', '太阳', '月亮', '星星', '云朵', '雨滴', '雪花', '彩虹',
  '闪电', '雷声', '露水', '雾气', '晚霞', '朝阳', '极光', '潮汐',
  '波浪', '海风', '沙滩', '礁石', '岛屿', '山谷', '山峰', '河流',
  '湖泊', '瀑布', '森林', '草原', '沙漠', '岩石', '泥土', '泉水',
  '溪流', '冰川', '火山', '星空', '银河', '云海', '湿地', '峡谷',
  '松树', '柏树', '柳树', '枫叶', '竹林', '梅花', '兰花', '菊花',
  '荷花', '玫瑰', '牡丹', '向日葵', '蒲公英', '银杏', '榕树', '藤蔓',
  '苔藓', '蘑菇', '稻穗', '麦田', '果实', '种子', '花瓣', '树根',
  '枝头', '落叶', '幼苗', '林木', '花环', '青草', '果园', '菜园',
  '老虎', '狮子', '大象', '猴子', '熊猫', '狐狸', '兔子', '松鼠',
  '麋鹿', '野狼', '骏马', '骆驼', '鲸鱼', '海豚', '鲨鱼', '章鱼',
  '海星', '珊瑚', '贝壳', '蝴蝶', '蜜蜂', '蜻蜓', '萤火虫', '蚂蚁',
  '蜘蛛', '猫头鹰', '燕子', '白鸽', '孔雀', '天鹅', '企鹅', '青蛙',
  '乌龟', '蜥蜴', '山羊', '奶牛', '公鸡', '鸭子', '海马', '蜗牛',
  '台灯', '烛光', '灯笼', '镜子', '时钟', '沙漏', '钥匙', '锁头',
  '雨伞', '背包', '帽子', '围巾', '手套', '鞋子', '眼镜', '相机',
  '画笔', '铅笔', '墨水', '纸张', '书本', '书架', '信封', '邮票',
  '地图', '罗盘', '望远镜', '放大镜', '算盘', '剪刀', '锤子', '钉子',
  '绳索', '梯子', '台阶', '门牌', '窗台', '屋顶', '烟囱', '篱笆',
  '水井', '木桶', '陶罐', '瓷碗', '铜壶', '铁锅', '竹篮', '布匹',
  '丝线', '纽扣', '扫帚', '蜡烛', '米饭', '面条', '馒头', '饺子',
  '汤圆', '豆浆', '米粥', '面包', '蛋糕', '糖果', '蜂蜜', '牛奶',
  '咖啡', '清茶', '果汁', '橘子', '香蕉', '葡萄', '西瓜', '草莓',
  '樱桃', '桃子', '梨子', '柠檬', '菠萝', '石榴', '核桃', '花生',
  '瓜子', '杏仁', '豆腐', '海带', '黄昏', '深夜', '黎明', '正午',
  '春风', '夏雨', '秋叶', '冬雪', '归途', '旅途', '远方', '故乡',
  '城市', '村庄', '田野', '小路', '港口', '车站', '桥梁', '码头',
  '街角', '广场', '公园', '教室', '病房', '厨房', '书房', '阳台',
  '拥抱', '微笑', '挥手', '约定', '记忆', '秘密', '愿望', '勇气',
  '耐心', '好奇', '安静', '温柔', '团圆', '相逢', '告别', '重逢',
  '苹果', '山河', '路灯', '飞鸟', '冬天', '海岸', '清晨', '松果',
  '星河', 'MKSE', 'BOAT', '竹筏', '木屋', '石桥', '灯塔', '风筝'
] as const

// —— 构建期断言（模块加载即执行，表写错立刻炸，不会带病上线）——
if (WORDS.length !== WORD_COUNT) {
  throw new Error(`[mnemonic] ${WORDLIST_ID} 必须恰好 ${WORD_COUNT} 词，当前 ${WORDS.length} 词`)
}
{
  const seen = new Set<string>()
  // 小写去重：输入侧按小写查表（MKSE/BOAT 允许小写输入），若表里同时存在
  // 'boat' 与 'BOAT'，后者永远查不到 —— 这等于一个词静默消失，必须构建期炸掉。
  const seenLower = new Set<string>()
  for (const w of WORDS) {
    if (typeof w !== 'string' || !w || /\s/.test(w)) {
      throw new Error(`[mnemonic] ${WORDLIST_ID} 含非法词条：${JSON.stringify(w)}`)
    }
    if (seen.has(w)) throw new Error(`[mnemonic] ${WORDLIST_ID} 词条重复：${w}`)
    seen.add(w)
    const lower = w.toLowerCase()
    if (seenLower.has(lower)) {
      throw new Error(`[mnemonic] ${WORDLIST_ID} 词条大小写冲突：${w}（输入无法区分，会撞索引）`)
    }
    seenLower.add(lower)
  }
  if (seen.size !== WORD_COUNT || seenLower.size !== WORD_COUNT) {
    throw new Error(`[mnemonic] ${WORDLIST_ID} 去重后不是 ${WORD_COUNT} 个不同词`)
  }
}

/** 只读词表（测试与 UI 展示用；写入一律走本模块函数） */
export const WORDLIST: readonly string[] = WORDS

// 小写 → 索引。MKSE/BOAT 这类大写词条也能被用户以小写输入命中。
const INDEX = new Map<string, number>()
WORDS.forEach((w, i) => INDEX.set(w.toLowerCase(), i))

/** 词表版本 → 解码表。新增版本时在此登记，并在解析处显式分支。 */
const SUPPORTED_VERSIONS = new Set([PHRASE_VERSION])

export interface ParsedPhrase {
  version: string
  words: string[]
}

/** 规范化：全角空格/NBSP 转半角，折叠空白，去首尾。 */
function normalize(phrase: string): string {
  return String(phrase ?? '').replace(/[\u3000\u00a0]/g, ' ').replace(/\s+/g, ' ').trim()
}

/**
 * 解析身份码文本，按版本分派（G02）。
 * 接受两种写法：
 *   - "nc1 天空 太阳 …"（带版本前缀，复制/粘贴路径）
 *   - "天空 太阳 …"（裸 12 词，页面分词框/老调用方）
 * 未知前缀（如 nc2）直接抛错，不猜、不降级。
 */
export function parsePhrase(phrase: string): ParsedPhrase {
  const parts = normalize(phrase).split(' ').filter(Boolean)
  let version = PHRASE_VERSION
  let words = parts
  const maybeVersion = parts[0]?.toLowerCase()
  if (maybeVersion && /^nc\d+$/.test(maybeVersion)) {
    if (!SUPPORTED_VERSIONS.has(maybeVersion)) {
      throw new Error(`unsupported recovery phrase version: ${maybeVersion}（本版本只支持 ${PHRASE_VERSION}）`)
    }
    version = maybeVersion
    words = parts.slice(1)
  }
  if (words.length !== 12) {
    throw new Error(`recovery phrase must be 12 words（当前 ${words.length} 词）`)
  }
  return { version, words }
}

/** 身份码文本的版本号（未带前缀视为当前版本）。 */
export function phraseVersionOf(phrase: string): string {
  return parsePhrase(phrase).version
}

/**
 * 取词索引。表外词直接抛错 —— 绝不返回 -1 让调用方去取模。
 */
function wordIndex(word: string): number {
  const idx = INDEX.get(word.toLowerCase())
  if (idx === undefined) {
    throw new Error(`unknown recovery word: ${word}（词表 ${WORDLIST_ID}）`)
  }
  // 双保险：即便词表被误改成 >256 条，也绝不把越界索引塞进 Uint8Array（那会 mod 256 别名）。
  if (!Number.isInteger(idx) || idx < 0 || idx >= WORD_COUNT) {
    throw new Error(`recovery word index out of range: ${idx}（词表 ${WORDLIST_ID} 上限 ${WORD_COUNT}）`)
  }
  return idx
}

/** 种子(12B) → 裸 12 词（页面展示用，不带版本前缀）。 */
export function bytesToPhrase(bytes: Uint8Array): string {
  if (bytes.length !== 12) throw new Error('recovery seed must be 12 bytes')
  const words: string[] = []
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]
    if (!Number.isInteger(b) || b < 0 || b >= WORD_COUNT) {
      throw new Error(`recovery seed byte out of range: ${b}（词表 ${WORDLIST_ID} 上限 ${WORD_COUNT}）`)
    }
    words.push(WORDS[b])
  }
  return words.join(' ')
}

/** 种子(12B) → 带版本前缀的身份码文本（复制/粘贴、写纸用）。 */
export function formatPhrase(bytes: Uint8Array): string {
  return `${PHRASE_VERSION} ${bytesToPhrase(bytes)}`
}

/** 12 词（可带版本前缀）→ 种子(12B)。词表外词、词数不对、未知版本一律抛错。 */
export function phraseToBytes(phrase: string): Uint8Array {
  const { words } = parsePhrase(phrase)
  const out = new Uint8Array(12)
  for (let i = 0; i < words.length; i++) out[i] = wordIndex(words[i])
  return out
}

export function randomSeed(): Uint8Array {
  const b = new Uint8Array(12)
  crypto.getRandomValues(b)
  return b
}
