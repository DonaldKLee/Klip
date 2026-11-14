import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { HABITS_KEY } from './service'
import { HABITS_PACT_VERSION } from './pact'
import { CHROME, DIR, GMAIL, MemoryStore, habitHarness, mondayAt } from './test-harness'

const turnOn = (h: ReturnType<typeof habitHarness>) => expect(h.habits.setOn(true).ok).toBe(true)

describe('habit service: fake clock (spec section 7)', () => {
  it('six Monday mornings make the habit sentence, and the seventh Monday brings the offer', () => {
    const h = habitHarness()
    turnOn(h)
    h.sixWeeks()
    const file = h.disk.read(`${DIR}/habits.md`)
    expect(file).toContain('You run "Weekly report" on Monday mornings, usually in Gmail. 6 runs, last Nov 9.')
    // A Tuesday morning in Gmail: the habit is Monday's.
    h.clock.now = new Date(2026, 10, 10, 9, 10).getTime()
    expect(h.offerInGmail()).toBeNull()
    // Monday in another app: not the habit's place.
    h.clock.now = mondayAt(6, 9, 10)
    h.habits.onSample({ bundleId: 'com.apple.Preview', name: 'Preview', site: null }, h.clock.now)
    expect(h.habits.offer(h.gate)).toBeNull()
    h.clock.now += 61_000
    const b = h.offerInGmail()
    expect(b).toMatchObject({ key: 'habit-weekly-report', text: 'It’s Monday morning and you’re in Gmail. Run Weekly report?', choices: ['Run now', 'Not now', 'Never here'], view: { kind: 'run', routineId: 'weekly-report', confidence: 1 } })
    expect(b!.view.whyLine).toBe('You ran this 6 times in Gmail, usually on Monday mornings, last on Nov 9 (confidence 100%).')
    h.habits.shown(b!.key)
    expect(h.calls.runRoutine).toEqual([])
    expect(h.habits.answer(b!.key, 'accept')).toEqual({ ok: true })
    expect(h.calls.runRoutine).toEqual(['weekly-report'])
    // The run itself is the controller's; the last one logged was a week ago, from the quick bar.
    expect(h.habits.lastRun('weekly-report')).toBe('Last run Nov 9 9:04 from the quick bar, in Gmail.')
    h.clock.now = mondayAt(6, 9, 30)
    h.runInGmail('t6')
    expect(h.habits.lastRun('weekly-report')).toBe('Last run today 9:30 by hand, in Gmail.')
  })

  it('in the afternoon, or after it already ran today, there is no offer', () => {
    const h = habitHarness()
    turnOn(h)
    h.sixWeeks()
    h.clock.now = mondayAt(6, 14, 0)
    expect(h.offerInGmail()).toBeNull()
    h.clock.now = mondayAt(6, 8, 0)
    h.runInGmail('today')
    h.clock.now = mondayAt(6, 10, 0)
    expect(h.offerInGmail()).toBeNull()
  })

  it('three soft nos back it off', () => {
    const h = habitHarness()
    turnOn(h)
    h.sixWeeks()
    for (const w of [6, 7, 8]) {
      h.clock.now = mondayAt(w, 9, 10)
      const b = h.offerInGmail()
      expect(b?.key).toBe('habit-weekly-report')
      h.habits.shown(b!.key)
      h.habits.answer(b!.key, 'later')
    }
    h.clock.now = mondayAt(9, 9, 10)
    expect(h.offerInGmail()).toBeNull()
  })

  it('offers that time out unseen back nothing off (D73)', () => {
    const h = habitHarness()
    turnOn(h)
    h.sixWeeks()
    for (const w of [6, 7, 8]) {
      h.clock.now = mondayAt(w, 9, 10)
      const b = h.offerInGmail()
      expect(b?.key).toBe('habit-weekly-report')
      h.habits.shown(b!.key)
      h.habits.answer(b!.key, 'ignored')
    }
    h.clock.now = mondayAt(9, 9, 10)
    expect(h.offerInGmail()?.key).toBe('habit-weekly-report')
  })

  it('Never here writes a Rules line, which blocks it; a quiet rule the user writes blocks it too', () => {
    const h = habitHarness()
    turnOn(h)
    h.sixWeeks()
    h.clock.now = mondayAt(6, 9, 10)
    const b = h.offerInGmail()!
    h.habits.shown(b.key)
    expect(h.habits.answer(b.key, 'never')).toEqual({ ok: true })
    expect(h.disk.read(`${DIR}/habits.md`)).toContain('- never suggest on: Gmail\n')
    h.clock.now = mondayAt(7, 9, 10)
    expect(h.offerInGmail()).toBeNull()

    const q = habitHarness()
    turnOn(q)
    q.sixWeeks()
    const r = q.habits.read()
    if (!r.ok) throw new Error(r.error)
    expect(q.habits.saveFile(r.text.replace('## What Klip noticed', '- quiet: mon before 12:00\n\n## What Klip noticed')).ok).toBe(true)
    q.clock.now = mondayAt(6, 9, 10)
    expect(q.offerInGmail()).toBeNull()
  })

  it('a deleted habit line is never offered again until Forget the forgotten', () => {
    const h = habitHarness()
    turnOn(h)
    h.sixWeeks()
    const r = h.habits.read()
    if (!r.ok) throw new Error(r.error)
    expect(h.habits.saveFile(r.text.replace(/- \[h-[0-9a-f]{4}\] You run[^\n]*\n/, '')).ok).toBe(true)
    h.clock.now = mondayAt(6, 9, 10)
    expect(h.offerInGmail()).toBeNull()
    expect(h.habits.forgetTheForgotten().ok).toBe(true)
    h.clock.now += 61_000
    expect(h.offerInGmail()?.key).toBe('habit-weekly-report')
  })

  it('a habits.md that does not parse stops offers and says which line', () => {
    const h = habitHarness()
    turnOn(h)
    h.sixWeeks()
    h.disk.files.set(`${DIR}/habits.md`, { text: '---\n---\n\n## Rules\n- always: yes\n', mode: 0o600 })
    h.clock.now = mondayAt(6, 9, 10)
    expect(h.offerInGmail()).toBeNull()
    expect(h.habits.state().fileError).toMatch(/Unknown rule “always”.*\(line 5\)/)
    expect(h.habits.saveFile('nope')).toEqual({ ok: false, error: expect.stringMatching(/header/), line: null })
  })

  it('Forget everything clears the log, habits.md and the tombstones within a second (HM-9)', () => {
    const h = habitHarness()
    turnOn(h)
    h.sixWeeks()
    h.store.set('habitTombstones', ['h-1234'])
    const t = performance.now()
    const r = h.habits.forgetEverything()
    expect(performance.now() - t).toBeLessThan(1000)
    expect(h.disk.under(DIR)).toEqual([])
    expect(r.state.counts).toEqual({ records: 0, runs: 0, offers: 0, habits: 0, tombstones: 0, badLines: 0 })
    expect(r.state.on).toBe(true)
    h.clock.now = mondayAt(6, 9, 10)
    expect(h.offerInGmail()).toBeNull()
    expect(h.habits.lastRun('weekly-report')).toBeNull()
  })

  it('Pause stops logging and offers', () => {
    const h = habitHarness()
    turnOn(h)
    h.sixWeeks()
    const before = h.habits.log.all().length
    h.paused.value = true
    h.clock.now = mondayAt(6, 9, 10)
    h.runInGmail('paused')
    expect(h.offerInGmail()).toBeNull()
    expect(h.habits.log.all().length).toBe(before)
    expect(h.habits.state().paused).toBe(true)
    h.paused.value = false
    h.clock.now = mondayAt(6, 11, 0)
    expect(h.offerInGmail()).not.toBeNull()
  })

  it('off means nothing is logged, nothing offered and no habits/ folder exists (HM-2)', () => {
    const h = habitHarness()
    h.sixWeeks()
    h.habits.onUserMessage('c1', 'make the weekly report please')
    h.habits.onCopyLoop({ from: { bundleId: 'com.apple.Preview', name: 'Preview' }, to: CHROME, rounds: 4 })
    h.clock.now = mondayAt(6, 9, 10)
    expect(h.offerInGmail()).toBeNull()
    expect(h.habits.read().ok).toBe(false)
    expect(h.habits.saveFile('---\n---\n').ok).toBe(false)
    h.habits.forgetTheForgotten()
    expect(h.disk.under(DIR)).toEqual([])
    expect(h.disk.written).toEqual([])
    expect(h.habits.state()).toMatchObject({ on: false, pactAccepted: false, lastUpdated: null })
  })

  it('turning off asks first, then wipes everything; a leftover folder goes at start while off', () => {
    const h = habitHarness()
    turnOn(h)
    h.sixWeeks()
    expect(h.habits.setOn(false)).toEqual({ ok: false, error: expect.stringMatching(/deletes everything/), confirm: true })
    expect(h.habits.enabled()).toBe(true)
    const r = h.habits.setOn(false, true)
    expect(r.ok && r.state.on).toBe(false)
    expect(h.disk.under(DIR)).toEqual([])
    // A wipe that didn't finish before a crash: the next start, still off, removes it.
    h.disk.mkdir(DIR)
    h.disk.files.set(`${DIR}/log.jsonl`, { text: '{}\n', mode: 0o600 })
    habitHarness({ disk: h.disk, store: h.store })
    expect(h.disk.under(DIR)).toEqual([])
  })

  it('an acceptance of an older pact turns habit memory off until accepted again', () => {
    const store = new MemoryStore()
    store.set(HABITS_KEY, { on: true, pactAcceptedAt: 1, pactVersion: HABITS_PACT_VERSION - 1 })
    const h = habitHarness({ store })
    expect(h.habits.enabled()).toBe(false)
    expect(h.habits.state().pact.version).toBe(HABITS_PACT_VERSION)
  })

  it('logs app back-and-forth sparingly: once per ordered pair and part of day', () => {
    const h = habitHarness()
    turnOn(h)
    const preview = { bundleId: 'com.apple.Preview', name: 'Preview', site: null }
    const safari = { bundleId: 'com.apple.Safari', name: 'Safari', site: null }
    h.clock.now = new Date(2026, 10, 17, 14, 0).getTime()
    for (let i = 0; i < 10; i++) {
      h.habits.onSample(preview, (h.clock.now += 60_000))
      h.habits.onSample(safari, (h.clock.now += 60_000))
    }
    expect(h.habits.log.all().filter((r) => r.kind === 'visit')).toHaveLength(3)
    // Terminals and blocked apps never take part.
    h.habits.onSample({ bundleId: 'com.apple.Terminal', name: 'Terminal', site: null }, (h.clock.now += 60_000))
    expect(h.habits.log.all().every((r) => !('where' in r) || !r.where!.includes('Terminal'))).toBe(true)
  })

  it('a repeated request offers Make a Routine; the tap opens a draft with no model call, Write it for me is one task', () => {
    const day = 86_400_000
    const now = mondayAt(6, 10, 0)
    const text = 'summarize my unread email from today into five bullets'
    const h = habitHarness({ history: [{ chatId: 'c1', at: now - 3 * day, text }, { chatId: 'c2', at: now - 2 * day, text }], message: text })
    turnOn(h)
    h.clock.now = now
    h.habits.onSample({ bundleId: 'com.microsoft.VSCode', name: 'Code', site: null }, now)
    h.habits.onUserMessage('c3', text)
    const b = h.habits.offer(h.gate)
    expect(b).toMatchObject({ text: 'You’ve asked for this on 3 different days. Make it a Routine?', choices: ['Make a Routine', 'Not now', 'Never here'], view: { kind: 'make', signal: 'similar_request', confidence: null } })
    expect(h.habits.writeRoutine(b!.view.offerId.slice(6))).toEqual({ ok: false, error: 'Press Make a Routine on an offer first.' })
    h.habits.shown(b!.key)
    expect(h.habits.answer(b!.key, 'accept')).toEqual({ ok: true })
    expect(h.calls.runRoutine).toEqual([])
    expect(h.calls.draftTask).toEqual([])
    expect(h.calls.drafts).toHaveLength(1)
    expect(h.calls.drafts[0]!.text).toContain(text)
    expect(h.calls.drafts[0]!.text).toMatch(/^---\nname: Summarize my unread email from today/)
    expect(h.habits.writeRoutine(h.calls.drafts[0]!.offerId)).toEqual({ ok: true })
    expect(h.calls.draftTask).toHaveLength(1)
    expect(h.habits.writeRoutine(h.calls.drafts[0]!.offerId)).toEqual({ ok: false, error: 'Klip is already writing this one.' })
    // The log holds the pattern's id, never the words.
    expect(JSON.stringify(h.habits.log.all())).not.toContain('unread')
  })

  it('a copy loop offers Make a Routine for a few minutes', () => {
    const h = habitHarness()
    turnOn(h)
    h.clock.now = mondayAt(6, 15, 0)
    h.habits.onSample({ bundleId: 'com.apple.Preview', name: 'Preview', site: null }, h.clock.now)
    h.habits.onCopyLoop({ from: { bundleId: 'com.apple.Preview', name: 'Preview' }, to: CHROME, rounds: 4 })
    expect(h.habits.offer(h.gate)?.text).toBe('You’ve copied from Preview into Google Chrome 4 times. Make it a Routine?')
    h.clock.now += 6 * 60_000
    h.habits.onSample({ bundleId: 'com.apple.Preview', name: 'Preview', site: null }, h.clock.now)
    expect(h.habits.offer(h.gate)).toBeNull()
  })

  it('a gate that says no means no offer', () => {
    const h = habitHarness()
    turnOn(h)
    h.sixWeeks()
    h.clock.now = mondayAt(6, 9, 10)
    h.habits.onSample(GMAIL, h.clock.now)
    expect(h.habits.offer({ verdict: () => ({ ok: false, why: 'budget' }), budget: 3 })).toBeNull()
  })
})

describe('zero model calls without a tap (HM-10, property)', () => {
  type Cmd =
    | { c: 'sample'; app: number }
    | { c: 'advance'; minutes: number }
    | { c: 'run'; ok: boolean }
    | { c: 'loop' }
    | { c: 'message'; n: number }
    | { c: 'offer' }
    | { c: 'answer'; a: 'later' | 'never' | 'dismiss' | 'ignored' }
    | { c: 'write' }
    | { c: 'file' }
    | { c: 'forget' }
    | { c: 'onoff'; on: boolean }
  const APPS = [GMAIL, { ...CHROME, site: null }, { bundleId: 'com.apple.Preview', name: 'Preview', site: null }, { bundleId: 'com.apple.Safari', name: 'Safari', site: null }, { bundleId: 'com.apple.Terminal', name: 'Terminal', site: null }]
  const cmd: fc.Arbitrary<Cmd> = fc.oneof(
    fc.record({ c: fc.constant('sample' as const), app: fc.nat(APPS.length - 1) }),
    fc.record({ c: fc.constant('advance' as const), minutes: fc.integer({ min: 1, max: 60 * 24 * 8 }) }),
    fc.record({ c: fc.constant('run' as const), ok: fc.boolean() }),
    fc.record({ c: fc.constant('loop' as const) }),
    fc.record({ c: fc.constant('message' as const), n: fc.nat(3) }),
    fc.record({ c: fc.constant('offer' as const) }),
    fc.record({ c: fc.constant('answer' as const), a: fc.constantFrom('later' as const, 'never' as const, 'dismiss' as const, 'ignored' as const) }),
    fc.record({ c: fc.constant('write' as const) }),
    fc.record({ c: fc.constant('file' as const) }),
    fc.record({ c: fc.constant('forget' as const) }),
    fc.record({ c: fc.constant('onoff' as const), on: fc.boolean() }),
  )

  it('no sequence of events, offers and non-tap answers starts a model task', () => {
    fc.assert(
      fc.property(fc.array(cmd, { maxLength: 60 }), (cmds) => {
        const text = 'draft the weekly status update for my team'
        const h = habitHarness({ history: [1, 2, 3].map((d) => ({ chatId: `c${d}`, at: mondayAt(0) - d * 86_400_000, text })), message: text })
        turnOn(h)
        h.sixWeeks()
        let last: string | null = null
        let n = 0
        for (const x of cmds) {
          if (x.c === 'sample') h.habits.onSample(APPS[x.app]!, h.clock.now)
          else if (x.c === 'advance') h.clock.now += x.minutes * 60_000
          else if (x.c === 'run') {
            h.habits.startRun(`r${n}`, 'weekly-report', 'manual')
            h.habits.endRun(`r${n++}`, x.ok ? 'done' : 'failed')
          } else if (x.c === 'loop') h.habits.onCopyLoop({ from: { bundleId: 'com.apple.Preview', name: 'Preview' }, to: CHROME, rounds: 4 })
          else if (x.c === 'message') h.habits.onUserMessage(`m${x.n}`, text)
          else if (x.c === 'offer') {
            const b = h.habits.offer(h.gate)
            if (b) {
              h.habits.shown(b.key)
              last = b.key
            }
          } else if (x.c === 'answer' && last) h.habits.answer(last, x.a)
          else if (x.c === 'write') h.habits.writeRoutine(last?.slice(6) ?? 'h-0000')
          else if (x.c === 'file') {
            const r = h.habits.read()
            if (r.ok) h.habits.saveFile(r.text)
          } else if (x.c === 'forget') h.habits.forgetEverything()
          else if (x.c === 'onoff') h.habits.setOn(x.on, true)
        }
        expect(h.calls.runRoutine).toEqual([])
        expect(h.calls.draftTask).toEqual([])
        expect(h.calls.drafts).toEqual([])
      }),
      { numRuns: 60 },
    )
  })
})
