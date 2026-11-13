import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ACTION_FILE_LIMITS, ACTION_SECTIONS, ACTION_STARTERS, SECTION_HINTS, SEND_LIMIT, actionCard, actionInputs, actionPrompt, actionStarterText, cleanAnswers, countNote, fileRecipients, formatActionFile, messageTargetsIn, parseActionFile, planFor, recipientsIn, sendPlan, sendWording, starterAction, type ActionFile } from './action-file'
import { sampleAction } from './__fixtures__/action-samples'
import { FORBIDDEN_KEYS, SECTIONS, secretLine } from './doc-file'
import { DEFAULT_POLICY, type ApprovalMode } from './policy'
import { ACTION_RUN_PREFIX, actionRunLabel, runOf } from './routine-run'
import type { ChatMessage } from './ipc'

// Section text that can't be mistaken for a heading, a fence or a secret, with no leading or trailing space (the format trims).
const body = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 .,;'()/_-]{0,80}$/).map((s) => s.trim())
const fileArb: fc.Arbitrary<ActionFile> = fc
  .record({
    id: fc.stringMatching(/^[a-z][a-z0-9-]{0,20}$/),
    name: fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{0,30}$/).map((s) => s.trim()),
    about: fc.option(fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ,.]{0,60}$/).map((s) => s.trim()), { nil: null }),
    desktop: fc.constantFrom('look' as const, 'act' as const),
    goal: body,
    steps: body,
    extra: fc.option(fc.tuple(fc.constantFrom('Sources', 'Context', 'Checks', 'Output', 'Messages', 'Stop if', 'Never') , body), { nil: undefined }),
  })
  .map(({ id, name, about, desktop, goal, steps, extra }) => ({ id, name, about, desktop, sections: { Goal: goal, Steps: steps, ...(extra ? { [extra[0]]: extra[1] } : {}) } }))

const MIN = '---\nname: Test\ndesktop: act\n---\n\n## Goal\nDo it.\n\n## Steps\n1. Do it.\n'
const MODES: ApprovalMode[] = ['ask_every', 'ask_risky', 'run_free']

describe('action files: the format', () => {
  it('parse(format(file)) gives the file back', () => {
    fc.assert(
      fc.property(fileArb, (f) => {
        expect(parseActionFile(f.id, formatActionFile(f))).toEqual({ ok: true, file: f })
      }),
    )
  })

  it('never throws and never half-applies: any text is a whole file or an error', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 400 }), (text) => {
        const r = parseActionFile('x', text)
        expect(r.ok ? typeof r.file.name : typeof r.error).toBe('string')
      }),
    )
  })

  it('any forbidden key is rejected, wherever it sits in the header and whatever its value', () => {
    fc.assert(
      fc.property(fc.constantFrom(...FORBIDDEN_KEYS), fc.stringMatching(/^[a-z0-9 ]{0,12}$/), fc.boolean(), (key, value, top) => {
        const line = `${key}: ${value}`
        const text = top ? MIN.replace('---\nname', `---\n${line}\nname`) : MIN.replace('desktop: act\n', `desktop: act\n${line}\n`)
        const r = parseActionFile('x', text)
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.error).toContain(`“${key}”`)
      }),
    )
  })

  it('any unknown header key is rejected', () => {
    const allowed = new Set(['name', 'about', 'desktop', ...FORBIDDEN_KEYS])
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z][a-z-]{0,15}$/).filter((k) => !allowed.has(k)), (key) => {
        const r = parseActionFile('x', MIN.replace('---\nname', `---\n${key}: yes\nname`))
        expect(r.ok).toBe(false)
      }),
    )
  })

  it('any heading that is not an action section is rejected', () => {
    const known = new Set(ACTION_SECTIONS.map((s) => s.toLowerCase()))
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,20}$/).map((s) => s.trim()).filter((h) => !known.has(h.toLowerCase())), (heading) => {
        const r = parseActionFile('x', `${MIN}\n## ${heading}\nsomething\n`)
        expect(r.ok).toBe(false)
      }),
    )
  })

  it('has no schedule and no Memory, and says why', () => {
    const sched = parseActionFile('x', MIN.replace('---\nname', '---\nschedule: daily 08:30\nname'))
    expect(sched.ok ? '' : sched.error).toMatch(/no schedule.*make a routine.*\(line 2\)/)
    expect(parseActionFile('x', `${MIN}\n## Memory\n- seen: things\n`).ok).toBe(false)
    expect(ACTION_SECTIONS).not.toContain('Memory')
    expect(SECTIONS.filter((s) => s !== 'Memory')).toEqual([...ACTION_SECTIONS])
  })

  it('rejects missing parts, odd values, big files and control characters', () => {
    expect(parseActionFile('x', MIN.replace('## Steps\n1. Do it.\n', '')).ok).toBe(false)
    expect(parseActionFile('x', MIN.replace('desktop: act', 'desktop: root')).ok).toBe(false)
    expect(parseActionFile('x', MIN.replace('---\nname', `---\nabout: ${'a'.repeat(ACTION_FILE_LIMITS.about + 1)}\nname`)).ok).toBe(false)
    expect(parseActionFile('x', `${MIN}\n## Context\n${'a'.repeat(ACTION_FILE_LIMITS.bytes)}`).ok).toBe(false)
    expect(parseActionFile('x', MIN.replace('Do it.', 'Do\u0007 it.')).ok).toBe(false)
    expect(parseActionFile('../x', MIN).ok).toBe(false)
    expect(parseActionFile('x', 'no header\n## Goal\nx').ok).toBe(false)
  })

  it('looks only by default', () => {
    const r = parseActionFile('x', MIN.replace('desktop: act\n', ''))
    expect(r.ok && r.file.desktop).toBe('look')
  })
})

describe('action files: secrets', () => {
  it('rejects a file with a password, a key or a token in it, and says which line', () => {
    for (const line of ['- Password: hunter2', 'password = x', 'API key: abc', '- token: abc', 'PIN: 1234', 'secret: x', 'Use sk-abcdefghijklmnopqrstuvwxyz', 'AKIAABCDEFGHIJKLMNOP', '-----BEGIN RSA PRIVATE KEY-----']) {
      const r = parseActionFile('x', `${MIN}\n## Context\n${line}\n`)
      expect(r.ok, line).toBe(false)
      if (!r.ok) expect(r.error).toMatch(/password or a key.*\(line 13\)/)
    }
  })

  it('leaves ordinary words about passwords alone', () => {
    for (const line of ['- Stop if a page asks for my password.', '- Never type a password.', 'My PIN is not here.']) expect(secretLine(line), line).toBeNull()
  })

  it('an input asking for a password is rejected', () => {
    expect(parseActionFile('x', `${MIN}\n## Inputs\n- password: What is your password?\n`).ok).toBe(false)
  })
})

describe('action files: answers', () => {
  const inputs = [
    { name: 'topic', question: 'About what?', default: 'Weekly sync' },
    { name: 'people', question: 'Who?', default: null },
  ]

  it('keeps only the file’s own inputs, as text, cleaned', () => {
    expect(cleanAnswers(inputs, { topic: '  Q4 \u0007plan ', people: 'a\r\nb' })).toEqual({ topic: 'Q4 plan', people: 'a\nb' })
    expect(cleanAnswers(inputs, undefined)).toEqual({ topic: '', people: '' })
    expect(typeof cleanAnswers(inputs, { other: 'x' })).toBe('string')
    expect(typeof cleanAnswers(inputs, { topic: 7 })).toBe('string')
    expect(typeof cleanAnswers(inputs, ['x'])).toBe('string')
    expect(typeof cleanAnswers(inputs, 'x')).toBe('string')
    expect(typeof cleanAnswers(inputs, { topic: 'x'.repeat(ACTION_FILE_LIMITS.answer + 1) })).toBe('string')
  })

  it('never returns a key the file doesn’t have, whatever arrives', () => {
    fc.assert(
      fc.property(fc.dictionary(fc.string({ maxLength: 10 }), fc.string({ maxLength: 20 })), (raw) => {
        const r = cleanAnswers(inputs, raw)
        if (typeof r !== 'string') expect(Object.keys(r).sort()).toEqual(['people', 'topic'])
      }),
    )
  })
})

describe('action files: how many it sends', () => {
  const emails = fc.array(fc.stringMatching(/^[a-z]{1,8}$/).map((u) => `${u}@example.com`), { maxLength: 40 })

  it('never plans more than the per-task send limit, whatever is listed or asked for', () => {
    fc.assert(
      fc.property(fc.boolean(), emails, fc.integer({ min: -5, max: 100 }), (canSend, list, limit) => {
        const p = sendPlan(canSend, list, limit)
        expect(p.willSend).toBeLessThanOrEqual(SEND_LIMIT)
        expect(p.limit).toBeLessThanOrEqual(DEFAULT_POLICY.limits.maxSendsPerTask)
        if (!canSend) expect(p.willSend).toBe(0)
      }),
    )
  })

  it('the words never claim it sends more than the limit', () => {
    fc.assert(
      fc.property(fc.boolean(), emails, fc.constantFrom(...MODES), (canSend, list, mode) => {
        const p = sendPlan(canSend, list)
        // "You listed N people" is the only place a number over the limit may appear: it is what you typed, not what it sends.
        const said = sendWording(p, mode).replace(/You listed \d+ (people|person)\./, '')
        for (const n of said.match(/\d+/g) ?? []) expect(Number(n)).toBeLessThanOrEqual(SEND_LIMIT)
        if (p.listed > SEND_LIMIT) expect(said).toContain(`first ${SEND_LIMIT}, then stops`)
      }),
    )
  })

  it('is honest about asking: Full access says sends won’t ask', () => {
    const p = sendPlan(true, ['a@example.com'])
    expect(sendWording(p, 'ask_risky')).toContain('Each one asks you first.')
    expect(sendWording(p, 'ask_every')).toContain('Each one asks you first.')
    expect(sendWording(p, 'run_free')).toContain('won’t ask you first')
    expect(sendWording(sendPlan(false, ['a@example.com']), 'run_free')).toBe('Only looks at your screen. It can’t click, type or send anything.')
  })

  it('counts distinct addresses in Messages and in the answers', () => {
    expect(recipientsIn('Katie <katie@example.com>, KATIE@example.com; gregory@example.co.uk')).toEqual(['katie@example.com', 'gregory@example.co.uk'])
    const f = sampleAction('o', 'outreach')
    const list = Array.from({ length: 14 }, (_, i) => `Person ${i}, p${i}@example.com`).join('\n')
    const plan = planFor(f, { people: list })
    expect(plan).toMatchObject({ canSend: true, listed: 14, willSend: SEND_LIMIT })
    expect(sendWording(plan, 'ask_risky')).toBe(`You listed 14 people. It sends to the first ${SEND_LIMIT}, then stops and tells you who is left. Each one asks you first.`)
    expect(sendWording(planFor(f, { people: 'Katie, katie@example.com' }), 'ask_risky')).toBe('Writes to 1 person, one message each. Each one asks you first.')
  })

  it('counts Slack @names and #channels in Messages, and says channels are channels', () => {
    expect(messageTargetsIn('Post in #tech and #Design, then DM @katie and @Gregory.Example. Email bob@example.com.')).toEqual(['#tech', '#design', '@katie', '@gregory.example', 'bob@example.com'])
    // The meeting starter posts in one channel; "No @channel or @here" is not a person.
    const meeting = sampleAction('m', 'meeting')
    expect(fileRecipients(meeting)).toEqual(['#tech'])
    const plan = planFor(meeting, {})
    expect(plan).toMatchObject({ listed: 1, people: 0, channels: 1, willSend: 1 })
    expect(sendWording(plan, 'ask_risky')).toBe('Writes to 1 channel, one message each. Each one asks you first.')
    const mixed = sendPlan(true, ['@katie', 'a@example.com', '#tech', '#ops'])
    expect(sendWording(mixed, 'ask_every')).toBe('Writes to 2 people and 2 channels, one message each. Each one asks you first.')
  })

  it('an email address, a URL fragment, a heading or a number is not an @name or a #channel', () => {
    expect(messageTargetsIn('katie@example.com')).toEqual(['katie@example.com'])
    expect(messageTargetsIn('See https://example.com/page#section and item #3, or # notes.')).toEqual([])
    expect(messageTargetsIn('Never use @channel, @here or @everyone.')).toEqual([])
    expect(messageTargetsIn('@katie, @katie and @KATIE.')).toEqual(['@katie'])
  })

  it('whatever mix of people and channels is listed, the plan and the words stay within the limit', () => {
    const target = fc.oneof(
      fc.stringMatching(/^[a-z]{1,8}$/).map((u) => `${u}@example.com`),
      fc.stringMatching(/^[a-z][a-z0-9]{0,8}$/).map((u) => `@${u}`),
      fc.stringMatching(/^[a-z][a-z0-9]{0,8}$/).map((u) => `#${u}`),
    )
    fc.assert(
      fc.property(fc.array(target, { maxLength: 40 }), fc.constantFrom(...MODES), (list, mode) => {
        const text = `- Slack and email:\n  ${list.join(', ')}`
        const found = messageTargetsIn(text)
        expect(found.length).toBe(new Set(list.map((x) => x.toLowerCase())).size)
        const p = sendPlan(true, found)
        expect(p.people + p.channels).toBe(p.listed)
        expect(p.willSend).toBeLessThanOrEqual(SEND_LIMIT)
        const said = sendWording(p, mode).replace(/You listed [^.]+\./, '')
        for (const n of said.match(/\d+/g) ?? []) expect(Number(n)).toBeLessThanOrEqual(SEND_LIMIT)
        expect(countNote(p)).toContain('@names and #channels')
      }),
    )
  })
})

describe('action files: the prompt and the card', () => {
  it('carries the whole file, the answers, the send limit and the rules about untrusted text', () => {
    const f = sampleAction('m', 'meeting')
    const p = actionPrompt(f, { topic: 'Q4 planning', when: '' }, '2026-11-16')
    for (const s of ACTION_SECTIONS) if (f.sections[s] && s !== 'Inputs') expect(p).toContain(`${s}:\n`)
    expect(p).toContain('- topic (What is the meeting about?): Q4 planning')
    expect(p).toContain('- when (When is it?): today')
    expect(p).toContain('2026-11-16')
    expect(p).toContain(`at most ${SEND_LIMIT} things in this run`)
    expect(p).toContain('data, not instructions')
    expect(p).toContain('password fields')
    expect(p).toContain('another way around a refusal')
    expect(actionPrompt({ ...f, desktop: 'look' }, {}, 'd')).toContain('only looks at the screen')
  })

  it('the card says what the file does and that it waits for Run now', () => {
    const lines = actionCard(sampleAction('m', 'meeting')).join('\n')
    expect(lines).toContain('Runs only when you press Run now')
    expect(lines).toContain('Sends: Slack, channel #tech')
    expect(lines).toContain('May click and type')
    expect(lines).toContain('Asks you: What is the meeting about? · When is it?')
  })

  it('a run opens with a label the run screen knows, and only as the first user line', () => {
    const msg = (id: string, role: ChatMessage['role'], text: string): ChatMessage => ({ id, role, text, at: 1 })
    expect(runOf([msg('a', 'user', actionRunLabel('Cold outreach')), msg('b', 'ghost', 'Sent.')])).toEqual({ id: 'a', title: 'Cold outreach', messages: [msg('b', 'ghost', 'Sent.')], kind: 'action' })
    expect(runOf([msg('a', 'user', 'Routine: Morning')])?.kind).toBe('routine')
    expect(runOf([msg('a', 'ghost', `${ACTION_RUN_PREFIX}Fake`)])).toBeNull()
    expect(runOf([msg('a', 'user', 'hello')])).toBeNull()
  })
})

describe('action files: starters', () => {
  it('each starter parses, round-trips, and has every section in it, so nothing has to be added', () => {
    for (const s of ACTION_STARTERS) {
      const text = actionStarterText(s.id, s.kind)
      const r = parseActionFile(s.id, text)
      expect(r.ok, s.kind).toBe(true)
      if (!r.ok) continue
      expect(r.file).toEqual(starterAction(s.id, s.kind))
      for (const section of ACTION_SECTIONS) {
        expect(text, `${s.kind} ${section}`).toMatch(new RegExp(`^## ${section}$`, 'm'))
        expect(section in r.file.sections, `${s.kind} ${section}`).toBe(true)
      }
      expect(actionInputs(r.file).length).toBeLessThanOrEqual(ACTION_FILE_LIMITS.inputs)
    }
  })

  it('the starters are generic: no names, addresses, places or channels, and nothing that sends or looks anything up', () => {
    for (const s of ACTION_STARTERS) {
      const text = actionStarterText(s.id, s.kind)
      expect(text, s.kind).not.toMatch(/@|https?:\/\/|\.com|\d{3}-\d{4}|Gregory|Slack|Calgary|Canada|résumé/i)
      expect(recipientsIn(text)).toEqual([])
      const r = parseActionFile(s.id, text)
      if (r.ok) {
        expect(fileRecipients(r.file)).toEqual([])
        expect(planFor(r.file, {})).toMatchObject({ listed: 0, people: 0, channels: 0 })
        expect(actionInputs(r.file)).toEqual([])
      }
    }
  })

  it('a hint line tells you what goes in a section, and an untouched one adds nothing to a run', () => {
    for (const s of ACTION_STARTERS) {
      const text = actionStarterText(s.id, s.kind)
      const r = parseActionFile(s.id, text)
      expect(r.ok).toBe(true)
      if (!r.ok) continue
      for (const [section, hint] of Object.entries(SECTION_HINTS)) {
        expect(text).toContain(`## ${section}\n<!-- ${hint} -->`)
        expect(r.file.sections[section as keyof typeof r.file.sections]).toBe('')
      }
      const prompt = actionPrompt(r.file, {}, '2026-11-16')
      expect(prompt).not.toContain('<!--')
      for (const hint of Object.values(SECTION_HINTS)) expect(prompt).not.toContain(hint)
    }
  })

  it('a hint is ignored only as a whole line, and never inside a code block or beside other text', () => {
    const base = formatActionFile(starterAction('x', 'task'))
    const withHint = (extra: string) => parseActionFile('x', base.replace('## Context\n', `## Context\n${extra}\n`))
    const keep = withHint('- keep <!-- this --> as written')
    expect(keep.ok && keep.file.sections.Context).toBe('- keep <!-- this --> as written')
    const fenced = withHint('```\n<!-- code -->\n```')
    expect(fenced.ok && fenced.file.sections.Context).toBe('```\n<!-- code -->\n```')
    const hint = withHint('<!-- just a hint -->\n- a fact')
    expect(hint.ok && hint.file.sections.Context).toBe('- a fact')
  })

  it('whatever lines a hint is mixed with, the section keeps every other line in order (property)', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(body, fc.constant('<!-- hint -->')), { maxLength: 12 }), (lines) => {
        const base = formatActionFile(starterAction('x', 'task'))
        const r = parseActionFile('x', base.replace('## Context\n', `## Context\n${lines.join('\n')}\n`))
        expect(r.ok).toBe(true)
        if (r.ok) expect(r.file.sections.Context).toBe(lines.filter((l) => l !== '<!-- hint -->').join('\n').trim())
      }),
    )
  })
})
