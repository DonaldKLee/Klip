/**
 * Actions (docs/17-actions.md, D64): saved instructions you run on demand with Run now. The
 * same "lab report" Markdown as routine files (shared/doc-file.ts), with no schedule. Pure:
 * this reads and writes the format, checks it strictly, cleans the answers typed into the
 * Inputs box, builds the text the agent gets, and says in plain words what a run will do.
 *
 * A file can only narrow what an agent may do. It has no approval mode, no `auto`, no limit and
 * no schedule, and any key or heading that isn't listed rejects the whole file. Every send or
 * submit still goes through the policy engine and the approvals, and the per-task send limit
 * (`DEFAULT_POLICY.limits.maxSendsPerTask`) is Klip's, so nothing here can raise it.
 */

import { SECTIONS, bullets, firstLine, formatDoc, goalLine, parseDoc, readDocInputs, secretLine, untrustedTail, withHelp, type Desktop, type DocInput, type DocSpec, type SectionName, type Sections } from './doc-file'
import { DEFAULT_POLICY, type ApprovalMode } from './policy'
import { clip } from './text-budget'

export { goalLine }

export const ACTION_FILE_LIMITS = {
  /** Bytes in one file. */
  bytes: 20_000,
  /** Files read from the folder. */
  files: 50,
  name: 60,
  about: 120,
  /** Characters in one section. */
  section: 6000,
  inputs: 5,
  /** Characters in one answer typed into the Inputs box. */
  answer: 2000,
} as const

/** The most sends or submits one run may make. Klip's limit, read from the policy engine, never from a file. */
export const SEND_LIMIT: number = DEFAULT_POLICY.limits.maxSendsPerTask

/** An action has no Memory: each run starts fresh and keeps nothing. */
export const ACTION_SECTIONS: readonly SectionName[] = SECTIONS.filter((s) => s !== 'Memory')

export interface ActionFile {
  /** The file name without .md: the id everywhere else. */
  id: string
  name: string
  /** One line for the list, if the file gives one. Otherwise the list shows the Goal's first line. */
  about: string | null
  desktop: Desktop
  sections: Sections
}

export type ActionParsed = { ok: true; file: ActionFile } | { ok: false; error: string }

// eslint-disable-next-line no-control-regex
const CONTROL_LINE = /[\u0000-\u001f\u007f-\u009f]/

const SPEC: DocSpec = {
  keys: ['about'],
  sections: ACTION_SECTIONS,
  required: ['Goal', 'Steps'],
  bytes: ACTION_FILE_LIMITS.bytes,
  name: ACTION_FILE_LIMITS.name,
  section: ACTION_FILE_LIMITS.section,
  inputs: ACTION_FILE_LIMITS.inputs,
  keyMessage: (key) => (key === 'schedule' ? 'Routines run only when you press Run now, so they have no schedule. To run one at a set time, press Schedule it on its row.' : null),
  header: (h) => {
    const about = h.get('about')
    if (about === undefined) return null
    if (about.length > ACTION_FILE_LIMITS.about) return `about must be at most ${ACTION_FILE_LIMITS.about} characters.`
    if (CONTROL_LINE.test(about)) return 'about can’t contain tabs or control characters.'
    return null
  },
}

/** Reads one file. Strict: anything unexpected rejects the whole file; nothing is partly applied. */
export function parseActionFile(id: string, source: string): ActionParsed {
  const r = parseDoc(id, source, SPEC)
  if (!r.ok) return r
  const secret = secretLine(source)
  if (secret !== null) return { ok: false, error: `This looks like a password or a key. Take it out: a routine never needs one, and Klip never types passwords. (line ${secret})` }
  const about = r.doc.header.get('about') || null
  return { ok: true, file: { id, name: r.doc.name, about, desktop: r.doc.desktop, sections: r.doc.sections } }
}

export function actionInputs(f: Pick<ActionFile, 'sections'>): DocInput[] {
  const r = readDocInputs(f.sections, ACTION_FILE_LIMITS.inputs)
  return Array.isArray(r) ? r : []
}

/** The canonical text. `parseActionFile(id, formatActionFile(f))` gives `f` back. */
export function formatActionFile(f: ActionFile): string {
  const head: Array<readonly [string, string]> = [['name', f.name]]
  if (f.about) head.push(['about', f.about])
  head.push(['desktop', f.desktop])
  return formatDoc(head, f.sections)
}

// ---- answers ---------------------------------------------------------------------------

// eslint-disable-next-line no-control-regex
const CONTROL_ANSWER = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/g

/**
 * The answers from the Inputs box, checked in main before a run: an object whose keys are the
 * file's own input names and whose values are strings of at most `answer` characters. Control
 * characters go (new lines stay, for a list of people). A missing answer is "".
 */
export function cleanAnswers(inputs: readonly DocInput[], raw: unknown): Record<string, string> | string {
  if (raw === undefined || raw === null) raw = {}
  if (typeof raw !== 'object' || Array.isArray(raw)) return 'The answers didn’t arrive in the right shape.'
  const given = raw as Record<string, unknown>
  const out: Record<string, string> = {}
  for (const key of Object.keys(given)) {
    if (!inputs.some((x) => x.name === key)) return 'An answer is for an input this routine doesn’t have.'
    const v = given[key]
    if (typeof v !== 'string') return 'Each answer must be text.'
    if (v.length > ACTION_FILE_LIMITS.answer) return `Keep each answer under ${ACTION_FILE_LIMITS.answer} characters.`
  }
  for (const x of inputs) {
    const v = given[x.name]
    out[x.name] = typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(CONTROL_ANSWER, '').trim() : ''
  }
  return out
}

/** Each input with what the run will use: the answer, else the default, else null. */
export function filledInputs(inputs: readonly DocInput[], answers: Readonly<Record<string, string>>): Array<DocInput & { value: string | null }> {
  return inputs.map((x) => ({ ...x, value: answers[x.name]?.trim() || x.default }))
}

// ---- sends -----------------------------------------------------------------------------

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g
/** A Slack-style @name, not the middle of an email address. */
const HANDLE = /(?<![\w.@#+-])@([A-Za-z0-9][A-Za-z0-9._-]{0,79})/g
/** A Slack-style #channel, not a URL fragment, a heading or a number like #3. */
const CHANNEL = /(?<![\w&#/-])#([A-Za-z0-9][A-Za-z0-9_-]{0,79})/g
/** Mentions that reach a whole channel, not a person: never counted as someone to write to. */
const MASS_MENTIONS: readonly string[] = ['channel', 'here', 'everyone']

/** The distinct email addresses in some text, lower-cased, in the order they first appear. */
export function recipientsIn(text: string): string[] {
  const seen: string[] = []
  for (const m of text.matchAll(EMAIL)) {
    const a = m[0].toLowerCase()
    if (!seen.includes(a)) seen.push(a)
  }
  return seen
}

/**
 * Everyone and everywhere some Messages text writes to: email addresses, Slack @names (as `@name`)
 * and #channels (as `#name`), lower-cased, distinct, in the order they first appear. @channel,
 * @here and @everyone are not people. Anything else (a phone number, "my manager") isn't counted.
 */
export function messageTargetsIn(text: string): string[] {
  const found: Array<{ at: number; key: string }> = []
  for (const m of text.matchAll(EMAIL)) found.push({ at: m.index ?? 0, key: m[0].toLowerCase() })
  for (const m of text.matchAll(HANDLE)) {
    const name = m[1]!.replace(/[._-]+$/, '').toLowerCase()
    if (name && !MASS_MENTIONS.includes(name)) found.push({ at: m.index ?? 0, key: `@${name}` })
  }
  for (const m of text.matchAll(CHANNEL)) {
    const name = m[1]!.replace(/[_-]+$/, '').toLowerCase()
    if (/[a-z]/.test(name)) found.push({ at: m.index ?? 0, key: `#${name}` })
  }
  const seen: string[] = []
  for (const f of found.sort((a, b) => a.at - b.at)) if (!seen.includes(f.key)) seen.push(f.key)
  return seen
}

/** Who and where the file itself writes to, from Messages: addresses, @names and #channels. */
export function fileRecipients(f: Pick<ActionFile, 'sections'>): string[] {
  return messageTargetsIn(f.sections.Messages ?? '')
}

export interface SendPlan {
  /** `act`: it may click, so it may send or submit, each through the policy and approvals. */
  canSend: boolean
  /** Distinct people and channels Klip found. 0 when none were listed. */
  listed: number
  /** Of those, people: email addresses and @names. */
  people: number
  /** Of those, #channels. */
  channels: number
  /** The most it will send in this run: never more than `limit`. */
  willSend: number
  limit: number
}

/** How many it will send. Whatever is listed, a run stops at the limit. A `#name` is a channel; anything else is a person. */
export function sendPlan(canSend: boolean, recipients: readonly string[], limit: number = SEND_LIMIT): SendPlan {
  const cap = Math.max(0, Math.min(Math.floor(limit), SEND_LIMIT))
  const distinct = canSend ? [...new Set(recipients.map((r) => r.toLowerCase()))] : []
  const channels = distinct.filter((r) => r.startsWith('#')).length
  const listed = distinct.length
  return { canSend, listed, people: listed - channels, channels, willSend: canSend ? (listed > 0 ? Math.min(listed, cap) : cap) : 0, limit: cap }
}

/** The plan for a run, from the file and what was typed. Answers count their email addresses. */
export function planFor(f: Pick<ActionFile, 'sections' | 'desktop'>, answers: Readonly<Record<string, string>>): SendPlan {
  const typed = filledInputs(actionInputs(f), answers).map((x) => x.value ?? '').join('\n')
  return sendPlan(f.desktop === 'act', [...fileRecipients(f), ...recipientsIn(typed)])
}

/** "3 people", "1 channel", "2 people and 1 channel". */
function whoWords(p: SendPlan): string {
  const parts: string[] = []
  if (p.people > 0) parts.push(`${p.people} ${p.people === 1 ? 'person' : 'people'}`)
  if (p.channels > 0) parts.push(`${p.channels} ${p.channels === 1 ? 'channel' : 'channels'}`)
  return parts.join(' and ')
}

/**
 * What the run will send, in plain words, for the screen before Run. Never promises more than
 * the limit: a longer list is said to stop at it. Says honestly whether sends ask, from the
 * approval mode the agent works under.
 */
export function sendWording(p: SendPlan, mode: ApprovalMode): string {
  if (!p.canSend) return 'Only looks at your screen. It can’t click, type or send anything.'
  const ask = mode === 'run_free' ? 'Full access is on, so sends won’t ask you first. Press Esc to stop it.' : 'Each one asks you first.'
  if (p.limit === 0) return 'Can’t send anything in this run.'
  if (p.listed === 0) return `Can send or submit up to ${p.limit} things in one run. ${ask}`
  if (p.listed <= p.limit) return `Writes to ${whoWords(p)}, one message each. ${ask}`
  return `You listed ${whoWords(p)}. It sends to the first ${p.limit}, then stops and tells you who is left. ${ask}`
}

/** What Klip counted, said once under the wording, so a number is never taken for more than it is. Null when it can't send. */
export function countNote(p: SendPlan): string | null {
  if (!p.canSend || p.limit === 0) return null
  return 'Klip counts email addresses, and @names and #channels in Messages. Others aren’t counted, but the limit still applies.'
}

// ---- the prompt ------------------------------------------------------------------------

/**
 * The text sent to the agent when the user presses Run now. The file and the answers are the
 * user's own words; the screen, pages and documents it reads are data (security rule 6).
 */
export function actionPrompt(f: ActionFile, answers: Readonly<Record<string, string>>, today: string): string {
  const s = f.sections
  const parts: string[] = [
    `Run the action “${f.name}”. Today is ${today}. The user wrote this action and just pressed Run now. Follow it in order and report what you did. The Goal is what “done” means.`,
    '',
    `Goal:\n${s.Goal}`,
  ]
  const inputs = filledInputs(actionInputs(f), answers)
  if (inputs.length > 0) {
    parts.push('', 'Inputs (the user filled these in just now):')
    for (const x of inputs) parts.push(`- ${x.name} (${x.question}): ${x.value ?? '(not given: make the best choice and say what you chose)'}`)
  }
  for (const name of ['Sources', 'Context'] as const) if (s[name]) parts.push('', `${name}:\n${s[name]}`)
  parts.push('', `Steps:\n${s.Steps}`)
  for (const name of ['Checks', 'Output', 'Messages', 'Stop if', 'Never'] as const) if (s[name]) parts.push('', `${name}:\n${s[name]}`)
  parts.push(
    '',
    f.desktop === 'act'
      ? `You may click and type in the apps this action names, with the user’s usual approvals. You may send or submit at most ${SEND_LIMIT} things in this run, and Klip refuses the next one. If there are more people or items than that, do the first ${SEND_LIMIT}, then stop and list in your reply who or what is left, so the user can run it again for the rest. Send only what Messages describes, to the people it names or the user listed.`
      : 'This action only looks at the screen. Klip blocks every click, keystroke and app launch, so do not try.',
    `${untrustedTail('action')} Do not save notes.`,
  )
  return parts.join('\n')
}

// ---- the card --------------------------------------------------------------------------

/** What a file will do, in plain words, for the review card. Taken from the file's own sections. */
export function actionCard(f: ActionFile): string[] {
  const lines = ['Runs only when you press Run now. It uses your AI app.', `Goal: ${firstLine(f.sections.Goal)}`]
  const sources = bullets(f.sections.Sources)
  if (sources.length) lines.push(`Looks at: ${sources.slice(0, 4).join('; ')}${sources.length > 4 ? `; and ${sources.length - 4} more` : ''}`)
  const messages = bullets(f.sections.Messages)
  if (messages.length) lines.push(`Sends: ${messages.slice(0, 3).join('; ')}`)
  lines.push(f.desktop === 'act' ? 'May click and type in your apps, with your usual approvals.' : 'Only looks at your screen. It can’t click or type.')
  const inputs = actionInputs(f)
  if (inputs.length) lines.push(`Asks you: ${inputs.map((x) => x.question).join(' · ')}`)
  return lines
}

/** The one line a list row shows: `about`, else the Goal's first line. */
export function actionLine(f: ActionFile, max = 110): string {
  const t = (f.about ?? '').trim()
  if (!t) return goalLine(f, max)
  return clip(t, max)
}

// ---- starters --------------------------------------------------------------------------

export const ACTION_STARTERS = [
  { kind: 'task', id: 'do-a-task', title: 'Do a task', line: 'Any job on your screen, step by step.' },
  { kind: 'form', id: 'fill-in-a-form', title: 'Fill in a form', line: 'Fills in the form on your screen from facts you give it.' },
  { kind: 'message', id: 'send-a-message', title: 'Send a message', line: 'Writes a message where you say, and asks you before it sends.' },
] as const
export type StarterKind = (typeof ACTION_STARTERS)[number]['kind']

export function isStarterKind(v: unknown): v is StarterKind {
  return ACTION_STARTERS.some((s) => s.kind === v)
}

/**
 * What goes under each section that a starter leaves empty. Shown in the editor as a hint line
 * (`<!-- ... -->`), which the format ignores, so a section left as it is adds nothing to a run.
 */
export const SECTION_HINTS: Readonly<Partial<Record<SectionName, string>>> = {
  Inputs: 'Questions to ask each time you run it, one per line: - name: Question? [default]',
  Sources: 'Where to look: a website, a folder or an app. One per line.',
  Context: 'Facts it can use, such as your name or what you prefer. One per line.',
  Checks: 'How to tell it worked. One per line.',
  Output: 'What to report back when it is done.',
  Messages: 'Only if it sends something: where, to whom, and what it should say.',
  'Stop if': 'When to stop and tell you instead of going on.',
  Never: 'Things it must never do.',
}

/**
 * A starter file for New action. Every section is there, so nothing has to be added: the ones
 * a starter has nothing generic to say in are empty, with a hint. It parses.
 */
export function starterAction(id: string, kind: StarterKind): ActionFile {
  const empty = Object.fromEntries(ACTION_SECTIONS.filter((s) => s !== 'Goal' && s !== 'Steps').map((s) => [s, ''])) as Sections
  const base = { id, about: null, desktop: 'act' as const }
  switch (kind) {
    case 'task':
      return { ...base, name: 'New action', sections: { ...empty, Goal: 'Describe what you want done, and what “done” means.', Steps: '1. The first thing to do.\n2. The next thing.\n3. Check that it worked, and report back.' } }
    case 'form':
      return { ...base, name: 'Fill in a form', sections: { ...empty, Goal: 'Fill in the form that is open on my screen, using only the facts under Context.', Steps: '1. Look at the form on my screen.\n2. Fill in each field from Context.\n3. Leave any field you have no fact for empty, and list it.\n4. Submit last. Klip asks me first.' } }
    case 'message':
      return { ...base, name: 'Send a message', sections: { ...empty, Goal: 'Send the message described under Messages.', Steps: '1. Open the app or site named under Messages.\n2. Write the message as described there.\n3. Send it. Klip asks me first.' } }
  }
}

/** The text of a starter file: the example, with comment lines in the header that explain the rest. */
export function actionStarterText(id: string, kind: StarterKind): string {
  let text = formatActionFile(starterAction(id, kind))
  // A hint line under each empty section, so the file says what goes where.
  for (const [section, hint] of Object.entries(SECTION_HINTS)) text = text.replace(new RegExp(`^## ${section}\\n(?=\\n|$)`, 'm'), `## ${section}\n<!-- ${hint} -->\n`)
  return withHelp(text, [
    '# Edit this, then press Save. It runs only when you press Run now.',
    '# desktop: look (only looks at your screen) · act (may click and type, with your usual approvals)',
    '# Lines like <!-- this --> are hints for you. They are ignored when it runs, so leave them or delete them.',
    '# Never put a password or a key in this file.',
  ])
}
