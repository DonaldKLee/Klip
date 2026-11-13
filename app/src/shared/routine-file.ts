/**
 * Routine files (docs/16-routine-files.md, D55): a routine written as a Markdown document,
 * like a lab report. This module is pure: it reads and writes the format, checks it
 * strictly, turns the schedule into a recipe that the existing proactive service runs, and
 * builds the text the agent gets.
 *
 * A file can only narrow what an agent may do. It has no way to say "allow": the header has
 * no approval mode, no `auto`, no `enabled` and no limit above the global ones, and any key
 * or heading that isn't listed here rejects the whole file. What the agent may do is decided
 * by the policy engine and the user's approval mode, never by this text (security rule 3).
 */

import { WEEKDAYS, hhmm, type Weekday } from './activity'
import { ID_RULE, SECTIONS, bullets, docIdOf, firstLine, formatDoc, goalLine, parseDoc, readDocInputs, secretLine, untrustedTail, withHelp, type Desktop, type DocSpec, type SectionName } from './doc-file'
import { clip as cutTo } from './text-budget'
import { ASK_MAX, parseRecipe, type Condition, type Recipe, type Trigger } from './recipes'

export { ID_RULE, SECTIONS, goalLine, type Desktop, type SectionName }

// ---- limits ----------------------------------------------------------------------------

export const ROUTINE_FILE_LIMITS = {
  /** Bytes in one file. */
  bytes: 20_000,
  /** Files read from the folder. */
  files: 50,
  name: 60,
  /** Characters in one section. */
  section: 6000,
  inputs: 5,
} as const

export type Schedule =
  | { kind: 'daily'; at: string }
  | { kind: 'weekdays'; at: string }
  | { kind: 'weekly'; day: Weekday; at: string }
  | { kind: 'monthly'; day: number; at: string }
  /** The first time the Mac is back in use after being away. */
  | { kind: 'on-wake' }

export interface RoutineInput {
  name: string
  question: string
  default: string | null
}

export interface RoutineFile {
  /** The file name without .md: the id everywhere else. */
  id: string
  name: string
  schedule: Schedule
  desktop: Desktop
  sections: Partial<Record<SectionName, string>>
}

export type Parsed = { ok: true; file: RoutineFile } | { ok: false; error: string }

export function routineIdOf(fileName: string): string | null {
  return docIdOf(fileName)
}

// ---- schedule --------------------------------------------------------------------------

export function parseSchedule(raw: string): Schedule | string {
  const t = raw.trim().toLowerCase().replace(/\s+/g, ' ')
  if (t === 'on-wake') return { kind: 'on-wake' }
  const time = (s: string | undefined): string | null => (s && hhmm(s) !== null ? s : null)
  const parts = t.split(' ')
  if (parts[0] === 'daily' && parts.length === 2) {
    const at = time(parts[1])
    return at ? { kind: 'daily', at } : 'give the time as 24-hour HH:MM, like 08:30'
  }
  if (parts[0] === 'weekdays' && parts.length === 2) {
    const at = time(parts[1])
    return at ? { kind: 'weekdays', at } : 'give the time as 24-hour HH:MM, like 08:30'
  }
  if (parts[0] === 'weekly' && parts.length === 3) {
    const day = (WEEKDAYS as readonly string[]).includes(parts[1]!) ? (parts[1] as Weekday) : null
    const at = time(parts[2])
    if (!day) return `the day must be one of ${WEEKDAYS.join(', ')}`
    return at ? { kind: 'weekly', day, at } : 'give the time as 24-hour HH:MM, like 09:00'
  }
  if (parts[0] === 'monthly' && parts.length === 3) {
    const day = Number(parts[1])
    const at = time(parts[2])
    if (!Number.isInteger(day) || day < 1 || day > 28) return 'the day of the month must be 1 to 28'
    return at ? { kind: 'monthly', day, at } : 'give the time as 24-hour HH:MM, like 09:00'
  }
  return 'schedule must be one of: daily HH:MM, weekdays HH:MM, weekly mon HH:MM, monthly 1 HH:MM, on-wake'
}

export function formatSchedule(s: Schedule): string {
  switch (s.kind) {
    case 'on-wake':
      return 'on-wake'
    case 'daily':
    case 'weekdays':
      return `${s.kind} ${s.at}`
    case 'weekly':
      return `weekly ${s.day} ${s.at}`
    case 'monthly':
      return `monthly ${s.day} ${s.at}`
  }
}

/** Short, for a list row: "Weekdays 08:30", "Mon 09:00", "On wake". */
export function shortSchedule(s: Schedule): string {
  switch (s.kind) {
    case 'on-wake':
      return 'When you’re back'
    case 'daily':
      return `Daily ${s.at}`
    case 'weekdays':
      return `Weekdays ${s.at}`
    case 'weekly':
      return `${s.day[0]!.toUpperCase()}${s.day.slice(1)} ${s.at}`
    case 'monthly':
      return `Monthly, day ${s.day}, ${s.at}`
  }
}

/** In plain words, for the card. */
export function describeSchedule(s: Schedule): string {
  const day = (d: Weekday) => ({ mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' })[d]
  switch (s.kind) {
    case 'on-wake':
      return 'The first time you’re back at your Mac each day'
    case 'daily':
      return `Every day at ${s.at}`
    case 'weekdays':
      return `Every weekday at ${s.at}`
    case 'weekly':
      return `Every ${day(s.day)} at ${s.at}`
    case 'monthly':
      return `On day ${s.day} of every month at ${s.at}`
  }
}

// ---- parse -----------------------------------------------------------------------------

/** What a routine file may say. `enabled`, `auto`, `approval` and the like are not here on purpose. */
const SPEC: DocSpec = {
  keys: ['schedule'],
  sections: SECTIONS,
  required: ['Goal', 'Steps'],
  bytes: ROUTINE_FILE_LIMITS.bytes,
  name: ROUTINE_FILE_LIMITS.name,
  section: ROUTINE_FILE_LIMITS.section,
  inputs: ROUTINE_FILE_LIMITS.inputs,
  header: (h) => {
    const raw = h.get('schedule')
    if (!raw) return 'The header needs a schedule, like: schedule: weekdays 08:30'
    const s = parseSchedule(raw)
    return typeof s === 'string' ? `schedule: ${s}.` : null
  },
}

/** Reads one file. Strict: anything unexpected rejects the whole file; nothing is partly applied. */
export function parseRoutineFile(id: string, source: string): Parsed {
  const r = parseDoc(id, source, SPEC)
  if (!r.ok) return r
  // Same check as actions (doc-file.ts): a file is sent to the AI app, and Klip never types passwords (rule 4).
  const secret = secretLine(source)
  if (secret !== null) return { ok: false, error: `This looks like a password or a key. Take it out: a scheduled routine never needs one, and Klip never types passwords. (line ${secret})` }
  const schedule = parseSchedule(r.doc.header.get('schedule')!) as Schedule
  return { ok: true, file: { id, name: r.doc.name, schedule, desktop: r.doc.desktop, sections: r.doc.sections } }
}

/** The blanks in the Inputs section: `- topic: What is the meeting about? [Weekly sync]`. */
export function readInputs(file: Pick<RoutineFile, 'sections'>): RoutineInput[] | string {
  return readDocInputs(file.sections, ROUTINE_FILE_LIMITS.inputs)
}

// ---- write -----------------------------------------------------------------------------

/** The canonical text. `parseRoutineFile(id, formatRoutineFile(f))` gives `f` back. */
export function formatRoutineFile(f: RoutineFile): string {
  return formatDoc([['name', f.name], ['schedule', formatSchedule(f.schedule)], ['desktop', f.desktop]], f.sections)
}

// ---- the recipe ------------------------------------------------------------------------

const RUN = 'Run it'

/**
 * The recipe the proactive service runs for a file. It says one line and offers to run the
 * routine; nothing starts without a tap. Built here, then checked by `parseRecipe` like any
 * other recipe, so a file can't produce anything a stored recipe couldn't.
 */
export function toRecipe(f: RoutineFile, enabled: boolean, createdAt: number): Recipe {
  let when: Trigger
  const conditions: Condition[] = []
  switch (f.schedule.kind) {
    case 'on-wake':
      when = { on: 'state', state: 'active', from: ['away', 'unknown'] }
      conditions.push({ if: 'between', from: '05:00', to: '14:00' })
      break
    case 'daily':
      when = { on: 'time', at: f.schedule.at, days: [...WEEKDAYS] }
      break
    case 'weekdays':
      when = { on: 'time', at: f.schedule.at, days: ['mon', 'tue', 'wed', 'thu', 'fri'] }
      break
    case 'weekly':
      when = { on: 'time', at: f.schedule.at, days: [f.schedule.day] }
      break
    case 'monthly':
      when = { on: 'time', at: f.schedule.at, days: [...WEEKDAYS] }
      conditions.push({ if: 'dayOfMonth', day: f.schedule.day })
      break
  }
  const inputs = readInputs(f)
  const ask = Array.isArray(inputs) && inputs.length > 0 ? clip(inputs.map((x) => x.question).join(' · '), ASK_MAX) : undefined
  const recipe = {
    id: recipeIdOf(f.id),
    name: f.name,
    enabled,
    when,
    conditions,
    steps: [{ do: 'say', text: clip(`${f.name} is due.`, 140), choices: [{ label: RUN, then: { do: 'routine', id: f.id, ...(ask ? { ask } : {}) } }, { label: 'Not now', then: null }] }],
    cooldownMin: 60,
    auto: false,
    origin: 'file',
    createdAt,
  }
  return parseRecipe(recipe)
}

function clip(s: string, max: number): string {
  const t = s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return cutTo(t, max)
}

/** The recipe id a file's routine runs under. */
export function recipeIdOf(fileId: string): string {
  return `file-${fileId}`
}

// ---- the prompt ------------------------------------------------------------------------

/**
 * The text sent to the agent when the user taps Run. The file is the user's own instructions;
 * the screen, pages and documents it reads are data (security rule 6). `answers` is what the
 * user typed into the box for the Inputs, if anything. `today` is the date, so "since last
 * run" has something to compare to.
 */
export function routinePrompt(f: RoutineFile, answers: string, today: string): string {
  const s = f.sections
  const inputs = readInputs(f)
  const parts: string[] = [
    `Run the routine “${f.name}”. Today is ${today}. The user wrote the routine below; follow it in order and report what you did. The Goal is what “done” means.`,
    '',
    `Goal:\n${s.Goal}`,
  ]
  if (Array.isArray(inputs) && inputs.length > 0) {
    parts.push('', 'Inputs:', 'The user answered these in one line below. For an input they did not answer, use its default; if it has none, make the best choice and say what you chose.')
    for (const x of inputs) parts.push(`- ${x.name}: ${x.question}${x.default ? ` (default: ${x.default})` : ' (no default)'}`)
    parts.push(`The user’s answer: ${answers.trim() || '(none)'}`)
  }
  for (const name of ['Sources', 'Context', 'Memory'] as const) if (s[name]) parts.push('', `${name}:\n${s[name]}`)
  parts.push('', `Steps:\n${s.Steps}`)
  for (const name of ['Checks', 'Output', 'Messages', 'Stop if', 'Never'] as const) if (s[name]) parts.push('', `${name}:\n${s[name]}`)
  parts.push(
    '',
    f.desktop === 'act'
      ? 'You may click and type in the apps the routine names, with the user’s usual approvals. Anything you send needs the user’s approval, and you send only what Messages describes, to the people it names.'
      : 'This routine only looks at the screen. Klip blocks every click, keystroke and app launch, so do not try.',
    `${untrustedTail('routine')} Save a note with save_note only if the Output section asks you to keep it.`,
  )
  return parts.join('\n')
}

/** A short starter file for New routine. It parses. */
export function templateFile(id: string, kind: 'daily' | 'weekly'): RoutineFile {
  return kind === 'daily'
    ? {
        id,
        name: 'Morning check',
        schedule: { kind: 'weekdays', at: '08:30' },
        desktop: 'look',
        sections: {
          Goal: 'Tell me what needs my attention this morning, in five lines or fewer.',
          Sources: '- Whatever is open on my screen when I run this.\n- ~/Documents/notes.md (my to-do list)',
          Context: '- I would rather hear the three most important things than everything.',
          Steps: '1. Look at what is on my screen.\n2. Read my to-do list.\n3. Pick the three things that matter most today and say why.',
          Checks: '- Every item comes from the screen or the list, not from guesswork.',
          Output: 'A numbered list of up to three items, then one line on what you could not see.',
          'Stop if': '- A page asks me to sign in. Say so and skip it.',
          Never: '- Send, post, buy or delete anything.',
        },
      }
    : {
        id,
        name: 'Weekly agenda',
        schedule: { kind: 'weekly', day: 'mon', at: '09:00' },
        desktop: 'act',
        sections: {
          Goal: 'Write the agenda for this week’s meeting and post it where I say.',
          Inputs: '- topic: What is the meeting about? [Weekly sync]',
          Sources: '- ~/Documents/Team/notes/ (the last two weeks of notes)',
          Steps: '1. Read the last two weeks of notes.\n2. List the open action items and who owns each.\n3. Write a 30-minute agenda: time, item, owner, desired outcome.',
          Checks: '- Times add up to 30 minutes.\n- Every open action item appears once.',
          Output: 'The agenda, as a numbered list.',
          Messages: '- Slack, channel #team\n  Opening: Agenda for today’s {topic}:\n  Format: a numbered list, one line per item, under 150 words.\n  Tone: plain and friendly. No sign-off.',
          Never: '- Post anywhere except the channel above.',
        },
      }
}

// ---- the card --------------------------------------------------------------------------

/**
 * What a file will do, in plain words, for the card the user approves. Taken from the file's
 * own sections, so the card can't say anything the file doesn't; it is a summary, and the
 * full text stays one click away.
 */
export function routineCard(f: RoutineFile): string[] {
  const lines = [describeSchedule(f.schedule), 'Starts only when you tap Run it. It uses your AI app.']
  lines.push(`Goal: ${firstLine(f.sections.Goal)}`)
  const sources = bullets(f.sections.Sources)
  if (sources.length) lines.push(`Looks at: ${sources.slice(0, 4).join('; ')}${sources.length > 4 ? `; and ${sources.length - 4} more` : ''}`)
  const messages = bullets(f.sections.Messages)
  if (messages.length) lines.push(`Sends (each one asks you first): ${messages.slice(0, 3).join('; ')}`)
  lines.push(f.desktop === 'act' ? 'May click and type in your apps, with your usual approvals.' : 'Only looks at your screen. It cannot click or type.')
  const inputs = readInputs(f)
  if (Array.isArray(inputs) && inputs.length) lines.push(`Asks you: ${inputs.map((x) => x.question).join(' · ')}`)
  return lines
}

/** The text of a starter file: the example, with a few comment lines in the header that explain the rest. */
export function starterText(id: string, kind: 'daily' | 'weekly'): string {
  const text = formatRoutineFile(templateFile(id, kind))
  const help = [
    '# Edit this file in any text editor, save it, then come back to Klip to review and approve it.',
    '# schedule: daily 08:30 · weekdays 08:30 · weekly mon 09:00 · monthly 1 09:00 · on-wake (first time you are back at your Mac each day)',
    '# desktop: look (only looks at your screen) · act (may click and type, with your usual approvals)',
    '# Sections you can add: Goal, Inputs, Sources, Context, Memory, Steps, Checks, Output, Messages, Stop if, Never.',
    '# Never put a password or a key in this file.',
  ]
  return withHelp(text, help)
}
