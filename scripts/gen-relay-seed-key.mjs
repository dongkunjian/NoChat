// 一次性工具：生成转话站种子签名密钥对 + 签发 relay-seed.json
// 用法: node scripts/gen-relay-seed-key.mjs
// 私钥只落到仓库外的密钥目录，绝不进 git。
import { randomBytes } from 'node:crypto'
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs'
import { ed25519 } from '../node_modules/@noble/curves/ed25519.js'

const REPO = process.cwd()
const SECRET_DIR = 'F:\\AI智能体团队\\secrets'
const SECRET_FILE = SECRET_DIR + '\\relay-seed-key.json'

const pool = JSON.parse(readFileSync(REPO + '/scripts/relay-seed.json', 'utf8'))
const urls = pool.presets.map(p => p[0]).filter(u => !u.includes('.example'))

// 1) 密钥：已有则复用，否则生成
let seedHex, pubHex
if (existsSync(SECRET_FILE)) {
  const k = JSON.parse(readFileSync(SECRET_FILE, 'utf8'))
  seedHex = k.seed; pubHex = k.pub
  console.log('复用已有密钥，pub=' + pubHex)
} else {
  const seed = randomBytes(32)
  seedHex = Buffer.from(seed).toString('hex')
  pubHex = Buffer.from(ed25519.getPublicKey(seed)).toString('hex')
  if (!existsSync(SECRET_DIR)) mkdirSync(SECRET_DIR, { recursive: true })
  writeFileSync(SECRET_FILE, JSON.stringify({
    pub: pubHex, seed: seedHex,
    note: 'NoChat 转话站种子签名私钥(32B hex)。只在此目录保存，绝不提交进任何仓库。用于签发 relay-seed.json。',
    createdAt: new Date().toISOString()
  }, null, 2), 'utf8')
  console.log('已生成新密钥，私钥写入 ' + SECRET_FILE)
}

// 2) 规范串 = JSON.stringify([v, urls, ts])，与 src/core/relay-seed.ts seedCanonical 一致
const ts = Date.now()
const canonical = JSON.stringify([1, urls, ts])
const sig = Buffer.from(ed25519.sign(new TextEncoder().encode(canonical), Buffer.from(seedHex, 'hex'))).toString('hex')

const seedFile = { v: 1, urls, ts, sig }
const json = JSON.stringify(seedFile, null, 2) + '\n'
// 同源可访问位置（public/ 会被原样拷进 dist）+ 脚本目录留档
writeFileSync(REPO + '/public/relay-seed.json', json, 'utf8')
writeFileSync(REPO + '/scripts/relay-seed.signed.json', json, 'utf8')

// 3) 回填公钥到源码常量
const srcPath = REPO + '/src/core/relay-seed.ts'
let src = readFileSync(srcPath, 'utf8')
src = src.replace(/export const RELAY_SEED_PUBKEY = '[0-9a-f]*'/, "export const RELAY_SEED_PUBKEY = '" + pubHex + "'")
writeFileSync(srcPath, src, 'utf8')

console.log('urls=' + urls.length + ' ts=' + ts)
console.log('sig=' + sig.slice(0, 24) + '…')
console.log('pubkey 已回填 relay-seed.ts')
