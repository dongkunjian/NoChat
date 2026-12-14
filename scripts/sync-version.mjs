// 版本单一真源：package.json.version → public/version.json + src/core/update.ts VERSION
// 发布前运行：node scripts/sync-version.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const v = String(pkg.version || '').replace(/^v/, '')
if (!/^\d+\.\d+\.\d+/.test(v)) throw new Error('invalid package version: ' + v)

const vj = 'public/version.json'
const old = existsSync(vj) ? JSON.parse(readFileSync(vj, 'utf8').replace(/^\uFEFF/, '')) : {}
writeFileSync(vj, JSON.stringify({ ...old, version: v }, null, 2) + '\n')

const up = 'src/core/update.ts'
let s = readFileSync(up, 'utf8')
s = s.replace(/export const VERSION = '[^']*'/, `export const VERSION = '${v}'`)
writeFileSync(up, s)
console.log('version synced:', v)
