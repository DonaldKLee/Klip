/**
 * Start-up cleanup (docs/10-proactive-mode-lld.md, section 8.6): if KiroGo crashed or was
 * force-quit, remove what proactive mode could have left on disk, before anything starts.
 */

import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export function cleanProactiveLeftovers(dataDir: string): void {
  rmSync(join(dataDir, 'proactive-tmp'), { recursive: true, force: true })
  const spool = join(dataDir, 'signals')
  mkdirSync(spool, { recursive: true, mode: 0o700 })
  for (const f of readdirSync(spool)) rmSync(join(spool, f), { recursive: true, force: true })
}
