import { readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const DIR = join(__dirname, '../__fixtures__/backends')
const SHAPES: [string, RegExp][] = [
  ['an email address', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/],
  ['a home folder', /\/Users\/[A-Za-z0-9._-]+\//],
  // 32+ characters with at least one digit and one letter, so tool names don't count.
  ['a long token', /\b(?=[A-Za-z_-]*\d)(?=[0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}\b/],
  ['an API key', /\b(sk|pk|ghp|xox[bap])[-_][A-Za-z0-9-_]{10,}/],
]

describe('backend fixtures contain nothing personal', () => {
  for (const f of readdirSync(DIR).filter((n) => n.endsWith('.jsonl') || n.endsWith('.json'))) {
    it(f, () => {
      const text = readFileSync(join(DIR, f), 'utf8')
      expect(text).not.toContain(homedir())
      for (const [what, re] of SHAPES) expect(re.test(text), `${f} looks like it has ${what}`).toBe(false)
    })
  }
})
