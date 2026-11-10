import { describe, expect, it } from 'vitest'
import { CLI_HELP } from './cli-help'
import { BACKEND_IDS } from './ipc'

describe('first-run CLI help', () => {
  it('covers every agent CLI, with an https install page and a plain sign-in command', () => {
    expect(Object.keys(CLI_HELP).sort()).toEqual([...BACKEND_IDS].sort())
    for (const id of BACKEND_IDS) {
      const h = CLI_HELP[id]
      expect(new URL(h.installUrl).protocol).toBe('https:')
      // One command with no shell syntax, safe to paste into Terminal.
      expect(h.signIn).toMatch(/^[a-z][a-z-]*( [a-z]+)*$/)
    }
  })
})
