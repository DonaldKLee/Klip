import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

/** Finder/iCloud make "name 2.ext" copies. They go stale silently, so none may be tracked. */
describe('repo hygiene', () => {
  it('tracks no "name 2.ext" duplicate files', () => {
    let files: string[]
    try {
      files = execFileSync('git', ['ls-files'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).split('\n')
    } catch {
      return // not a git checkout (e.g. a source tarball): nothing to check
    }
    const dupes = files.filter((f) => / \d+\.[^/]+$/.test(f))
    expect(dupes).toEqual([])
  })
})
