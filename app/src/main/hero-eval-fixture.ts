/**
 * The hero-task eval's files on disk (docs/18-hero-eval.md): a clean run folder with the receipt PDF and
 * an empty Receipts folder, and the check afterwards that the receipt was filed. The folder sits under
 * Klip's practice folder, which read_document may read (ghost-hands core/document.py) and which is swept
 * at start-up. Node only, no Electron, so it is tested with temporary folders.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { HERO_RECEIPT, HERO_TARGET_FOLDER, type FilingCheck } from '@shared/hero-eval'
import { buildReceiptPdf, type PracticeItem } from '@shared/practice'
import { PRACTICE_FOLDER } from './practice'

export interface HeroFixture {
  run: number
  dir: string
  receipt: string
  target: string
  bytes: Uint8Array
}

export const heroEvalRoot = (userData: string): string => join(userData, PRACTICE_FOLDER, 'hero-eval')

/**
 * A clean start for run `run`: every earlier run's folder is removed, then a new private folder holds
 * only receipt.pdf and an empty Receipts folder. Nothing outside the eval root is touched.
 */
export function resetRun(root: string, run: number, items: readonly PracticeItem[]): HeroFixture {
  if (!Number.isInteger(run) || run < 1) throw new Error('run must be a whole number from 1')
  rmSync(root, { recursive: true, force: true })
  const dir = join(root, `run-${run}`)
  mkdirSync(join(dir, HERO_TARGET_FOLDER), { recursive: true, mode: 0o700 })
  const receipt = join(dir, HERO_RECEIPT)
  const bytes = buildReceiptPdf(items)
  writeFileSync(receipt, bytes, { mode: 0o600 })
  return { run, dir, receipt, target: join(dir, HERO_TARGET_FOLDER), bytes }
}

/** Whether the receipt was filed: Receipts holds the same bytes, and whether a copy was left behind. */
export function checkFiling(f: HeroFixture): FilingCheck {
  const filedPath = join(f.target, HERO_RECEIPT)
  let filed = false
  try {
    filed = Buffer.compare(readFileSync(filedPath), Buffer.from(f.bytes)) === 0
  } catch {
    filed = false
  }
  return { filed, leftBehind: existsSync(f.receipt) }
}

/** After the last run: the fixtures go, like the practice kit's. */
export function removeFixtures(root: string): void {
  rmSync(root, { recursive: true, force: true })
}
