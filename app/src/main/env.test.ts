import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { childEnv, searchPath } from './env'

const home = homedir()

describe('searchPath', () => {
  const saved = process.env.PATH
  beforeEach(() => {
    process.env.PATH = '/usr/bin:/bin'
  })
  afterEach(() => {
    process.env.PATH = saved
  })

  it('keeps the current PATH and adds the usual install locations', () => {
    const dirs = searchPath().split(delimiter)
    // The process PATH is kept, in front.
    expect(dirs[0]).toBe('/usr/bin')
    expect(dirs).toContain('/opt/homebrew/bin')
    expect(dirs).toContain(join(home, '.local/bin'))
  })

  it('covers the per-version Node managers a Finder launch misses (audit 7.4)', () => {
    const dirs = searchPath().split(delimiter)
    expect(dirs).toContain(join(home, '.volta/bin'))
    expect(dirs).toContain(join(home, 'Library/pnpm'))
    expect(dirs).toContain(join(home, '.asdf/shims'))
    expect(dirs).toContain(join(home, '.local/share/mise/shims'))
  })

  it('has no duplicate entries', () => {
    const dirs = searchPath().split(delimiter)
    expect(new Set(dirs).size).toBe(dirs.length)
  })

  it('does not read the login shell under test (no hang on a slow rc)', () => {
    // VITEST is set during tests, so loginShellPath() short-circuits. If it ran, a 3 s spawn would
    // show up here; the call returns immediately.
    const start = Date.now()
    searchPath()
    expect(Date.now() - start).toBeLessThan(1000)
  })
})

describe('childEnv', () => {
  it('sets a usable PATH and strips ELECTRON_RUN_AS_NODE', () => {
    process.env.ELECTRON_RUN_AS_NODE = '1'
    const env = childEnv({ FOO: 'bar' })
    expect(env.PATH).toContain('/opt/homebrew/bin')
    expect(env.FOO).toBe('bar')
    expect(env.ELECTRON_RUN_AS_NODE).toBeUndefined()
    delete process.env.ELECTRON_RUN_AS_NODE
  })
})
