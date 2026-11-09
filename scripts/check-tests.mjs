#!/usr/bin/env node
// CI guard for the testing rules (.kiro/steering/testing.md):
//  1. every backend under app/src/main/backends has a test file beside it;
//  2. no test is focused (.only) or skipped (.skip, xit, xdescribe) by accident.
// An intentional skip goes in scripts/allowed-skips.txt, one "path:line" per line, with a reason after a space.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(fileURLToPath(import.meta.url), '..', '..')
const problems = []

// 1. A test file beside each backend (types.ts, events.ts and replay.ts are shared support).
const SUPPORT = new Set(['types.ts', 'events.ts', 'replay.ts'])
const backends = join(root, 'app/src/main/backends')
for (const f of readdirSync(backends)) {
  if (!f.endsWith('.ts') || f.endsWith('.test.ts') || SUPPORT.has(f)) continue
  if (!existsSync(join(backends, f.replace(/\.ts$/, '.test.ts')))) problems.push(`app/src/main/backends/${f} has no ${f.replace(/\.ts$/, '.test.ts')}`)
}

// 2. No focused or skipped tests.
const allowed = new Set(
  existsSync(join(root, 'scripts/allowed-skips.txt'))
    ? readFileSync(join(root, 'scripts/allowed-skips.txt'), 'utf8').split('\n').map((l) => l.trim().split(' ')[0]).filter(Boolean)
    : [],
)
const FOCUS = /\b(?:it|test|describe)\.(?:only|skip)\s*\(|\b(?:xit|xdescribe|fit|fdescribe)\s*\(/
const PY_SKIP = /@pytest\.mark\.(?:skip|xfail)\b|\bpytest\.skip\s*\(/

function walk(dir, visit) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.venv' || name === '__pycache__' || name === 'out' || name === 'dist') continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, visit)
    else visit(p)
  }
}

function scan(dir, test, re) {
  walk(dir, (p) => {
    if (!test(p)) return
    readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
      const key = `${relative(root, p)}:${i + 1}`
      if (re.test(line) && !allowed.has(key)) problems.push(`${key} focuses or skips a test`)
    })
  })
}
scan(join(root, 'app/src'), (p) => /\.test\.tsx?$/.test(p), FOCUS)
scan(join(root, 'ghost-hands/tests'), (p) => p.endsWith('.py'), PY_SKIP)

if (problems.length) {
  console.error(problems.map((p) => `✗ ${p}`).join('\n'))
  process.exit(1)
}
console.log('ok: every backend has a test file, and no test is focused or skipped')
