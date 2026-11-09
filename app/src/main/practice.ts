/**
 * The practice kit on disk: a fresh private folder with the receipt PDF and the expense form,
 * made from invented data (shared/practice.ts), removed when the practice task ends and swept
 * at start-up if a crash left it.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildExpenseForm, buildReceiptPdf, practicePrompt } from '@shared/practice'

export interface PracticeKit {
  dir: string
  receipt: string
  form: string
  prompt: string
  /** Remove the folder. Safe to call twice. */
  dispose(): void
}

export const PRACTICE_FOLDER = 'practice'

export function createPracticeKit(base: string): PracticeKit {
  const root = join(base, PRACTICE_FOLDER)
  mkdirSync(root, { recursive: true, mode: 0o700 })
  const dir = mkdtempSync(join(root, 'kit-'))
  const receipt = join(dir, 'receipt.pdf')
  const form = join(dir, 'expense.html')
  writeFileSync(receipt, buildReceiptPdf(), { mode: 0o600 })
  writeFileSync(form, buildExpenseForm(), { mode: 0o600 })
  return {
    dir,
    receipt,
    form,
    prompt: practicePrompt(dir),
    dispose: () => rmSync(dir, { recursive: true, force: true }),
  }
}

/** A crash can leave a kit behind; this removes them all. */
export function sweepPracticeKits(base: string): void {
  rmSync(join(base, PRACTICE_FOLDER), { recursive: true, force: true })
}
