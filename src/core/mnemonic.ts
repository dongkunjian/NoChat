// BIP39 风格助记词：把身份种子编码成人能抄写/念出的单词。
// 使用内置的 256 词精简表（8 bit/词）。12 词 = 96 bit 熵，足够熟人小圈子身份。
// 注意：这是"恢复码"的显示形式，背后是完整身份种子，不是弱密码。

const WORDS = [
  'ability','about','above','absent','absorb','abstract','absurd','abuse','access','accident','account','accuse',
  'achieve','acid','acoustic','acquire','across','act','action','actor','actress','actual','adapt','add',
  'addict','address','adjust','admit','adult','advance','advice','aerobic','affair','afford','afraid','again',
  'age','agent','agree','ahead','aim','air','airport','aisle','alarm','album','alcohol','alert',
  'alien','all','alley','allow','almost','alone','alpha','already','also','alter','always','amateur',
  'amazing','among','amount','amused','analyst','anchor','ancient','anger','angle','angry','animal','ankle',
  'announce','annual','another','answer','antenna','antique','anxiety','any','apart','apology','appear','apple',
  'approve','april','arch','arctic','area','arena','argue','arm','armed','armor','army','around',
  'arrange','arrest','arrive','arrow','art','artefact','artist','artwork','ask','aspect','assault','asset',
  'assist','assume','asthma','athlete','atom','attack','attend','attitude','attract','auction','audit','august',
  'aunt','author','auto','autumn','average','avocado','avoid','awake','aware','away','awesome','awful',
  'awkward','axis','baby','bachelor','bacon','badge','bag','balance','balcony','ball','bamboo','banana',
  'banner','bar','barely','bargain','barrel','base','basic','basket','battle','beach','bean','beauty',
  'because','become','beef','before','begin','behave','behind','believe','below','belt','bench','benefit',
  'best','betray','better','between','beyond','bicycle','bid','bike','bind','biology','bird','birth',
  'bitter','black','blade','blame','blanket','blast','bleak','bless','blind','blood','blossom','blouse',
  'blue','blur','blush','board','boat','body','boil','bomb','bone','bonus','book','boost',
  'border','boring','borrow','boss','bottom','bounce','box','boy','bracket','brain','branch','brand',
  'brass','brave','bread','breeze','brick','bridge','brief','bright','bring','brisk','broccoli','broken',
  'bronze','broom','brother','brown','brush','bubble','buddy','budget','buffalo','build','bulb','bulk',
  'bullet','bundle','bunker','burden','burger','burst','bus','business','busy','butter','buyer','buzz',
  'cabbage','cabin','cable','cactus','cage','cake','call','calm','camera','camp','can','canal',
  'cancel','candy','cannon','canoe','canvas','canyon','capable','capital','captain','car','carbon','card',
  'cargo','carpet','carry','cart','case','cash','casino','castle','casual','cat','catalog','catch',
  'category','cattle','caught','cause','caution','cave','ceiling','celery','cement','census','century','cereal',
  'certain','chair','chalk','champion','change','chaos','chapter','charge','chase','chat','cheap','check',
  'cheese','chef','cherry','chest','chicken','chief','child','chimney','choice','choose','chronic','chuckle',
  'chunk','churn','cigar','cinnamon','circle','citizen','city','civil','claim','clap','clarify','claw',
  'clay','clean','clerk','clever','click','cliff','climb','clinic','clip','clock','clog','close',
  'cloth','cloud','clown','cluster','clutch','coach','coast','coconut','code','coffee','coil','coin',
  'collect','color','column','combine','come','comfort','comic','command','comment','commit','common','company',
  'concert','conduct','confirm','congress','connect','consider','control','convince','cook','cool','copper','copy',
  'coral','core','corn','correct','cost','cotton','couch','country','couple','course','cousin','cover',
  'coyote','crack','cradle','craft','cram','crane','crash','crater','crawl','crazy','cream','credit'
]

export function bytesToPhrase(bytes: Uint8Array): string {
  if (bytes.length !== 12) throw new Error('recovery seed must be 12 bytes')
  return Array.from(bytes).map(b => WORDS[b]).join(' ')
}

export function phraseToBytes(phrase: string): Uint8Array {
  const parts = phrase.trim().split(/\s+/)
  if (parts.length !== 12) throw new Error('recovery phrase must be 12 words')
  const out = new Uint8Array(12)
  for (let i = 0; i < parts.length; i++) {
    const idx = WORDS.indexOf(parts[i].toLowerCase())
    if (idx < 0) throw new Error(`unknown recovery word: ${parts[i]}`)
    out[i] = idx
  }
  return out
}

export function randomSeed(): Uint8Array {
  const b = new Uint8Array(12)
  crypto.getRandomValues(b)
  return b
}
