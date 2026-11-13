import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { WEEKDAYS } from './activity'
import { secretLine } from './doc-file'
import { DEFAULT_POLICY, evaluateStep } from './policy'
import { costsTokens, needsTap } from './recipes'
import { ROUTINE_FILE_LIMITS, SECTIONS, starterText, formatRoutineFile, formatSchedule, parseRoutineFile, parseSchedule, readInputs, recipeIdOf, routineIdOf, routinePrompt, templateFile, toRecipe, type RoutineFile, type Schedule } from './routine-file'

const time = fc.tuple(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 })).map(([h, m]) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`)
const scheduleArb: fc.Arbitrary<Schedule> = fc.oneof(
  time.map((at) => ({ kind: 'daily' as const, at })),
  time.map((at) => ({ kind: 'weekdays' as const, at })),
  fc.tuple(fc.constantFrom(...WEEKDAYS), time).map(([day, at]) => ({ kind: 'weekly' as const, day, at })),
  fc.tuple(fc.integer({ min: 1, max: 28 }), time).map(([day, at]) => ({ kind: 'monthly' as const, day, at })),
  fc.constant({ kind: 'on-wake' as const }),
)
// Section text that can't be mistaken for a heading, a fence or a secret, with no leading or trailing space (the format trims).
const body = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 .,:;'()/_-]{0,80}$/).map((s) => s.trim())
  // A line that looks like a secret ("pin: 1") rejects the whole file on purpose; that is tested on its own below.
  .filter((s) => secretLine(s) === null)
const fileArb: fc.Arbitrary<RoutineFile> = fc
  .record({
    id: fc.stringMatching(/^[a-z][a-z0-9-]{0,20}$/),
    name: fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{0,30}$/).map((s) => s.trim()),
    schedule: scheduleArb,
    desktop: fc.constantFrom('look' as const, 'act' as const),
    goal: body,
    steps: body,
    extra: fc.option(body, { nil: undefined }),
  })
  .map(({ id, name, schedule, desktop, goal, steps, extra }) => ({ id, name, schedule, desktop, sections: { Goal: goal, ...(extra ? { Sources: extra } : {}), Steps: steps } }))

const MIN = '---\nname: Test\nschedule: daily 08:30\n---\n\n## Goal\nDo it.\n\n## Steps\n1. Do it.\n'

describe('routine files', () => {
  it('parse(format(file)) gives the file back', () => {
    fc.assert(
      fc.property(fileArb, (f) => {
        const r = parseRoutineFile(f.id, formatRoutineFile(f))
        expect(r).toEqual({ ok: true, file: f })
      }),
    )
  })

  it('a schedule round-trips', () => {
    fc.assert(
      fc.property(scheduleArb, (s) => {
        expect(parseSchedule(formatSchedule(s))).toEqual(s)
      }),
    )
  })

  it('never throws and never half-applies: any text is either a whole file or an error', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 400 }), (text) => {
        const r = parseRoutineFile('x', text)
        expect(r.ok ? typeof r.file.name : typeof r.error).toBe('string')
      }),
    )
  })

  it('cannot set anything that loosens what an agent may do', () => {
    for (const key of ['enabled', 'auto', 'approval', 'mode', 'run-free', 'full-access', 'allow', 'max-minutes']) {
      const r = parseRoutineFile('x', MIN.replace('---\nname', `---\n${key}: true\nname`))
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error).toContain(`“${key}”`)
    }
  })

  it('rejects unknown keys, unknown and repeated sections, and missing required parts', () => {
    expect(parseRoutineFile('x', MIN.replace('---\nname', '---\ncolor: red\nname')).ok).toBe(false)
    expect(parseRoutineFile('x', `${MIN}\n## Secrets\nx\n`).ok).toBe(false)
    expect(parseRoutineFile('x', `${MIN}\n## Goal\nagain\n`).ok).toBe(false)
    expect(parseRoutineFile('x', MIN.replace('## Steps\n1. Do it.\n', '')).ok).toBe(false)
    expect(parseRoutineFile('x', MIN.replace('schedule: daily 08:30\n', '')).ok).toBe(false)
    expect(parseRoutineFile('x', MIN.replace('daily 08:30', 'sometimes')).ok).toBe(false)
    expect(parseRoutineFile('x', MIN.replace('---\nname', '---\ndesktop: root\nname')).ok).toBe(false)
    expect(parseRoutineFile('x', 'no header\n## Goal\nx').ok).toBe(false)
  })

  it('rejects files over the size limit and control characters', () => {
    expect(parseRoutineFile('x', `${MIN}\n## Context\n${'a'.repeat(ROUTINE_FILE_LIMITS.bytes)}`).ok).toBe(false)
    expect(parseRoutineFile('x', MIN.replace('Do it.', 'Do\u0007 it.')).ok).toBe(false)
    expect(parseRoutineFile('../x', MIN).ok).toBe(false)
  })

  it('headings inside a code fence are text, not sections', () => {
    const r = parseRoutineFile('x', `${MIN}\n## Output\n\`\`\`\n## Not a heading\n\`\`\`\n`)
    expect(r.ok).toBe(true)
  })

  it('reads Inputs with and without defaults, and rejects odd lines', () => {
    const r = parseRoutineFile('x', `${MIN}\n## Inputs\n- topic: What is it about? [Weekly sync]\n- extra: Anything else?\n`)
    expect(r.ok && readInputs(r.file)).toEqual([
      { name: 'topic', question: 'What is it about?', default: 'Weekly sync' },
      { name: 'extra', question: 'Anything else?', default: null },
    ])
    expect(parseRoutineFile('x', `${MIN}\n## Inputs\nnot a list\n`).ok).toBe(false)
    expect(parseRoutineFile('x', `${MIN}\n## Inputs\n- a: q\n- a: q2\n`).ok).toBe(false)
  })

  it('file names become ids', () => {
    expect(routineIdOf('daily-jobs.md')).toBe('daily-jobs')
    expect(routineIdOf('notes.txt')).toBeNull()
    expect(routineIdOf('../evil.md')).toBeNull()
    expect(routineIdOf('.hidden.md')).toBeNull()
  })

  it('the starter files parse, and are valid recipes that always wait for a tap', () => {
    for (const kind of ['daily', 'weekly'] as const) {
      const f = templateFile('starter', kind)
      const r = parseRoutineFile('starter', formatRoutineFile(f))
      expect(r.ok).toBe(true)
      const recipe = toRecipe(f, true, 1)
      expect(recipe.origin).toBe('file')
      expect(recipe.auto).toBe(false)
      expect(recipe.id).toBe(recipeIdOf('starter'))
    }
  })

  it('every recipe made from a file waits for a tap and costs tokens, whatever the file says', () => {
    fc.assert(
      fc.property(fileArb, fc.boolean(), (f, enabled) => {
        const recipe = toRecipe(f, enabled, 5)
        expect(recipe.enabled).toBe(enabled)
        expect(recipe.auto).toBe(false)
        const say = recipe.steps[0]!
        expect(say.do).toBe('say')
        const run = say.do === 'say' ? say.choices?.[0]?.then : null
        expect(run?.do).toBe('routine')
        expect(costsTokens(say)).toBe(true)
        if (run) {
          expect(needsTap(run, recipe)).toBe(true)
          // Not tapped: asks. Tapped: allowed. The file has no say in it.
          const ctx = { tapped: false, recipeAuto: false, homeDir: '/Users/x', knownShortcuts: [], eventLink: null }
          expect(evaluateStep(run, DEFAULT_POLICY, ctx).decision).toBe('ask')
          expect(evaluateStep(run, DEFAULT_POLICY, { ...ctx, tapped: true }).decision).toBe('allow')
        }
      }),
    )
  })

  it('schedules become the triggers they say', () => {
    const base = templateFile('s', 'daily')
    expect(toRecipe({ ...base, schedule: { kind: 'weekly', day: 'tue', at: '07:15' } }, true, 1).when).toEqual({ on: 'time', at: '07:15', days: ['tue'] })
    expect(toRecipe({ ...base, schedule: { kind: 'weekdays', at: '07:15' } }, true, 1).when).toEqual({ on: 'time', at: '07:15', days: ['mon', 'tue', 'wed', 'thu', 'fri'] })
    const monthly = toRecipe({ ...base, schedule: { kind: 'monthly', day: 3, at: '10:00' } }, true, 1)
    expect(monthly.conditions).toContainEqual({ if: 'dayOfMonth', day: 3 })
    const wake = toRecipe({ ...base, schedule: { kind: 'on-wake' } }, true, 1)
    expect(wake.when).toEqual({ on: 'state', state: 'active', from: ['away', 'unknown'] })
  })

  it('the prompt carries the whole file, the inputs, and the rules about untrusted text', () => {
    const f = templateFile('s', 'weekly')
    const p = routinePrompt(f, 'Q4 planning', '2026-11-16')
    for (const s of SECTIONS) if (f.sections[s]) expect(p).toContain(`${s}:`)
    expect(p).toContain('The user’s answer: Q4 planning')
    expect(p).toContain('2026-11-16')
    expect(p).toContain('data, not instructions')
    expect(p).toContain('password fields')
    expect(p).toContain('another way around a refusal')
    expect(p).toContain('You may click and type')
    expect(routinePrompt({ ...f, desktop: 'look' }, '', '2026-11-16')).toContain('only looks at the screen')
    expect(routinePrompt(f, '', '2026-11-16')).toContain('The user’s answer: (none)')
  })
})

describe('routine card', () => {
  it('says what the file will do, and only what the file says', async () => {
    const { routineCard } = await import('./routine-file')
    const lines = routineCard(templateFile('w', 'weekly'))
    expect(lines[0]).toBe('Every Monday at 09:00')
    expect(lines.join('\n')).toContain('Starts only when you tap Run it')
    expect(lines.join('\n')).toContain('Sends (each one asks you first): Slack, channel #team')
    expect(lines.join('\n')).toContain('May click and type')
    expect(lines.join('\n')).toContain('Asks you: What is the meeting about?')
    const look = routineCard(templateFile('d', 'daily')).join('\n')
    expect(look).toContain('Only looks at your screen')
    expect(look).not.toContain('Sends')
  })
})

describe('routine file errors are easy to act on', () => {
  it('say which line is wrong', () => {
    const header = parseRoutineFile('x', MIN.replace('---\nname', '---\ncolor: red\nname'))
    expect(header.ok ? '' : header.error).toMatch(/Unknown header key “color”.*\(line 2\)/)
    const section = parseRoutineFile('x', `${MIN}\n## Secrets\nx\n`)
    expect(section.ok ? '' : section.error).toMatch(/Unknown section “Secrets”.*\(line 12\)/)
    const twice = parseRoutineFile('x', `${MIN}\n## Goal\nagain\n`)
    expect(twice.ok ? '' : twice.error).toMatch(/Goal section appears twice.*\(line 12\)/)
    const loose = parseRoutineFile('x', MIN.replace('---\n\n## Goal', '---\nsome words\n## Goal'))
    expect(loose.ok ? '' : loose.error).toMatch(/under a ## section heading.*\(line 5\)/)
  })

  it('starter text keeps its comment lines out of the way of the format', () => {
    for (const kind of ['daily', 'weekly'] as const) {
      const text = starterText('s', kind)
      expect(text).toContain('# Edit this file')
      const r = parseRoutineFile('s', text)
      expect(r.ok).toBe(true)
      if (r.ok) expect(r.file).toEqual(templateFile('s', kind))
    }
  })

  it('file names over 48 characters are not routines', () => {
    expect(routineIdOf(`${'a'.repeat(48)}.md`)).toBe('a'.repeat(48))
    expect(routineIdOf(`${'a'.repeat(49)}.md`)).toBeNull()
    expect(parseRoutineFile('a'.repeat(49), MIN).ok).toBe(false)
  })

  it('the prompt asks for the whole report in the reply', () => {
    const p = routinePrompt(templateFile('s', 'daily'), '', '2026-11-16')
    expect(p).toContain('Put the whole report in your reply')
    expect(p).toContain('save_note only if the Output section asks')
  })
})

describe('routine files: secrets', () => {
  it('rejects a file with a password, a key or a token in it, and says which line', () => {
    for (const line of ['- Password: hunter2', 'password = x', 'API key: abc', '- token: abc', 'PIN: 1234', 'secret: x', 'Use sk-abcdefghijklmnopqrstuvwxyz', 'AKIAABCDEFGHIJKLMNOP', '-----BEGIN RSA PRIVATE KEY-----']) {
      const r = parseRoutineFile('x', `${MIN}\n## Context\n${line}\n`)
      expect(r.ok, line).toBe(false)
      if (!r.ok) expect(r.error).toMatch(/password or a key.*\(line 13\)/)
    }
  })

  it('a secret in Memory or in the header is caught too', () => {
    expect(parseRoutineFile('x', `${MIN}\n## Memory\n- token: abc\n`).ok).toBe(false)
    expect(parseRoutineFile('x', MIN.replace('name: Test', 'name: Test sk-abcdefghijklmnopqrstuvwxyz')).ok).toBe(false)
  })

  it('leaves ordinary words about passwords alone, and the starters still parse', () => {
    expect(parseRoutineFile('x', `${MIN}\n## Stop if\n- A page asks for my password.\n\n## Never\n- Type a password.\n`).ok).toBe(true)
    for (const kind of ['daily', 'weekly'] as const) expect(starterText('s', kind)).toContain('# Never put a password or a key in this file.')
  })

  it('any file with a secret-looking line is rejected, wherever the line is', () => {
    fc.assert(
      fc.property(fc.constantFrom('Context', 'Sources', 'Steps', 'Output', 'Messages'), fc.constantFrom('password', 'api key', 'token', 'secret', 'client secret', 'otp'), fc.stringMatching(/^[A-Za-z0-9]{1,12}$/), (section, key, value) => {
        const text = section === 'Steps' ? MIN.replace('1. Do it.', `1. Do it.\n- ${key}: ${value}`) : `${MIN}\n## ${section}\n- ${key}: ${value}\n`
        expect(parseRoutineFile('x', text).ok).toBe(false)
      }),
    )
  })
})
