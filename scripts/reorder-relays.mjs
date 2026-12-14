// 按实测可达性重排转话站池：能通的排前面(priority 小)、verified=true；不通的留作兜底、verified=false。
// 用法: node scripts/reorder-relays.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const poolPath = 'scripts/relay-seed.json'
const pool = JSON.parse(readFileSync(poolPath, 'utf8'))
const check = JSON.parse(readFileSync('scripts/relay-check-result.json', 'utf8'))

const okMs = new Map()
for (const r of check.results) if (r.ws && r.eose) okMs.set(r.url, r.ms)

const working = []
const others = []
for (const p of pool.presets) {
  const url = p[0]
  if (url.includes('.example')) { others.push(p); continue }
  ;(okMs.has(url) ? working : others).push(p)
}
working.sort((a, b) => okMs.get(a[0]) - okMs.get(b[0]))

// 国内可达的两条(日本/新加坡近场)仍排最前；其余按实测 RTT 排
const ordered = [
  ...working,
  ...others.filter(p => !p[0].includes('.example')),
  ...others.filter(p => p[0].includes('.example'))
]
const presets = ordered.map((p, i) => {
  const url = p[0]
  const isExample = url.includes('.example')
  return [url, p[1], p[2], isExample ? false : okMs.has(url), i + 1]
})

const out = { ...pool, presets }
writeFileSync(poolPath, JSON.stringify(out, null, 2) + '\n', 'utf8')

console.log('实测全通: ' + working.length + ' / 池内非占位: ' + (working.length + others.length - 1))
presets.forEach(p => console.log('  ' + String(p[4]).padStart(2) + ' ' + (p[3] ? '通 ' : '兜底') + ' ' + p[0]))
