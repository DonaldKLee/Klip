import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Backend } from '../backends/types'
import { AgentHooks, addHooks, commandFor, hasHooks, removeHooks } from './hooks'
import { OffRecordChats } from './off-record'
import { SignalWatcher } from './signals'
import { StepRunner, type StepEffects } from './steps'

let dir = ''
const temp = () => (dir = mkdtempSync(join(tmpdir(), 'kirogo-parts-')))
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = ''
})

const SCRIPT = '/Users/katie/Library/Application Support/KiroGo/bin/kirogo-signal'
// The user's own Codex hooks, as recorded from a real ~/.codex/hooks.json.
const CODEX_FILE = { hooks: { PostToolUse: [{ matcher: 'Edit|Write|apply_patch', hooks: [{ type: 'command', command: 'node check.mjs', timeout: 5 }] }], Stop: [{ hooks: [{ type: 'command', command: 'node deep.mjs', timeout: 30 }] }] } }

describe('agent hooks', () => {
  it('adds entries after the user’s own and removes only its own', () => {
    const added = addHooks(structuredClone(CODEX_FILE), 'codex', SCRIPT)
    const stop = (added.hooks as Record<string, unknown[]>).Stop!
    expect(stop[0]).toEqual(CODEX_FILE.hooks.Stop[0])
    expect(JSON.stringify(stop[1])).toContain(commandFor(SCRIPT, 'codex', 'stop'))
    expect(hasHooks(added, SCRIPT)).toBe(true)
    expect(removeHooks(added, SCRIPT)).toEqual(CODEX_FILE)
  })

  it('adding twice leaves one set, and an empty file round-trips to empty', () => {
    const twice = addHooks(addHooks({}, 'claude', SCRIPT), 'claude', SCRIPT)
    expect((twice.hooks as Record<string, unknown[]>).Stop).toHaveLength(1)
    expect(removeHooks(twice, SCRIPT)).toEqual({})
  })

  it('quotes the script path, which has a space in it', () => {
    expect(commandFor(SCRIPT, 'claude', 'stop')).toBe(`'${SCRIPT}' claude stop`)
  })

  it('refuses invalid JSON, backs up, writes only on confirm, and refuses a file that changed meanwhile', () => {
    const home = temp()
    mkdirSync(join(home, '.claude'))
    const file = join(home, '.claude', 'settings.json')
    writeFileSync(file, '{ not json')
    const hooks = new AgentHooks(home, join(home, 'bin', 'kirogo-signal'))
    expect(hooks.prepare('claude')).toEqual({ error: expect.stringMatching(/isn’t valid JSON/) })

    writeFileSync(file, '{"model":"opus"}')
    const p = hooks.prepare('claude')
    if ('error' in p) throw new Error(p.error)
    expect(p.diff).toContain('+')
    expect(readFileSync(file, 'utf8')).toBe('{"model":"opus"}')
    expect(hooks.confirm(p.confirmId)).toEqual({ ok: true })
    expect(hooks.status('claude')).toBe('installed')
    expect(JSON.parse(readFileSync(file, 'utf8')).model).toBe('opus')
    expect(readdirSync(join(home, '.claude')).some((f) => f.startsWith('settings.json.kirogo-backup-'))).toBe(true)
    expect(existsSync(join(home, 'bin', 'kirogo-signal'))).toBe(true)

    const again = hooks.prepare('claude')
    if ('error' in again) throw new Error(again.error)
    writeFileSync(file, '{"model":"sonnet"}')
    expect(hooks.confirm(again.confirmId)).toEqual({ ok: false, error: expect.stringMatching(/changed/) })

    hooks.remove('claude')
    expect(hooks.status('claude')).toBe('absent')
  })
})

describe('signal watcher', () => {
  const signal = (o: Record<string, unknown>) => JSON.stringify({ v: 1, agent: 'claude', event: 'working', pid: 4242, at: Math.floor(Date.now() / 1000), ...o })

  it('reads and deletes every file, valid or not, and counts working sessions', () => {
    const spool = temp()
    const got: string[] = []
    const w = new SignalWatcher(spool, (s) => got.push(s.event), () => {})
    writeFileSync(join(spool, '.sig.a.json'), signal({}))
    writeFileSync(join(spool, '.sig.b.json'), '{"v":1,"agent":"claude","event":"stop","pid":1,"at":1,"extra":true}')
    writeFileSync(join(spool, '.sig.c'), 'still being written')
    w.drain()
    expect(got).toEqual(['working'])
    expect(readdirSync(spool)).toEqual(['.sig.c'])
    expect(w.working(Date.now())).toBe(1)
    writeFileSync(join(spool, '.sig.d.json'), signal({ event: 'session_end' }))
    w.drain()
    expect(w.working(Date.now())).toBe(0)
  })

  it('reads at most 60 a minute and deletes the rest unread', () => {
    const spool = temp()
    let n = 0
    const w = new SignalWatcher(spool, () => n++, () => {})
    for (let i = 0; i < 80; i++) writeFileSync(join(spool, `.sig.${i}.json`), signal({ pid: 100 + i }))
    w.drain()
    expect(n).toBe(60)
    expect(readdirSync(spool)).toEqual([])
  })

  it('wipe forgets sessions and empties the folder', () => {
    const spool = temp()
    const w = new SignalWatcher(spool, () => {}, () => {})
    writeFileSync(join(spool, '.sig.a.json'), signal({}))
    w.drain()
    writeFileSync(join(spool, '.sig.b.json'), signal({}))
    w.wipe()
    expect(w.working(Date.now())).toBe(0)
    expect(readdirSync(spool)).toEqual([])
  })
})

describe('step runner', () => {
  const fx = (over: Partial<StepEffects> = {}) => {
    const calls: unknown[][] = []
    const e: StepEffects = {
      openExternal: async (u) => void calls.push(['external', u]),
      openPath: async (p) => (calls.push(['path', p]), ''),
      execFile: async (f, a) => (calls.push(['exec', f, ...a]), 'Focus\nStretch\n'),
      realpath: (p) => p,
      homeDir: '/Users/katie',
      now: () => 0,
      ...over,
    }
    return { e, calls }
  }

  it('runs Shortcuts and apps with fixed binaries and argv, never a shell', async () => {
    const { e, calls } = fx()
    const r = new StepRunner(e)
    await r.run({ do: 'shortcut', name: 'Focus; rm -rf ~' })
    await r.run({ do: 'open', target: { kind: 'app', bundleId: 'com.figma.Desktop' } })
    expect(calls).toEqual([
      ['exec', '/usr/bin/shortcuts', 'run', 'Focus; rm -rf ~'],
      ['exec', '/usr/bin/open', '-b', 'com.figma.Desktop'],
    ])
    expect(await r.refreshShortcuts()).toEqual(['Focus', 'Stretch'])
  })

  it('refuses a file that links out of home or into ~/Library', async () => {
    const out = new StepRunner(fx({ realpath: () => '/etc/passwd' }).e)
    await expect(out.run({ do: 'open', target: { kind: 'file', path: '~/notes.txt' } })).rejects.toThrow(/links outside/)
    const lib = new StepRunner(fx({ realpath: () => '/Users/katie/Library/Keychains/x' }).e)
    await expect(lib.run({ do: 'open', target: { kind: 'file', path: '~/notes.txt' } })).rejects.toThrow(/links outside/)
  })

  it('opens an event link only if it is https', async () => {
    const { e, calls } = fx()
    const r = new StepRunner(e)
    await expect(r.run({ do: 'open', target: { kind: 'eventLink' } }, 'javascript:alert(1)')).rejects.toThrow(/no meeting link/)
    await r.run({ do: 'open', target: { kind: 'eventLink' } }, 'https://meet.google.com/abc-defg-hij')
    expect(calls).toEqual([['external', 'https://meet.google.com/abc-defg-hij']])
  })
})

describe('off-the-record chats', () => {
  it('wipe stops the agent CLI, drops messages and deletes the folder', () => {
    const root = temp()
    const ended: string[] = []
    const backend = { cancel: () => ended.push('cancel'), dispose: () => ended.push('dispose') } as unknown as Backend
    const chats = new OffRecordChats(root, () => backend)
    const e = chats.entry('h1', 'claude')
    chats.put('h1', { id: 'm1', role: 'user', text: 'secret', at: 1 })
    expect(existsSync(e.dir)).toBe(true)
    chats.wipe()
    expect(ended).toEqual(['cancel', 'dispose'])
    expect(existsSync(e.dir)).toBe(false)
    expect(chats.all()).toEqual({})
  })

  it('is only available for agent CLIs that can run without saving', () => {
    const chats = new OffRecordChats(temp(), () => ({}) as Backend)
    expect(chats.available('claude')).toBe(true)
    expect(chats.available('codex')).toBe(true)
    expect(chats.available('kiro')).toBe(false)
    expect(chats.available(null)).toBe(false)
  })
})
