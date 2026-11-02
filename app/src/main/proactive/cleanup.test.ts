import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { cleanProactiveLeftovers } from './cleanup'

let dir = ''
afterEach(() => rmSync(dir, { recursive: true, force: true }))

it('removes leftover off-the-record folders and spool files, and keeps everything else', () => {
  dir = mkdtempSync(join(tmpdir(), 'kirogo-clean-'))
  mkdirSync(join(dir, 'proactive-tmp', 'abc123'), { recursive: true })
  writeFileSync(join(dir, 'proactive-tmp', 'abc123', 'notes.txt'), 'left behind')
  mkdirSync(join(dir, 'signals'))
  writeFileSync(join(dir, 'signals', '1.json'), '{}')
  writeFileSync(join(dir, 'kirogo.db'), 'keep me')
  cleanProactiveLeftovers(dir)
  expect(existsSync(join(dir, 'proactive-tmp'))).toBe(false)
  expect(readdirSync(join(dir, 'signals'))).toEqual([])
  expect(existsSync(join(dir, 'kirogo.db'))).toBe(true)
})

it('works on a first launch with nothing there', () => {
  dir = mkdtempSync(join(tmpdir(), 'kirogo-clean-'))
  cleanProactiveLeftovers(dir)
  expect(readdirSync(join(dir, 'signals'))).toEqual([])
})
