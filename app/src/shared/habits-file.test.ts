import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { secretLine } from './doc-file'
import { dayNumber, formatRecord, parseLog, parseRecord, summarize, whereFor, type HabitRecord, type HabitSummary, type LocalTime, type Where } from './habits'
import {
  DEFAULT_RULES,
  HABITS_FILE_LIMITS,
  HABIT_SECTIONS,
  NOTICED_HINT,
  RULES_HINT,
  addNeverRule,
  formatHabits,
  habitsDoc,
  isNeverOn,
  isQuiet,
  parseHabits,
  parseQuiet,
  regenerateHabits,
  tombstonesFromEdit,
  type DocNames,
  type HabitsDoc,
} from './habits-file'

const day = (n: number, hm = '09:00', from = '2026-09-07'): LocalTime => `${new Date((dayNumber(from) + n) * 86_400_000).toISOString().slice(0, 10)}T${hm}`
const GMAIL: Where = 'site:Gmail'
const run = (at: LocalTime, routine = 'weekly-report', where: Where = GMAIL): HabitRecord => ({ at, kind: 'routine_run', routine, why: 'manual', outcome: 'done', where })
const NAMES: DocNames = { routines: new Map([['weekly-report', 'Weekly report'], ['email-check', 'Email check']]), apps: new Map([['com.apple.Preview', 'Preview'], ['com.apple.Safari', 'Safari']]) }

const SPEC_FILE = `---
updated: 2026-11-16 09:30
---

## Rules
<!-- Yours. Klip obeys these and never rewrites them. -->
- never suggest on: Chase, Wealthfront
- quiet: weekdays before 09:00
- max offers per day: 2

## What Klip noticed
<!-- Klip rewrites this section. Delete a line to make Klip forget it. -->
- [h-3f2a] You run "Weekly report" on Monday mornings, usually in Gmail. 6 runs, last Nov 9. It started as an offer you accepted.
- [h-91bc] You paste between Preview and the expense form about once a week, afternoons.
- [h-c07d] You usually say no to the email check in the morning. Klip only offers it after 12:00.

## Routines you run
- Weekly report: 6 runs, 5 done, 1 stopped. Last run Nov 9 from the quick bar.
`

// ---- generators ------------------------------------------------------------------------

const safeText = fc
  .stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ,.'"()?!-]{0,80}$/)
  .map((s) => s.trim())
  .filter((s) => s.length > 0 && secretLine(s) === null && secretLine(`- ${s}`) === null)
const idArb = fc.integer({ min: 0, max: 0xffff }).map((n) => `h-${n.toString(16).padStart(4, '0')}`)
const nameArb = fc.constantFrom('Chase', 'Wealthfront', 'Gmail', 'com.apple.Safari', 'Jira board', 'Bank of Place')
const sp = fc.constantFrom('', ' ', '  ')
/** A valid rule line, written the many ways a person might. */
const ruleLine = fc.oneof(
  fc.tuple(fc.constantFrom('-', '*'), sp, fc.constantFrom('never suggest on', 'Never Suggest On', 'NEVER SUGGEST ON'), sp, fc.uniqueArray(nameArb, { minLength: 1, maxLength: 3 }), sp).map(([b, s1, k, s2, ns, s3]) => `${b} ${s1}${k}${s2}: ${ns.join(`,${s1}`)}${s3}`),
  fc.tuple(fc.constantFrom('-', '*'), fc.constantFrom('weekdays before 09:00', 'Daily after 21:00', 'sat 12:00-14:00', 'weekends', 'before 07:30', 'monday 08:00 - 10:00'), sp).map(([b, v, s]) => `${b} quiet: ${v}${s}`),
  fc.tuple(fc.integer({ min: 0, max: 10 }), sp).map(([n, s]) => `- max offers per day: ${n}${s}`),
  fc.constantFrom(RULES_HINT, '<!-- my own note -->', '', '   '),
)
/** A raw Rules body: valid lines, LF or CRLF, always ending in a line break (or empty). */
const rulesRaw = fc.tuple(fc.array(ruleLine, { maxLength: 8 }), fc.constantFrom('\n', '\r\n')).map(([ls, nl]) => (ls.length ? ls.map((l) => l + nl).join('') : ''))
const docArb: fc.Arbitrary<HabitsDoc> = fc.record({
  updated: fc.option(fc.tuple(fc.integer({ min: 0, max: 400 }), fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 })).map(([d, h, m]) => day(d, `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`).replace('T', ' ')), { nil: null }),
  rules: rulesRaw,
  noticed: fc.uniqueArray(fc.record({ id: idArb, text: safeText }), { maxLength: 8, selector: (l) => l.id }),
  routines: fc.array(safeText, { maxLength: 6 }),
})
const summaryArb: fc.Arbitrary<HabitSummary> = fc
  .array(fc.tuple(fc.integer({ min: 0, max: 60 }), fc.constantFrom('weekly-report', 'email-check', 'gone'), fc.constantFrom('08:00', '13:00', '19:00')), { maxLength: 30 })
  .map((rs) => summarize(rs.map(([d, r, t]) => run(day(d, t), r)), day(61)))

// ---- tests -----------------------------------------------------------------------------

describe('habits.md', () => {
  it('reads the file in the spec', () => {
    const p = parseHabits(SPEC_FILE)
    if (!p.ok) throw new Error(p.error)
    expect(p.doc.updated).toBe('2026-11-16 09:30')
    expect(p.doc.noticed.map((l) => l.id)).toEqual(['h-3f2a', 'h-91bc', 'h-c07d'])
    expect(p.doc.routines).toEqual(['Weekly report: 6 runs, 5 done, 1 stopped. Last run Nov 9 from the quick bar.'])
    expect(p.rules).toEqual({ never: ['chase', 'wealthfront'], quiet: [{ days: 'weekdays', from: 0, to: 9 * 60 }], maxPerDay: 2 })
    expect(p.doc.rules).toBe(`${RULES_HINT}\n- never suggest on: Chase, Wealthfront\n- quiet: weekdays before 09:00\n- max offers per day: 2\n\n`)
  })

  it('parse(format(doc)) gives the doc back (property)', () => {
    fc.assert(
      fc.property(docArb, (doc) => {
        const p = parseHabits(formatHabits(doc))
        if (!p.ok) throw new Error(p.error)
        expect(p.doc).toEqual(doc)
      }),
    )
  })

  it('never throws: any text is a whole file or an error (property)', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 400 }), (text) => {
        const r = parseHabits(`---\n---\n${text}`)
        expect(r.ok ? typeof r.doc.rules : typeof r.error).toBe('string')
      }),
    )
  })

  it('any unknown heading rejects the file and names its line (property)', () => {
    const title = fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,20}$/).filter((t) => !HABIT_SECTIONS.some((s) => s.toLowerCase() === t.trim().toLowerCase()))
    fc.assert(
      fc.property(docArb, title, fc.nat(), (doc, t, pos) => {
        const lines = formatHabits(doc).split('\n')
        const header = lines.indexOf('---', 1)
        const at = header + 1 + (pos % (lines.length - header - 1))
        lines.splice(at, 0, `## ${t}`)
        const r = parseHabits(lines.join('\n'))
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.error).toContain(`(line ${at + 1})`)
      }),
    )
  })

  it('any unknown header key or rule key rejects the file and names its line (property)', () => {
    const key = fc.stringMatching(/^[a-z][a-z-]{0,12}$/).filter((k) => k !== 'updated')
    fc.assert(
      fc.property(docArb, key, (doc, k) => {
        const text = formatHabits(doc).replace('---\n', `---\n${k}: yes\n`)
        const r = parseHabits(text)
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.error).toContain('(line 2)')
      }),
    )
    const ruleKey = fc.stringMatching(/^[a-z][a-z ]{0,20}[a-z]$/).filter((k) => !['never suggest on', 'quiet', 'max offers per day'].includes(k.replace(/\s+/g, ' ')))
    fc.assert(
      fc.property(docArb, ruleKey, (doc, k) => {
        const text = formatHabits({ ...doc, rules: `- ${k}: anything\n${doc.rules}` })
        const r = parseHabits(text)
        expect(r.ok).toBe(false)
        const line = text.split('\n').indexOf(`- ${k}: anything`) + 1
        if (!r.ok) expect(r.error).toContain(`(line ${line})`)
      }),
    )
  })

  it('a rule that would loosen anything does not exist', () => {
    for (const bad of ['- always suggest on: Chase', '- max offers per day: 11', '- min offers per day: 5', '- allow: everything', '- quiet: never', '- approve: yes', 'just some text']) {
      const r = parseHabits(formatHabits({ updated: null, rules: `${bad}\n`, noticed: [], routines: [] }))
      expect(r.ok, bad).toBe(false)
    }
  })

  it('any secret-shaped line anywhere rejects the whole file and names the line (property)', () => {
    const secret = fc.constantFrom('password: hunter2', 'my api key = abc', 'token: xyz', 'pin: 1234', 'sk-abcdefghijklmnopqrstuvwxyz012345', 'AKIAABCDEFGHIJKLMNOP', '-----BEGIN RSA PRIVATE KEY-----')
    fc.assert(
      fc.property(docArb, secret, fc.constantFrom('rules', 'noticed', 'routines'), (doc, s, where) => {
        const d: HabitsDoc = where === 'rules' ? { ...doc, rules: `- never suggest on: ${s}\n${doc.rules}` } : where === 'noticed' ? { ...doc, noticed: [...doc.noticed.filter((l) => l.id !== 'h-ffff'), { id: 'h-ffff', text: s }] } : { ...doc, routines: [...doc.routines, s] }
        const text = formatHabits(d)
        const r = parseHabits(text)
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.error).toMatch(/password or key.*\(line \d+\)/)
      }),
    )
  })

  it('rejects a file over 20 KB, control characters, a missing header, text outside a section, bad lines', () => {
    const big = formatHabits({ updated: null, rules: '', noticed: [], routines: Array.from({ length: 200 }, (_, i) => `Routine ${i}: ${'x'.repeat(100)}`) })
    expect(new TextEncoder().encode(big).length).toBeGreaterThan(HABITS_FILE_LIMITS.bytes)
    expect(parseHabits(big)).toEqual({ ok: false, error: 'The file is over 20 KB.' })
    expect(parseHabits('---\n---\n## Rules\n- quiet: weekends\u0007\n')).toMatchObject({ ok: false, error: expect.stringContaining('control characters') })
    expect(parseHabits('## Rules\n')).toMatchObject({ ok: false, error: expect.stringContaining('header') })
    expect(parseHabits('---\nupdated: 2026-11-16 09:30\n')).toMatchObject({ ok: false, error: expect.stringContaining('never closes') })
    expect(parseHabits('---\n---\nhello\n## Rules\n')).toMatchObject({ ok: false, error: expect.stringContaining('(line 3)') })
    expect(parseHabits('---\nupdated: tomorrow\n---\n')).toMatchObject({ ok: false, error: expect.stringContaining('(line 2)') })
    expect(parseHabits('---\n---\n## What Klip noticed\n- no id here\n')).toMatchObject({ ok: false, error: expect.stringContaining('(line 4)') })
    expect(parseHabits('---\n---\n## What Klip noticed\n- [h-zz] x\n')).toMatchObject({ ok: false, error: expect.stringContaining('(line 4)') })
    expect(parseHabits('---\n---\n## What Klip noticed\n- [h-0001] a\n- [h-0001] b\n')).toMatchObject({ ok: false, error: expect.stringContaining('twice') })
    expect(parseHabits('---\n---\n## Rules\n## rules\n')).toMatchObject({ ok: false, error: expect.stringContaining('twice') })
    expect(parseHabits('---\n---\n## Routines you run\nnot a bullet\n')).toMatchObject({ ok: false, error: expect.stringContaining('(line 4)') })
    expect(parseHabits('---\n---\n### Rules\n')).toMatchObject({ ok: false })
  })

  it('hint comments and header comments are skipped, sections may come in any order, and headings match in any case', () => {
    const p = parseHabits('---\n# a comment\nupdated: 2026-11-16 09:30\n---\n## routines YOU run\n<!-- hint -->\n- A: 1 run.\n## RULES\n<!-- x -->\n- quiet: weekends')
    if (!p.ok) throw new Error(p.error)
    expect(p.doc).toEqual({ updated: '2026-11-16 09:30', rules: '<!-- x -->\n- quiet: weekends\n', noticed: [], routines: ['A: 1 run.'] })
    expect(parseHabits('---\n---\n')).toEqual({ ok: true, doc: { updated: null, rules: DEFAULT_RULES, noticed: [], routines: [] }, rules: { never: [], quiet: [], maxPerDay: null } })
  })
})

describe('Rules', () => {
  it('survive any regeneration byte for byte (property)', () => {
    fc.assert(
      fc.property(docArb, summaryArb, fc.array(idArb, { maxLength: 4 }), (doc, summary, tomb) => {
        const before = formatHabits(doc)
        const r = regenerateHabits(before, summary, NAMES, day(70, '10:00'), new Set(tomb))
        if (!r.ok) throw new Error(r.error)
        expect(r.text).toContain(`## Rules\n${doc.rules}## What Klip noticed\n`)
        const again = parseHabits(r.text)
        expect(again.ok && again.doc.rules).toBe(doc.rules)
        // And the next regeneration keeps them too.
        const r2 = regenerateHabits(r.text, summary, NAMES, day(71, '10:00'))
        expect(r2.ok && r2.text.includes(`## Rules\n${doc.rules}## What Klip noticed\n`)).toBe(true)
      }),
    )
  })

  it('keeps a Rules section the user moved to the end, with no final line break', () => {
    const user = '---\n---\n## What Klip noticed\n- [h-0001] old\n## Rules\n- quiet: weekends  '
    const r = regenerateHabits(user, { habits: [], routines: [] }, NAMES, day(1))
    if (!r.ok) throw new Error(r.error)
    expect(r.text).toContain('## Rules\n- quiet: weekends  \n## What Klip noticed\n')
    expect(r.text).not.toContain('old')
  })

  it('a broken file is never written over', () => {
    expect(regenerateHabits('---\n---\n## Notes\n', { habits: [], routines: [] }, NAMES, day(1))).toMatchObject({ ok: false, error: expect.stringContaining('Unknown section') })
  })

  it('typed rules: never-on names, quiet stretches, the lowest max offers per day', () => {
    const p = parseHabits(formatHabits({ updated: null, rules: '- never suggest on: Chase, com.apple.Safari\n- never suggest on: chase\n- quiet: weekdays before 09:00\n- quiet: sat 22:00-02:00\n- max offers per day: 3\n- max offers per day: 1\n', noticed: [], routines: [] }))
    if (!p.ok) throw new Error(p.error)
    expect(p.rules.never).toEqual(['chase', 'com.apple.safari'])
    expect(p.rules.maxPerDay).toBe(1)
    expect(isQuiet(p.rules, '2026-11-16T08:59')).toBe(true) // Monday
    expect(isQuiet(p.rules, '2026-11-16T09:00')).toBe(false)
    expect(isQuiet(p.rules, '2026-11-15T08:00')).toBe(false) // Sunday
    expect(isQuiet(p.rules, '2026-11-14T23:00')).toBe(true) // Saturday night
    expect(isNeverOn(p.rules, ['CHASE'])).toBe(true)
    expect(isNeverOn(p.rules, ['com.apple.Safari'])).toBe(true)
    expect(isNeverOn(p.rules, ['Gmail', null])).toBe(false)
    expect(parseQuiet('weekends')).toEqual({ days: 'weekends', from: 0, to: 0 })
    expect(parseQuiet('friday after 18:00')).toEqual({ days: 'fri', from: 18 * 60, to: 24 * 60 })
    expect(typeof parseQuiet('someday before 09:00')).toBe('string')
    expect(typeof parseQuiet('daily 09:00-09:00')).toBe('string')
    expect(typeof parseQuiet('before 25:00')).toBe('string')
  })

  it('Never here appends one line to Rules and leaves every other byte alone (property)', () => {
    fc.assert(
      fc.property(docArb, fc.constantFrom('Gmail', 'Expenses', 'com.apple.Preview', 'Jira board'), (doc, name) => {
        const before = formatHabits(doc)
        const r = addNeverRule(before, name)
        if (!r.ok) throw new Error(r.error)
        const p = parseHabits(r.text)
        if (!p.ok) throw new Error(p.error)
        expect(p.rules.never).toContain(name.toLowerCase())
        if (r.text !== before) expect(r.text.replace(`- never suggest on: ${name}\n`, '')).toBe(before)
        // Asking again changes nothing.
        expect(addNeverRule(r.text, name)).toEqual({ ok: true, text: r.text })
      }),
    )
  })

  it('Never here puts the line after the last rule, makes a Rules section when there is none, and refuses odd names', () => {
    const r = addNeverRule(SPEC_FILE, 'Gmail')
    expect(r.ok && r.text).toBe(SPEC_FILE.replace('- max offers per day: 2\n', '- max offers per day: 2\n- never suggest on: Gmail\n'))
    const none = addNeverRule('---\nupdated: 2026-11-16 09:30\n---\n\n## What Klip noticed\n', 'Gmail')
    expect(none.ok && none.text).toBe('---\nupdated: 2026-11-16 09:30\n---\n\n## Rules\n- never suggest on: Gmail\n\n## What Klip noticed\n')
    const eof = addNeverRule('---\n---\n## Rules\n- quiet: weekends', 'Gmail')
    expect(eof.ok && eof.text).toBe('---\n---\n## Rules\n- quiet: weekends\n- never suggest on: Gmail\n')
    const bare = addNeverRule('---\n---\n## Rules', 'Gmail')
    expect(bare.ok && bare.text).toBe('---\n---\n## Rules\n- never suggest on: Gmail\n')
    expect(addNeverRule(SPEC_FILE, 'Chase, Gmail').ok).toBe(false)
    expect(addNeverRule(SPEC_FILE, 'https://x.com').ok).toBe(false)
    expect(addNeverRule('---\n---\n## Nope\n', 'Gmail').ok).toBe(false)
  })
})

describe('tombstones', () => {
  it('are exactly the ids of the noticed lines the user deleted (property)', () => {
    fc.assert(
      fc.property(docArb, fc.array(fc.boolean(), { minLength: 8, maxLength: 8 }), (doc, drop) => {
        const kept = doc.noticed.filter((_, i) => !drop[i])
        const removed = doc.noticed.filter((_, i) => drop[i]).map((l) => l.id)
        const r = tombstonesFromEdit(doc.noticed.map((l) => l.id), formatHabits({ ...doc, noticed: kept }))
        if (!r.ok) throw new Error(r.error)
        expect(new Set(r.tombstones)).toEqual(new Set(removed))
      }),
    )
  })

  it('a file that does not parse forgets nothing', () => {
    expect(tombstonesFromEdit(['h-3f2a'], '---\n---\n## Notes\n').ok).toBe(false)
  })

  it('deleting the whole section forgets every line in it; editing a line\'s words forgets nothing', () => {
    const ids = ['h-3f2a', 'h-91bc', 'h-c07d']
    const gone = tombstonesFromEdit(ids, SPEC_FILE.slice(0, SPEC_FILE.indexOf('## What Klip noticed')))
    expect(gone.ok && gone.tombstones).toEqual(ids)
    const edited = tombstonesFromEdit(ids, SPEC_FILE.replace('Monday mornings', 'Mondays'))
    expect(edited.ok && edited.tombstones).toEqual([])
  })

  it('a tombstoned habit is left out when the file is written again', () => {
    const s = summarize(Array.from({ length: 6 }, (_, w) => run(day(w * 7, '09:04'))), day(42))
    const id = s.habits[0]!.id
    const a = regenerateHabits(null, s, NAMES, day(42))
    const b = regenerateHabits(null, s, NAMES, day(42), new Set([id]))
    expect(a.ok && a.text).toContain(`[${id}]`)
    expect(b.ok && b.text).not.toContain(`[${id}]`)
  })
})

describe('the sentences Klip writes', () => {
  it('match the spec, from six weeks of Monday-morning runs', () => {
    const log = [{ ...run(day(0, '09:04')), why: 'offer' as const }, ...Array.from({ length: 5 }, (_, w) => run(day((w + 1) * 7, '09:04')))]
    const r = regenerateHabits(null, summarize(log, day(42)), NAMES, day(42, '09:30'))
    if (!r.ok) throw new Error(r.error)
    expect(r.text).toMatch(/- \[h-[0-9a-f]{4}\] You run "Weekly report" on Monday mornings, usually in Gmail\. 6 runs, last Oct 12\. It started as an offer you accepted\.\n/)
    expect(r.text).toContain('- Weekly report: 6 runs, 6 done. Last run Oct 12 by hand, in Gmail.\n')
    expect(r.text.startsWith('---\nupdated: 2026-10-19 09:30\n---\n\n## Rules\n<!-- Yours. Klip obeys these and never rewrites them. -->\n\n## What Klip noticed\n')).toBe(true)
    expect(r.text).toContain(NOTICED_HINT)
  })

  it('leave out a Routine that was deleted while its habit still exists', () => {
    const log = Array.from({ length: 4 }, (_, w) => run(day(w * 7), 'gone'))
    const s = summarize(log, day(30))
    expect(s.habits).toHaveLength(1)
    const doc = habitsDoc(s, NAMES, { rules: DEFAULT_RULES, now: day(30) })
    expect(doc.noticed).toEqual([])
    expect(doc.routines).toEqual([])
  })

  it('tell two Routines with the same name apart by their ids', () => {
    const names: DocNames = { routines: new Map([['report-a', 'Report'], ['report-b', 'report']]) }
    const log = [...[0, 7, 14].map((d) => run(day(d), 'report-a')), ...[1, 8, 15].map((d) => run(day(d, '14:00'), 'report-b'))]
    const doc = habitsDoc(summarize(log, day(20)), names, { rules: DEFAULT_RULES, now: day(20) })
    expect(doc.noticed.map((l) => l.text).join('\n')).toContain('"Report (report-a)"')
    expect(doc.noticed.map((l) => l.text).join('\n')).toContain('"report (report-b)"')
    expect(new Set(doc.noticed.map((l) => l.id)).size).toBe(2)
  })

  it('never write a name shaped like a URL, a path or a secret, so the file always reads back', () => {
    const names: DocNames = { routines: new Map([['a', 'https://bank.example/acct'], ['b', 'password: hunter2'], ['c', '/Users/me/tax.pdf']]) }
    const log = ['a', 'b', 'c'].flatMap((id) => [0, 7, 14].map((d) => run(day(d), id)))
    const r = regenerateHabits(null, summarize(log, day(20)), names, day(20))
    if (!r.ok) throw new Error(r.error)
    expect(r.text).not.toMatch(/bank\.example|hunter2|tax\.pdf/)
    expect(r.text).toContain('"a"')
  })
})

describe('privacy sentinel', () => {
  // Things that must never reach the log, habits.md, or anything built from them.
  const SENTINELS = ['Q3 layoffs plan — Confidential', 'https://bank.example.com/acct/12345', '/Users/donald/Secret/tax-2026.pdf', 'Draft my resignation letter to Pat', 'clipboard 4111 1111 1111 1111', 'Inbox (3) - zorblax@example.com']
  const MARKERS = ['layoffs', 'bank.example', 'tax-2026', 'resignation', '4111', 'zorblax']

  it('no window title, URL, prompt or clipboard text gets through any record field, the log, the summary or habits.md', () => {
    const raw: unknown[] = []
    for (const s of SENTINELS) {
      raw.push({ at: '2026-11-16T09:04', kind: 'visit', where: `site:${s}` })
      raw.push({ at: '2026-11-16T09:04', kind: 'visit', where: `app:${s}` })
      raw.push({ at: '2026-11-16T09:04', kind: 'routine_run', routine: s, why: 'manual', outcome: 'done' })
      raw.push({ at: s, kind: 'visit', where: 'app:com.apple.Safari' })
      raw.push({ at: '2026-11-16T09:04', kind: s, where: 'app:com.apple.Safari' })
      raw.push({ at: '2026-11-16T09:04', kind: 'offer_answer', routine: 'weekly-report', answer: s })
      for (const field of ['title', 'url', 'prompt', 'clipboard', 'text', 'answerText', 'file']) {
        raw.push({ at: '2026-11-16T09:04', kind: 'routine_run', routine: 'weekly-report', why: 'manual', outcome: 'done', [field]: s })
      }
    }
    // Shape alone already rejects every one of these, and the service also passes the watch list.
    const results = raw.map((v) => parseRecord(v))
    expect(raw.filter((_, i) => results[i]!.ok)).toEqual([])
    expect(raw.filter((v) => parseRecord(v, { labels: ['Gmail'] }).ok)).toEqual([])
    // Errors name the field, never the value.
    for (const r of results) if (!r.ok) for (const m of MARKERS) expect(r.error).not.toContain(m)

    // The service's path: front app plus a site that may be a title; only watch-list labels survive.
    const good: HabitRecord[] = []
    for (const [i, s] of SENTINELS.entries()) {
      const where = whereFor({ bundleId: 'com.apple.Safari', site: s }, ['Gmail'])
      expect(where).toBe('app:com.apple.Safari')
      for (const w of [0, 7, 14]) good.push({ at: day(w + i, '09:00'), kind: 'routine_run', routine: 'weekly-report', why: 'manual', outcome: 'done', where: where! })
      good.push({ at: day(i, '09:01'), kind: 'visit', where: where! })
    }
    const log = parseLog([...good.map((r) => formatRecord(r)), ...raw.map((v) => JSON.stringify(v))].join('\n'), { labels: ['Gmail'] })
    expect(log.records).toEqual(good)
    const summary = summarize(log.records, day(30))
    const file = regenerateHabits(null, summary, NAMES, day(30))
    if (!file.ok) throw new Error(file.error)
    const outputs = [JSON.stringify(log), JSON.stringify(summary), file.text, ...log.records.map((r) => formatRecord(r))].join('\n')
    for (const m of MARKERS) expect(outputs).not.toContain(m)
  })
})
