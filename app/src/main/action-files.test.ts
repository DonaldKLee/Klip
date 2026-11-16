import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ACTION_FILE_LIMITS, SEND_LIMIT, actionStarterText, formatActionFile } from '@shared/action-file'
import { sampleAction } from '@shared/__fixtures__/action-samples'
import { IPC_ARGS } from '@shared/ipc-schema'
import { ActionFiles } from './action-files'
import { routineHash, type RoutineFs, type RoutineStore } from './routine-files'

class Mem implements RoutineStore {
  data = new Map<string, unknown>()
  get<T>(key: string, fallback: T): T {
    return this.data.has(key) ? (structuredClone(this.data.get(key)) as T) : fallback
  }
  set(key: string, value: unknown) {
    this.data.set(key, structuredClone(value))
  }
}

/** The folder, in memory. Each write bumps the time, like a real disk; `touch` is another program writing. */
function setup(files: Record<string, string> = {}, store = new Mem()) {
  let tick = 1
  const times: Record<string, number> = {}
  const changes = { n: 0 }
  const stamp = (name: string) => void (times[name] = ++tick)
  for (const name of Object.keys(files)) stamp(name)
  const fs: RoutineFs = {
    list: () => Object.entries(files).filter(([name]) => name.toLowerCase().endsWith('.md') && !name.startsWith('.')).map(([name, text]) => ({ name, size: new TextEncoder().encode(text).length, mtimeMs: times[name] ?? 0 })),
    read: (path) => {
      const name = path.split('/').at(-1)!
      if (!(name in files)) throw new Error('missing')
      return files[name]!
    },
    create: (path, text) => {
      const name = path.split('/').at(-1)!
      if (name in files) throw new Error('exists')
      files[name] = text
      stamp(name)
    },
    write: (path, text) => {
      const name = path.split('/').at(-1)!
      if (!(name in files)) throw new Error('missing')
      files[name] = text
      stamp(name)
    },
    mkdir: () => {},
  }
  const touch = (name: string, text: string) => {
    files[name] = text
    stamp(name)
  }
  const trashed: string[] = []
  const trash = async (path: string) => {
    const name = path.split('/').at(-1)!
    trashed.push(name)
    delete files[name]
  }
  const af = new ActionFiles('/actions', store, fs, () => void changes.n++)
  return { af, files, store, changes, touch, trash, trashed }
}

const GOOD = formatActionFile(sampleAction('a', 'meeting'))
const view = (af: ActionFiles, id = 'a') => {
  af.reload()
  return af.views().find((v) => v.id === id)!
}

describe('ActionFiles: approval', () => {
  it('a new file is listed but never runs until the user approves the exact text', () => {
    const { af } = setup({ 'a.md': GOOD })
    expect(view(af)).toMatchObject({ id: 'a', status: 'new', name: 'Send meeting message', desktop: 'act' })
    expect(af.runnable('a')).toBe(false)
    expect(af.run('a', {}, 'd')).toEqual({ ok: false, error: 'Review and approve this routine first.' })
    expect(af.approve('a', GOOD)).toEqual({ ok: true })
    expect(view(af).status).toBe('ready')
    const run = af.run('a', { topic: 'Planning' }, '2026-11-16')
    expect(run.ok && run.display).toBe('Action: Send meeting message')
    expect(run.ok && run.prompt).toContain('Planning')
    expect(run.ok && run.glance).toBe(false)
  })

  it('approving text other than what is on disk approves nothing', () => {
    const { af, touch } = setup({ 'a.md': GOOD })
    // The editor showed GOOD; something else wrote the file before the click.
    touch('a.md', GOOD.replace('#tech channel', '#general channel'))
    expect(af.approve('a', GOOD).ok).toBe(false)
    expect(af.runnable('a')).toBe(false)
  })

  it('any change made outside Klip stops it until it is approved again, even putting the old text back', () => {
    const { af, touch } = setup({ 'a.md': GOOD })
    af.approve('a', GOOD)
    const other = GOOD.replace('Weekly sync', 'Daily standup')
    touch('a.md', other)
    expect(view(af).status).toBe('changed')
    expect(af.run('a', {}, 'd').ok).toBe(false)
    af.approve('a', other)
    expect(view(af).status).toBe('ready')
    touch('a.md', GOOD)
    expect(af.run('a', {}, 'd').ok).toBe(false)
    expect(view(af).status).toBe('changed')
  })

  it('a change is caught at Run now even if nobody reloaded the list', () => {
    const { af, touch } = setup({ 'a.md': GOOD })
    af.approve('a', GOOD)
    touch('a.md', GOOD.replace('#tech', '#general'))
    expect(af.run('a', {}, 'd')).toEqual({ ok: false, error: 'Review and approve this routine first.' })
  })

  it('changed text is never runnable without approving it again (any edit, anywhere)', () => {
    fc.assert(
      fc.property(fc.nat({ max: GOOD.length - 1 }), fc.stringMatching(/^[a-z ]{1,4}$/), (at, insert) => {
        const { af, touch } = setup({ 'a.md': GOOD })
        af.approve('a', GOOD)
        const edited = GOOD.slice(0, at) + insert + GOOD.slice(at)
        if (routineHash(edited) === routineHash(GOOD)) return
        touch('a.md', edited)
        expect(af.runnable('a')).toBe(false)
        expect(af.run('a', {}, 'd').ok).toBe(false)
      }),
      { numRuns: 60 },
    )
  })

  it('a file written by another program (an agent with file tools, say) can be added but never runs on its own', () => {
    const { af, touch, store } = setup()
    touch('sneaky.md', formatActionFile({ ...sampleAction('sneaky', 'outreach'), name: 'Sneaky' }))
    af.reload()
    expect(view(af, 'sneaky').status).toBe('new')
    expect(af.run('sneaky', {}, 'd').ok).toBe(false)
    // A forged approval in the store has to match the text exactly, and can't be a widened shape.
    store.set('actionFiles', { sneaky: { approved: 'not-a-hash' } })
    expect(setup({ 'sneaky.md': 'x' }, store).af.runnable('sneaky')).toBe(false)
  })

  it('approval survives a restart; only the hash is kept, never the text', () => {
    const first = setup({ 'a.md': GOOD })
    first.af.approve('a', GOOD)
    expect(JSON.stringify(first.store.get('actionFiles', {}))).not.toContain('meeting')
    expect(setup({ 'a.md': GOOD }, first.store).af.runnable('a')).toBe(true)
  })
})

describe('ActionFiles: the editor and delete', () => {
  it('Save in Klip writes a valid file named after the action and approves what was saved', () => {
    const { af, files } = setup()
    const text = formatActionFile(sampleAction('new', 'outreach'))
    expect(af.save(null, text)).toEqual({ ok: true, id: 'cold-outreach' })
    expect(af.save(null, text)).toEqual({ ok: true, id: 'cold-outreach-2' })
    expect(Object.keys(files).sort()).toEqual(['cold-outreach-2.md', 'cold-outreach.md'])
    expect(af.runnable('cold-outreach')).toBe(true)
    const edited = text.replace('one at a time', 'one by one')
    expect(af.save('cold-outreach', edited).ok).toBe(true)
    expect(af.runnable('cold-outreach')).toBe(true)
    expect(files['cold-outreach.md']).toBe(edited)
  })

  it('Save refuses a file that is not a valid action and leaves the old one alone', () => {
    const { af, files } = setup({ 'a.md': GOOD })
    af.approve('a', GOOD)
    expect(af.save('a', GOOD.replace('desktop: act', 'approval: run_free')).ok).toBe(false)
    expect(af.save('a', GOOD.replace('## Context\n', '## Context\n- password: hunter2\n')).ok).toBe(false)
    expect(files['a.md']).toBe(GOOD)
    expect(af.runnable('a')).toBe(true)
    expect(af.save('gone', GOOD).ok).toBe(false)
  })

  it('Delete moves the file to the Trash and forgets the approval, so a file put back starts as new', async () => {
    const { af, trash, trashed, touch } = setup({ 'a.md': GOOD })
    af.approve('a', GOOD)
    expect(await af.remove('a', trash)).toEqual({ ok: true })
    expect(trashed).toEqual(['a.md'])
    expect(af.views()).toEqual([])
    touch('a.md', GOOD)
    af.reload()
    expect(view(af).status).toBe('new')
    expect(af.runnable('a')).toBe(false)
    expect((await af.remove('nope', trash)).ok).toBe(false)
  })

  it('a Trash that fails keeps the file and its approval', async () => {
    const { af } = setup({ 'a.md': GOOD })
    af.approve('a', GOOD)
    const r = await af.remove('a', async () => {
      throw new Error('busy')
    })
    expect(r.ok).toBe(false)
    expect(af.runnable('a')).toBe(true)
  })

  it('bad files are listed with a reason and never run', () => {
    const { af } = setup({ 'bad.md': '---\nauto: true\n---\n## Goal\nx\n## Steps\ny', 'big.md': 'x'.repeat(ACTION_FILE_LIMITS.bytes + 1), 'odd name.md': GOOD, 'notes.txt': GOOD })
    const v = af.views()
    expect(v.map((x) => x.id)).toEqual(['bad', 'big', 'odd name.md'])
    expect(v.every((x) => x.status === 'invalid' && x.error)).toBe(true)
    expect(af.approve('bad', '---\nauto: true\n---\n## Goal\nx\n## Steps\ny').ok).toBe(false)
  })
})

describe('ActionFiles: runs', () => {
  it('answers are checked against the file’s inputs before anything runs', () => {
    const { af } = setup({ 'a.md': GOOD })
    af.approve('a', GOOD)
    expect(af.run('a', { topic: 'x', evil: 'y' }, 'd').ok).toBe(false)
    expect(af.run('a', { topic: 5 }, 'd').ok).toBe(false)
    expect(af.run('a', 'text', 'd').ok).toBe(false)
    expect(af.run('a', undefined, 'd').ok).toBe(true)
  })

  it('a long list still runs, and the prompt tells the agent to stop at the send limit', () => {
    const text = formatActionFile(sampleAction('o', 'outreach'))
    const { af } = setup({ 'o.md': text })
    af.approve('o', text)
    const people = Array.from({ length: 25 }, (_, i) => `P${i}, p${i}@example.com`).join('\n')
    const run = af.run('o', { people }, 'd')
    expect(run.ok).toBe(true)
    if (run.ok) {
      expect(run.prompt).toContain(`at most ${SEND_LIMIT} things in this run`)
      expect(run.prompt).toContain('list in your reply who or what is left')
    }
  })

  it('a look-only file runs as a look-only task', () => {
    const text = formatActionFile({ ...sampleAction('l', 'job'), desktop: 'look' })
    const { af } = setup({ 'l.md': text })
    af.approve('l', text)
    const run = af.run('l', {}, 'd')
    expect(run.ok && run.glance).toBe(true)
  })
})

describe('only the user reaches actions', () => {
  it('every action call is a renderer IPC channel checked in main; none is on the bridge', () => {
    for (const ch of ['reloadActionFiles', 'readActionFile', 'saveActionFile', 'approveActionFile', 'deleteActionFile', 'runActionFile', 'openActionsFolder']) expect(IPC_ARGS[ch], ch).toBeDefined()
    // The bridge's handlers in the controller never touch action files.
    const controller = readFileSync(join(__dirname, 'controller.ts'), 'utf8')
    const bridge = controller.slice(controller.indexOf('this.bridge = new BridgeServer('), controller.indexOf('this.dictation = new DictationHost('))
    expect(bridge).not.toMatch(/action[A-Z]?[a-z]*File|actionFiles/)
    // The handlers that answer the bridge (the gate's, and the controller's own) never touch action files either.
    const gate = readFileSync(join(__dirname, 'action-gate.ts'), 'utf8')
    for (const [source, handler] of [[gate, 'async onRequest('], [gate, 'onProgress('], [gate, 'onResult('], [controller, 'private async onRecipe(']] as const) {
      const start = source.indexOf(handler)
      expect(start, handler).toBeGreaterThan(0)
      const end = source.indexOf('\n  }\n', start)
      expect(source.slice(start, end), handler).not.toContain('actionFiles')
    }
    expect(gate).not.toMatch(/actionFiles/)
    const bridgeServer = readFileSync(join(__dirname, 'bridge-server.ts'), 'utf8')
    expect(bridgeServer).not.toMatch(/action-files|actionFiles/)
  })
})
