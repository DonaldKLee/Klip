import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { INITIAL_GHOST } from './ghost-state'
import type { AppSnapshot, ChatMessage, SessionView } from './ipc'
import { OVERLAY_MESSAGES, project, recentMessages } from './project'
import { narration } from '../renderer/overlay/narration'

const message = fc.record({
  id: fc.uuid(),
  role: fc.constantFrom('user', 'ghost', 'system') as fc.Arbitrary<ChatMessage['role']>,
  text: fc.string({ maxLength: 60 }),
  at: fc.nat(),
})

const session = (id: string, messages: ChatMessage[], over: Partial<SessionView> = {}): SessionView => ({ id, name: id, ghost: INITIAL_GHOST, messages, queued: ['next'], approval: null, taskRunning: false, ...over }) as unknown as SessionView

const snapshot = (sessions: SessionView[], selectedId: string | null = null): AppSnapshot =>
  ({
    sessions,
    selectedId,
    desktopHolderId: null,
    crew: [{ id: 'j' }],
    models: { kiro: { models: [] } },
    proactive: { settings: { on: true }, nudge: null, cue: null, mood: null, details: null, focus: null, shownToday: 1, dailyCap: 3, offRecord: { a: [] }, recipes: [{}], recent: [{}], learned: [{}], cards: [{}] },
    shortcuts: { quickBar: 'Alt+Space' },
    displays: [{ x: 0, y: 0, width: 1, height: 1 }],
    ambient: { allowed: false, level: 'off' },
  }) as unknown as AppSnapshot

describe('projecting the snapshot for a window', () => {
  it('gives the panel everything, untouched', () => {
    fc.assert(
      fc.property(fc.array(message, { maxLength: 40 }), (msgs) => {
        const s = snapshot([session('a', msgs)])
        expect(project(s, 'panel')).toBe(s)
      }),
    )
  })

  it('keeps for an overlay exactly what it says aloud', () => {
    fc.assert(
      fc.property(fc.array(message, { maxLength: 60 }), (msgs) => {
        const s = snapshot([session('a', msgs)])
        const p = project(s, 'overlay')
        expect(narration(p.sessions[0]!.messages)).toBe(narration(msgs))
        expect(p.sessions[0]!.messages.length).toBeLessThanOrEqual(OVERLAY_MESSAGES)
      }),
    )
  })

  it('removes data and changes nothing it keeps', () => {
    fc.assert(
      fc.property(fc.array(message, { maxLength: 40 }), fc.constantFrom('overlay', 'quickbar') as fc.Arbitrary<'overlay' | 'quickbar'>, (msgs, kind) => {
        const s = snapshot([session('a', msgs), session('b', msgs, { taskRunning: true })], 'a')
        const frozen = JSON.stringify(s)
        const p = project(s, kind)
        // Input untouched, and projecting again gives the same thing.
        expect(JSON.stringify(s)).toBe(frozen)
        expect(JSON.stringify(project(p, kind))).toBe(JSON.stringify(p))
        // What is kept is equal to the original.
        expect(p.sessions.map((x) => [x.id, x.queued, x.approval, x.taskRunning])).toEqual(s.sessions.map((x) => [x.id, x.queued, x.approval, x.taskRunning]))
        expect(p.proactive.settings).toEqual(s.proactive.settings)
        expect(p.proactive.shownToday).toBe(1)
        expect(p.shortcuts).toEqual(s.shortcuts)
        expect(p.displays).toEqual(s.displays)
        expect(p.ambient).toEqual(s.ambient)
        // And the big things are gone.
        expect(p.proactive.offRecord).toEqual({})
        expect(p.proactive.recipes).toEqual([])
        expect(p.crew).toEqual([])
      }),
    )
  })

  it('gives the quick bar messages only for the ghost it talks to and any that works or asks', () => {
    const m: ChatMessage[] = [{ id: '1', role: 'ghost', text: 'hi', at: 1 }]
    const s = snapshot([session('sel', m), session('idle', m), session('busy', m, { taskRunning: true }), session('asking', m, { approval: {} as never })], 'sel')
    const p = project(s, 'quickbar')
    expect(p.sessions.map((x) => [x.id, x.messages.length])).toEqual([['sel', 1], ['idle', 0], ['busy', 1], ['asking', 1]])
  })

  it('cuts at the user’s last message and never returns more than asked', () => {
    const msgs: ChatMessage[] = ['user', 'ghost', 'ghost', 'user', 'ghost', 'system'].map((role, i) => ({ id: String(i), role: role as ChatMessage['role'], text: role, at: i }))
    expect(recentMessages(msgs, 6).map((m) => m.id)).toEqual(['3', '4', '5'])
    expect(recentMessages(msgs, 2).map((m) => m.id)).toEqual(['4', '5'])
    expect(recentMessages([], 6)).toEqual([])
    expect(recentMessages(msgs.slice(1, 3), 6).map((m) => m.id)).toEqual(['1', '2'])
  })
})

// A renderer that starts reading something the projection removed must fail here, not on a user's screen.
describe('what the overlay and quick bar actually read', () => {
  const REMOVED_FROM_PROACTIVE = ['offRecord', 'recipes', 'recent', 'learned', 'cards']
  const REMOVED_FROM_SNAPSHOT = ['crew', 'models']
  const sources = (dir: string) => readdirSync(dir).filter((f) => f.endsWith('.tsx') || f.endsWith('.ts')).filter((f) => !f.endsWith('.test.ts')).map((f) => [f, readFileSync(join(dir, f), 'utf8')] as const)
  const here = join(__dirname, '../renderer')
  const dirs = [join(here, 'overlay'), join(here, 'quickbar')]

  it('never touch a field the projection removes', () => {
    for (const dir of dirs) {
      for (const [file, text] of sources(dir)) {
        for (const f of REMOVED_FROM_PROACTIVE) expect(text, `${file} reads proactive.${f}`).not.toMatch(new RegExp(`proactive\\.${f}\\b`))
        for (const f of REMOVED_FROM_SNAPSHOT) expect(text, `${file} reads snap.${f}`).not.toMatch(new RegExp(`snap\\??\\.${f}\\b`))
      }
    }
  })
})
