import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createPracticeKit, sweepPracticeKits } from './practice'

const made: string[] = []
afterEach(() => {
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true })
})
const base = () => {
  const d = mkdtempSync(join(tmpdir(), 'klip-practice-test-'))
  made.push(d)
  return d
}

describe('the practice kit on disk', () => {
  it('writes a private folder with the receipt and the form, and a prompt that names it', () => {
    const b = base()
    const kit = createPracticeKit(b)
    expect(kit.dir.startsWith(join(b, 'practice'))).toBe(true)
    expect(statSync(kit.dir).mode & 0o777).toBe(0o700)
    expect(readFileSync(kit.receipt).subarray(0, 8).toString()).toBe('%PDF-1.4')
    expect(readFileSync(kit.form, 'utf8')).toContain('Expense report')
    expect(statSync(kit.receipt).mode & 0o777).toBe(0o600)
    expect(kit.prompt).toContain(kit.dir)
  })

  it('gives each practice its own folder, and removes it on dispose, twice or not', () => {
    const b = base()
    const one = createPracticeKit(b)
    const two = createPracticeKit(b)
    expect(one.dir).not.toBe(two.dir)
    one.dispose()
    expect(existsSync(one.dir)).toBe(false)
    expect(existsSync(two.dir)).toBe(true)
    expect(() => one.dispose()).not.toThrow()
  })

  it('is swept at start-up if a crash left kits behind', () => {
    const b = base()
    const kit = createPracticeKit(b)
    sweepPracticeKits(b)
    expect(existsSync(kit.dir)).toBe(false)
    expect(() => sweepPracticeKits(b)).not.toThrow()
  })
})
