import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { foldSyncLine, type PrepareProgress } from '@shared/setup-view'

describe('foldSyncLine on recorded uv output', () => {
  it('turns a recorded first run into python, then install with a determinate count, then start', () => {
    const lines = readFileSync(join(__dirname, '__fixtures__', 'uv-sync-first-run.txt'), 'utf8').split('\n')
    const seen: PrepareProgress[] = []
    let p: PrepareProgress | null = null
    for (const l of lines) {
      p = foldSyncLine(p, l)
      if (p) seen.push(p)
    }
    expect(seen[0]!.phase).toBe('python')
    expect(seen.some((x) => x.phase === 'install' && x.total === 5 && x.done === 3)).toBe(true)
    expect(p).toEqual({ phase: 'start', done: null, total: null })
  })
})
