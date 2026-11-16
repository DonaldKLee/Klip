import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { INITIAL_GHOST } from './ghost-state'
import type { AppSnapshot, ChatMessage, SessionView } from './ipc'
import { project, recentMessages } from './project'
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
    skills: { on: true, byAgent: { kiro: [{ name: 'pdf', description: 'Reads PDFs' }] } },
    proactive: { settings: { on: true }, nudge: null, cue: null, mood: null, details: null, focus: null, shownToday: 1, dailyCap: 3, offRecord: { a: [] }, recipes: [{}], recent: [{}], learned: [{}], cards: [{}] },
    shortcuts: { quickBar: 'Alt+Space' },
    displays: [{ x: 0, y: 0, width: 1, height: 1 }],
    ambient: { allowed: false, level: 'off' },
  }) as unknown as AppSnapshot

describe('projecting the snapshot for a window', () => {
  it('gives the panel the selected agent untouched, and every other agent its current turn', () => {
    fc.assert(
      fc.property(fc.array(message, { maxLength: 40 }), fc.array(message, { maxLength: 40 }), (mine, theirs) => {
        const s = snapshot([session('a', mine), session('b', theirs, { approval: { id: 'q' } as never })], 'a')
        const p = project(s, 'panel')
        expect(p.sessions[0]).toBe(s.sessions[0])
        expect(p.sessions[1]!.messages).toEqual(recentMessages(theirs))
        // Never drops an approval, and nothing else about the other agent changes.
        expect(p.sessions[1]!.approval).toEqual({ id: 'q' })
        expect({ ...p.sessions[1], messages: [] }).toEqual({ ...s.sessions[1], messages: [] })
        expect({ ...p, sessions: [] }).toEqual({ ...s, sessions: [] })
      }),
    )
  })

  it('the panel projection only removes messages, and only from the agents not selected', () => {
    fc.assert(
      fc.property(fc.array(fc.array(message, { maxLength: 30 }), { minLength: 1, maxLength: 5 }), fc.nat(4), (lists, pick) => {
        const sessions = lists.map((m, i) => session(`s${i}`, m))
        const sel = sessions[pick % sessions.length]!.id
        const p = project(snapshot(sessions, sel), 'panel')
        p.sessions.forEach((x, i) => {
          const full = sessions[i]!.messages
          expect(full.slice(full.length - x.messages.length)).toEqual(x.messages)
          if (x.id === sel) expect(x.messages).toBe(full)
        })
      }),
    )
  })

  it('keeps for an overlay exactly what it says aloud', () => {
    fc.assert(
      fc.property(fc.array(message, { maxLength: 60 }), (msgs) => {
        const s = snapshot([session('a', msgs)])
        const p = project(s, 'overlay')
        expect(narration(p.sessions[0]!.messages)).toBe(narration(msgs))
        // Never more than the original, and never anything from before the user's last message.
        expect(p.sessions[0]!.messages.length).toBeLessThanOrEqual(msgs.length)
        expect(p.sessions[0]!.messages.slice(1).every((m) => m.role !== 'user')).toBe(true)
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
        // The quick bar's "/" menu keeps the skill list; the overlay has no composer and gets only the switch.
        expect(p.skills).toEqual(kind === 'quickbar' ? s.skills : { on: true, byAgent: {} })
      }),
    )
  })

  it('gives the quick bar messages only for the ghost it talks to and any that works or asks', () => {
    const m: ChatMessage[] = [{ id: '1', role: 'ghost', text: 'hi', at: 1 }]
    const s = snapshot([session('sel', m), session('idle', m), session('busy', m, { taskRunning: true }), session('asking', m, { approval: {} as never })], 'sel')
    const p = project(s, 'quickbar')
    expect(p.sessions.map((x) => [x.id, x.messages.length])).toEqual([['sel', 1], ['idle', 0], ['busy', 1], ['asking', 1]])
  })

  it('cuts at the user’s last message', () => {
    const msgs: ChatMessage[] = ['user', 'ghost', 'ghost', 'user', 'ghost', 'system'].map((role, i) => ({ id: String(i), role: role as ChatMessage['role'], text: role, at: i }))
    expect(recentMessages(msgs).map((m) => m.id)).toEqual(['3', '4', '5'])
    expect(recentMessages([])).toEqual([])
    expect(recentMessages(msgs.slice(1, 3)).map((m) => m.id)).toEqual(['1', '2'])
  })
})
