#!/usr/bin/env node
// Download the pinned `uv` for the packaged app (build/uv.json), check its SHA-256, and unpack the
// binary to build/bin/uv, which electron-builder copies to Resources/bin. A changed or corrupt
// download fails the build. Needs only Node and the system `tar`; run by `npm run dist`.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pin = JSON.parse(readFileSync(join(root, 'build/uv.json'), 'utf8'))
const out = join(root, 'build/bin/uv')
const stamp = join(root, 'build/bin/uv.version')

if (existsSync(out) && existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === `${pin.version} ${pin.arm64.sha256}`) {
  console.log(`uv ${pin.version} already in build/bin`)
  process.exit(0)
}

const res = await fetch(pin.arm64.url, { redirect: 'follow' })
if (!res.ok) throw new Error(`uv download failed: ${res.status} ${res.statusText}`)
const data = Buffer.from(await res.arrayBuffer())
const got = createHash('sha256').update(data).digest('hex')
if (got !== pin.arm64.sha256) throw new Error(`uv download does not match the pinned checksum.\n  expected ${pin.arm64.sha256}\n  got      ${got}`)

const tmp = mkdtempSync(join(tmpdir(), 'klip-uv-'))
try {
  const tgz = join(tmp, 'uv.tar.gz')
  writeFileSync(tgz, data)
  execFileSync('tar', ['-xzf', tgz, '-C', tmp, '--strip-components=1'])
  mkdirSync(dirname(out), { recursive: true })
  renameSync(join(tmp, 'uv'), out)
  chmodSync(out, 0o755)
  writeFileSync(stamp, `${pin.version} ${pin.arm64.sha256}\n`)
  console.log(`uv ${pin.version} ready at build/bin/uv`)
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
