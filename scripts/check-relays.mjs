// 转话站真实可达性体检：WSS 握手 → 发 REQ → 等 EOSE/EVENT（模拟 NoChat 最小子集）
// 用法: node scripts/check-relays.mjs [--json]
import { readFileSync } from 'node:fs'

const pool = JSON.parse(readFileSync('public/relay-seed.json', 'utf8'))
const HAND_SHAKE_MS = 8000
const EOSE_MS = 6000

function probe(url) {
  return new Promise((resolve) => {
    const t0 = Date.now()
    const r = { url, ws: false, eose: false, ms: 0, err: '' }
    let ws
    const done = (err) => {
      r.ms = Date.now() - t0
      if (err && !r.err) r.err = err
      try { ws && ws.close() } catch {}
      clearTimeout(timer)
      resolve(r)
    }
    let timer = setTimeout(() => done(r.ws ? 'eose超时' : '握手超时'), HAND_SHAKE_MS + (EOSE_MS))
    try {
      ws = new WebSocket(url)
    } catch (e) { r.err = 'connect异常'; return done(r.err) }
    ws.onopen = () => {
      r.ws = true
      clearTimeout(timer)
      timer = setTimeout(() => done('eose超时'), EOSE_MS)
      // 只读探测：随便查一个不存在的 author，只要服务端回 EOSE 就算通
      try {
        ws.send(JSON.stringify(['REQ', 'probe-' + Math.random().toString(36).slice(2, 8), { kinds: [1], limit: 1 }]))
      } catch { done('send失败') }
    }
    ws.onmessage = (ev) => {
      try {
        const m = JSON.parse(ev.data)
        if (m[0] === 'EOSE' || m[0] === 'EVENT' || m[0] === 'CLOSED' || m[0] === 'NOTICE') {
          r.eose = m[0] === 'EOSE' || m[0] === 'EVENT'
          done('')
        }
      } catch {}
    }
    ws.onerror = () => done(r.ws ? '读错误' : '握手失败')
    ws.onclose = (ev) => done(r.ws ? (r.eose ? '' : '关闭:' + (ev.code || '')) : '握手失败')
  })
}

const results = []
for (const url of pool.urls) {
  process.stdout.write('.')
  results.push(await probe(url))
}
process.stdout.write('\n')

const ok = results.filter(r => r.ws && r.eose)
const half = results.filter(r => r.ws && !r.eose)
const dead = results.filter(r => !r.ws)
console.log(`\n=== 体检结果 ${new Date().toLocaleString('zh-CN')} ===`)
console.log(`全通(握手+回帧) ${ok.length}/${results.length}`)
for (const r of results.sort((a, b) => (b.ws && b.eose) - (a.ws && a.eose) || a.ms - b.ms)) {
  const tag = r.ws && r.eose ? '通  ' : r.ws ? '半通' : '不通'
  console.log(`${tag} ${String(r.ms).padStart(5)}ms  ${r.url}${r.err ? '  (' + r.err + ')' : ''}`)
}
if (process.argv.includes('--json')) {
  const { writeFileSync } = await import('node:fs')
  writeFileSync('scripts/relay-check-result.json', JSON.stringify({ at: new Date().toISOString(), results }, null, 2))
  console.log('\n已写入 scripts/relay-check-result.json')
}
