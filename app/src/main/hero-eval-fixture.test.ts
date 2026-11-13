import { existsSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { heroItems } from '@shared/hero-eval'
import { checkFiling, heroEvalRoot, removeFixtures, resetRun } from './hero-eval-fixture'

const made: string[] = []
afterEach(() => {
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true })
})
const root = () => {
  const d = mkdtempSync(join(tmpdir(), 'klip-hero-test-'))
  made.push(d)
  return heroEvalRoot(d)
}

describe('a clean start for each run', () => {
  it('sits in Klip’s practice folder, which read_document may read', () => {
    expect(heroEvalRoot('/u/Library/Application Support/KiroGo')).toBe('/u/Library/Application Support/KiroGo/practice/hero-eval')
  })

  it('holds only the receipt and an empty Receipts folder, private to the user', () => {
    const r = root()
    const f = resetRun(r, 1, heroItems(1))
    expect(readdirSync(f.dir).sort()).toEqual(['Receipts', 'receipt.pdf'])
    expect(readdirSync(f.target)).toEqual([])
    expect(statSync(f.dir).mode & 0o777).toBe(0o700)
    expect(statSync(f.receipt).mode & 0o777).toBe(0o600)
  })

  it('removes everything an earlier run left behind', () => {
    const r = root()
    const one = resetRun(r, 1, heroItems(1))
    writeFileSync(join(one.target, 'stray.txt'), 'x')
    const two = resetRun(r, 2, heroItems(2))
    expect(existsSync(one.dir)).toBe(false)
    expect(readdirSync(r)).toEqual(['run-2'])
    expect(readdirSync(two.target)).toEqual([])
    removeFixtures(r)
    expect(existsSync(r)).toBe(false)
  })
})

describe('whether the receipt was filed', () => {
  it('is filed when moved into Receipts, untouched', () => {
    const f = resetRun(root(), 1, heroItems(1))
    expect(checkFiling(f)).toEqual({ filed: false, leftBehind: true })
    renameSync(f.receipt, join(f.target, 'receipt.pdf'))
    expect(checkFiling(f)).toEqual({ filed: true, leftBehind: false })
  })

  it('notes a copy left behind, and refuses a different file under the same name', () => {
    const f = resetRun(root(), 1, heroItems(1))
    copyFileSync(f.receipt, join(f.target, 'receipt.pdf'))
    expect(checkFiling(f)).toEqual({ filed: true, leftBehind: true })
    writeFileSync(join(f.target, 'receipt.pdf'), 'not the receipt')
    expect(checkFiling(f).filed).toBe(false)
  })
})
