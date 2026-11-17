import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DEFAULT_RULES, EMPTY_CLASSIFIER, categorize, classify, inQuietHours, parseSensorLine, type ActivityConfig, type ClassifierState, type Sample } from './activity'

const cfg: ActivityConfig = { rules: DEFAULT_RULES, quietHours: { start: '22:00', end: '08:00' } }
const APPS = [null, { bundleId: 'com.microsoft.VSCode', name: 'Code' }, { bundleId: 'com.google.Chrome', name: 'Chrome' }, { bundleId: 'com.apple.mail', name: 'Mail' }, { bundleId: 'com.example.other', name: 'Other' }]

const sampleArb = (at: fc.Arbitrary<number>) =>
  fc.record<Sample>({
    at,
    app: fc.constantFrom(...APPS),
    title: fc.option(fc.constantFrom('YouTube - Cats', 'Inbox (3) - Gmail', 'Docs', ''), { nil: null }),
    fullScreen: fc.boolean(),
    keyIdleS: fc.double({ min: 0, max: 86_400, noNaN: true }),
    idleS: fc.double({ min: 0, max: 86_400, noNaN: true }),
    locked: fc.boolean(),
    mic: fc.option(fc.boolean(), { nil: null }),
    camera: fc.option(fc.boolean(), { nil: null }),
    eventNow: fc.option(fc.boolean(), { nil: null }),
    agentsWorking: fc.nat({ max: 5 }),
    scrollIdleS: fc.option(fc.double({ min: 0, max: 86_400, noNaN: true }), { nil: null }),
    domain: fc.option(fc.constantFrom('youtube.com', 'medium.com', 'github.com'), { nil: null }),
  })

/** A run of samples 2 s apart. */
const runArb = fc.array(sampleArb(fc.constant(0)), { minLength: 1, maxLength: 60 }).map((xs) => xs.map((s, i) => ({ ...s, at: 1_000_000 + i * 2000 })))
const minutesArb = fc.integer({ min: 0, max: 1439 })

function feed(samples: Sample[], minutes: number): ClassifierState[] {
  const out: ClassifierState[] = []
  let st = EMPTY_CLASSIFIER
  for (const s of samples) {
    st = classify(st, s, cfg, minutes)
    out.push(st)
  }
  return out
}

describe('activity classifier properties', () => {
  it('a locked screen is always away, from any previous state', () => {
    fc.assert(
      fc.property(runArb, sampleArb(fc.constant(0)), minutesArb, (run, last, minutes) => {
        const states = feed(run, minutes)
        const next = classify(states.at(-1)!, { ...last, at: run.at(-1)!.at + 2000, locked: true }, cfg, minutes)
        expect(next.state).toBe('away')
      }),
    )
  })

  it('a stale sample always yields unknown', () => {
    fc.assert(
      fc.property(runArb, minutesArb, (run, minutes) => {
        expect(classify(feed(run, minutes).at(-1)!, null, cfg, minutes).state).toBe('unknown')
      }),
    )
  })

  it('apart from away, unknown and meeting, the state never changes on a single sample', () => {
    fc.assert(
      fc.property(runArb, minutesArb, (run, minutes) => {
        const states = feed(run, minutes)
        for (let i = 1; i < states.length; i++) {
          const a = states[i - 1]!
          const b = states[i]!
          if (a.state !== b.state && !['away', 'unknown', 'meeting'].includes(b.state)) expect(a.pending).toBe(b.state)
        }
      }),
    )
  })

  it('never throws, and keeps at most 10 minutes of history', () => {
    fc.assert(
      fc.property(runArb, minutesArb, (run, minutes) => {
        const last = feed(run, minutes).at(-1)!
        expect(last.history.length).toBeLessThanOrEqual(300)
        expect(last.history[0]!.at).toBeGreaterThanOrEqual(run.at(-1)!.at - 10 * 60_000)
      }),
    )
  })

  it('reads titles only for matching, and categorizes YouTube in a browser as distracting', () => {
    expect(categorize({ app: APPS[2]!, title: 'Funny cats - YouTube' }, DEFAULT_RULES)).toBe('distracting')
    expect(categorize({ app: APPS[2]!, title: 'Inbox (4) - Gmail' }, DEFAULT_RULES)).toBe('comms')
    expect(categorize({ app: APPS[2]!, title: null }, DEFAULT_RULES)).toBe('other')
    expect(categorize({ app: APPS[1]!, title: null }, DEFAULT_RULES)).toBe('work')
  })

  it('becomes distracted after three minutes on a distracting site', () => {
    const s = (i: number): Sample => ({ at: 1_000_000 + i * 2000, app: APPS[2]!, title: 'YouTube', fullScreen: false, keyIdleS: 50, idleS: 5, locked: false, mic: null, camera: null, eventNow: null, agentsWorking: 0, scrollIdleS: null, domain: null })
    const states = feed(Array.from({ length: 100 }, (_, i) => s(i)), 600)
    expect(states[80]!.state).toBe('active')
    expect(states.at(-1)!.state).toBe('distracted')
  })

  it('a brief title change (a tab losing the keyword for a few seconds) doesn’t reset distracted', () => {
    // A YouTube title that drops "youtube" for 6 seconds mid-stream, as real tab titles do.
    const s = (i: number): Sample => ({ at: 1_000_000 + i * 2000, app: APPS[2]!, title: i >= 100 && i < 103 ? 'Loading…' : 'Lo-fi beats - YouTube', fullScreen: true, keyIdleS: 300, idleS: 300, locked: false, mic: null, camera: null, eventNow: null, agentsWorking: 0, scrollIdleS: null, domain: null })
    const states = feed(Array.from({ length: 200 }, (_, i) => s(i)), 600)
    // Still distracted right after the blip and at the end.
    expect(states[104]!.state).toBe('distracted')
    expect(states.at(-1)!.state).toBe('distracted')
  })

  it('quiet hours wrap past midnight', () => {
    const q = { start: '22:00', end: '08:00' }
    expect(inQuietHours(23 * 60, q)).toBe(true)
    expect(inQuietHours(7 * 60 + 59, q)).toBe(true)
    expect(inQuietHours(8 * 60, q)).toBe(false)
    expect(inQuietHours(12 * 60, { start: '09:00', end: '18:00' })).toBe(true)
  })
})

describe('sensor lines', () => {
  it('reject anything that is not exactly a sample, whole', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ maxLength: 300 }), fc.jsonValue().map((v) => JSON.stringify(v))), (line) => {
        const r = parseSensorLine(line)
        if (r.ok && r.value.type === 'sample') {
          expect(r.value.title === null || r.value.title.length <= 256).toBe(true)
          // eslint-disable-next-line no-control-regex
          expect(r.value.title ?? '').not.toMatch(/[\u0000-\u001f]/)
        }
      }),
    )
    const good = { type: 'sample', v: 1, at: 1, app: { name: 'Chrome', bundleId: 'com.google.Chrome', pid: 3 }, title: 'Gmail', fullScreen: false, keyIdleS: 2, lidClosed: false, mic: null, camera: null, events: null, permissions: { accessibility: true } }
    expect(parseSensorLine(JSON.stringify(good)).ok).toBe(true)
    // The copy counter: a whole number or unknown; an older helper that sends none is unknown.
    const copies = (v: unknown) => parseSensorLine(JSON.stringify({ ...good, copies: v }))
    expect(copies(12)).toMatchObject({ ok: true, value: { copies: 12 } })
    expect(parseSensorLine(JSON.stringify(good))).toMatchObject({ ok: true, value: { copies: null } })
    for (const bad of [-1, 1.5, 'x', true]) expect(copies(bad).ok).toBe(false)
    expect(parseSensorLine(JSON.stringify({ ...good, title: 'a\nb' })).ok).toBe(false)
    expect(parseSensorLine(JSON.stringify({ ...good, title: 'x'.repeat(257) })).ok).toBe(false)
    expect(parseSensorLine(JSON.stringify({ ...good, keyIdleS: -1 })).ok).toBe(false)
    // Dock badges (D83): only the messaging apps' names, each with a short badge; anything else rejects the line.
    const dock = (v: unknown) => parseSensorLine(JSON.stringify({ ...good, dock: v }))
    expect(dock({ Slack: '12', Messages: '99+' })).toMatchObject({ ok: true, value: { dock: { Slack: '12', Messages: '99+' } } })
    expect(parseSensorLine(JSON.stringify(good))).toMatchObject({ ok: true, value: { dock: null } })
    for (const bad of [{ Finder: '3' }, { Slack: 12 }, { Slack: 'a very long badge' }, ['Slack'], 'Slack', { Slack: 'a\nb' }]) expect(dock(bad).ok, JSON.stringify(bad)).toBe(false)
  })
})

describe('focus while working with an agent (D73)', () => {
  const base: Omit<Sample, 'at' | 'app' | 'keyIdleS' | 'idleS'> = { title: null, fullScreen: false, locked: false, mic: null, camera: null, eventNow: null, agentsWorking: 0, scrollIdleS: null, domain: null }
  const VSCODE = { bundleId: 'com.microsoft.VSCode', name: 'Code' }
  const CLAUDE = { bundleId: 'com.anthropic.claudefordesktop', name: 'Claude' }
  const CHROME = { bundleId: 'com.google.Chrome', name: 'Chrome' }
  /** Ten minutes at 2 s: prompt an agent, read and scroll its answer, glance at a doc tab. */
  const vibe = (): Sample[] =>
    Array.from({ length: 300 }, (_, i) => ({
      ...base,
      at: 1_000_000 + i * 2000,
      app: i % 10 < 4 ? CLAUDE : i % 10 < 8 ? VSCODE : CHROME,
      // Keys only now and then (a prompt), the mouse in between.
      keyIdleS: (i % 30) * 2 + 1,
      idleS: (i % 5) * 2,
    }))

  it('counts reading and scrolling in work apps as focus, not only typing', () => {
    expect(feed(vibe(), 600).at(-1)!.state).toBe('focused')
  })

  it('is not focus once the hands leave the Mac', () => {
    const away = vibe().map((s) => ({ ...s, keyIdleS: 120 + s.keyIdleS, idleS: 90 }))
    expect(feed(away, 600).at(-1)!.state).not.toBe('focused')
  })

  it('is not focus when most of the time is in a browser', () => {
    const browsing = vibe().map((s, i) => ({ ...s, app: i % 10 < 5 ? CHROME : VSCODE }))
    expect(feed(browsing, 600).at(-1)!.state).not.toBe('focused')
  })
})

describe('scroll idle and domain (proactive wellbeing)', () => {
  const good = { type: 'sample', v: 1, at: 1, app: { name: 'Chrome', bundleId: 'com.google.Chrome', pid: 3 }, title: 'Home', fullScreen: false, keyIdleS: 2, lidClosed: false, mic: null, camera: null, events: null, permissions: { accessibility: true } }
  const line = (o: object) => parseSensorLine(JSON.stringify({ ...good, ...o }))

  it('an older helper that sends neither is unknown, not an error', () => {
    expect(line({})).toMatchObject({ ok: true, value: { scrollIdleS: null, domain: null } })
    expect(line({ scrollIdleS: 3.5, domain: 'www.reddit.com' })).toMatchObject({ ok: true, value: { scrollIdleS: 3.5, domain: 'www.reddit.com' } })
  })

  it('refuses a domain that is anything more than a bare host', () => {
    for (const bad of ['https://x.com', 'x.com/home', 'X.com', 'x.com:443', 'localhost', '127.0.0.1', 'printer.local', 'a@x.com', 'x', '', 7, true, 'x'.repeat(300) + '.com']) expect(line({ domain: bad }).ok).toBe(false)
    for (const bad of [-1, 86_401, 'x', true, [1]]) expect(line({ scrollIdleS: bad }).ok).toBe(false)
  })

  it('a domain rule matches the host and its subdomains, before title rules', () => {
    const chrome = { bundleId: 'com.google.Chrome', name: 'Chrome' }
    expect(categorize({ app: chrome, title: 'Home', domain: 'mobile.x.com' }, DEFAULT_RULES)).toBe('distracting')
    expect(categorize({ app: chrome, title: 'Inbox (3) - Gmail', domain: 'www.reddit.com' }, DEFAULT_RULES)).toBe('distracting')
    expect(categorize({ app: chrome, title: 'Home', domain: 'notx.com' }, DEFAULT_RULES)).toBe('other')
    // No domain (an older helper, or not allowed yet): the title rules still work.
    expect(categorize({ app: chrome, title: 'Shorts - YouTube' }, DEFAULT_RULES)).toBe('distracting')
    expect(categorize({ app: chrome, title: 'Inbox (3) - Gmail', domain: null }, DEFAULT_RULES)).toBe('comms')
    // A user's own rule still comes first.
    const mine = [{ bundleId: chrome.bundleId, titleContains: 'reddit', category: 'work' as const }, ...DEFAULT_RULES]
    expect(categorize({ app: chrome, title: 'r/typescript - Reddit', domain: 'reddit.com' }, mine)).toBe('work')
    // A domain rule never matches outside a browser it names.
    expect(categorize({ app: { bundleId: 'com.microsoft.VSCode', name: 'Code' }, title: null, domain: 'x.com' }, DEFAULT_RULES)).toBe('work')
  })

  it('every sample the parser accepts carries a plain host or null', () => {
    fc.assert(
      fc.property(fc.option(fc.string({ maxLength: 40 }), { nil: undefined }), fc.option(fc.double(), { nil: undefined }), (domain, scrollIdleS) => {
        const r = line({ domain, scrollIdleS })
        if (r.ok && r.value.type === 'sample') {
          const d = r.value.domain ?? null
          expect(d === null || /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)).toBe(true)
          const v = r.value.scrollIdleS ?? null
          expect(v === null || (v >= 0 && v <= 86_400)).toBe(true)
        }
      }),
    )
  })
})
