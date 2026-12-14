#!/usr/bin/env node
/**
 * NoChat APK SHA-256 校验和工具（只读）。
 *
 * 用法：
 *   node scripts/apk-checksum.mjs <apk路径>
 *   node scripts/apk-checksum.mjs <apk路径> --json [输出路径]
 *
 * 只读取 APK，不修改 APK；不依赖任何第三方 npm 包。
 */
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'

const USAGE = `NoChat APK SHA-256 校验和工具

用法：
  node scripts/apk-checksum.mjs <apk路径> [--json [输出路径]]
  node scripts/apk-checksum.mjs --help

参数：
  <apk路径>       要校验的 APK 文件；脚本只读取，不修改 APK。
  --json [文件]   生成 JSON 校验和文件；不指定路径时写到 APK 同目录的 apk-checksum.json。
  --out <文件>    同 --json <文件>。
  -h, --help      显示本帮助。

输出：
  文件名、字节大小、人类可读大小、SHA-256。
  JSON 字段：file、sizeBytes、size、sha256、algorithm、generatedAt。

示例：
  node scripts/apk-checksum.mjs ./release/NoChat-v0.6.1-2-release.apk
  node scripts/apk-checksum.mjs ./release/NoChat-v0.6.1-2-release.apk --json
  node scripts/apk-checksum.mjs ./release/NoChat.apk --json ./release/apk-checksum.json
`

function parseArgs(argv) {
  const out = { apk: null, json: false, jsonPath: null, help: false }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]

    if (arg === '-h' || arg === '--help') {
      out.help = true
      continue
    }

    if (arg === '--json') {
      out.json = true
      const next = argv[i + 1]
      // 只在 APK 已确定时把下一个非选项参数当作 JSON 输出路径，避免
      // `--json apk路径` 这种顺序把 APK 误吞掉。
      if (out.apk && next && !next.startsWith('-')) {
        out.jsonPath = next
        i++
      }
      continue
    }

    if (arg.startsWith('--json=')) {
      out.json = true
      const value = arg.slice('--json='.length)
      if (value) out.jsonPath = value
      continue
    }

    if (arg === '--out') {
      const next = argv[++i]
      if (!next || next.startsWith('-')) throw new Error('--out 需要一个输出路径')
      out.json = true
      out.jsonPath = next
      continue
    }

    if (arg.startsWith('--out=')) {
      const value = arg.slice('--out='.length)
      if (!value) throw new Error('--out 需要一个输出路径')
      out.json = true
      out.jsonPath = value
      continue
    }

    if (arg.startsWith('-')) throw new Error(`未知参数：${arg}`)
    if (out.apk) throw new Error(`只能指定一个 APK，多余参数：${arg}`)
    out.apk = arg
  }

  return out
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '未知'
  if (bytes < 1024) return `${bytes} B`

  const units = ['KiB', 'MiB', 'GiB', 'TiB']
  let value = bytes
  let unit = 'B'
  for (const nextUnit of units) {
    value /= 1024
    unit = nextUnit
    if (value < 1024) break
  }
  return `${value.toFixed(2)} ${unit}`
}

function sha256File(filePath) {
  return new Promise((resolvePromise, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)

    stream.on('error', reject)
    stream.on('data', chunk => hash.update(chunk))
    stream.on('end', () => resolvePromise(hash.digest('hex')))
  })
}

async function main() {
  let args
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (err) {
    console.error(`错误：${err.message}\n`)
    console.log(USAGE)
    process.exitCode = 2
    return
  }

  if (args.help || !args.apk) {
    console.log(USAGE)
    return
  }

  const apkPath = resolve(args.apk)
  let info
  try {
    info = await stat(apkPath)
  } catch {
    throw new Error(`找不到文件：${apkPath}`)
  }
  if (!info.isFile()) throw new Error(`不是文件：${apkPath}`)

  const sha256 = await sha256File(apkPath)
  const record = {
    file: basename(apkPath),
    sizeBytes: info.size,
    size: formatBytes(info.size),
    sha256,
    algorithm: 'SHA-256',
    generatedAt: new Date().toISOString()
  }

  console.log(`文件：${record.file}`)
  console.log(`大小：${record.sizeBytes} 字节（${record.size}）`)
  console.log(`SHA256：${record.sha256}`)

  if (args.json) {
    const outPath = resolve(args.jsonPath ?? join(dirname(apkPath), 'apk-checksum.json'))
    if (outPath === apkPath) throw new Error('JSON 输出路径不能是 APK 本身')
    await writeFile(outPath, JSON.stringify(record, null, 2) + '\n', 'utf8')
    console.log(`JSON：${outPath}`)
  }
}

main().catch(err => {
  console.error(`错误：${err.message}`)
  process.exitCode = 1
})