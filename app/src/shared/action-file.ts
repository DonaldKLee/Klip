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
  keyMessage: (key) => (key === 'schedule' ? 'Actions run only when you press Run now, so they have no schedule. To run something at a set time, make a routine.' : null),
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
  if (secret !== null) return { ok: false, error: `This looks like a password or a key. Take it out: an action never needs one, and Klip never types passwords. (line ${secret})` }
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
    if (!inputs.some((x) => x.name === key)) return 'An answer is for an input this action doesn’t have.'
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
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`
}

// ---- starters --------------------------------------------------------------------------

export const ACTION_STARTERS = [
  { kind: 'job', id: 'apply-for-job', title: 'Apply to this job', line: 'Fills in the job application on your screen with your details.' },
  { kind: 'meeting', id: 'meeting-message', title: 'Send meeting message', line: 'Makes a meeting doc from your template and posts it in Slack.' },
  { kind: 'outreach', id: 'cold-outreach', title: 'Cold outreach', line: 'Emails each person on a list, one email each.' },
] as const
export type StarterKind = (typeof ACTION_STARTERS)[number]['kind']

export function isStarterKind(v: unknown): v is StarterKind {
  return ACTION_STARTERS.some((s) => s.kind === v)
}

/** A starter file for New action. Placeholder people and example.com addresses only. It parses. */
export function starterAction(id: string, kind: StarterKind): ActionFile {
  switch (kind) {
    case 'job':
      return {
        id,
        name: 'Apply to this job',
        about: 'Fills in the job application on your screen with your details.',
        desktop: 'act',
        sections: {
          Goal: 'Fill in the application for the job that is open on my screen, using only the facts below.\nDone means every field I have a fact for is filled in, and I have pressed Submit myself or approved it.',
          Inputs: '- notes: Anything about this job I should know? []',
          Sources: '- The job page or application form open on my screen.',
          Context:
            '- Name: Gregory Example\n- Email: gregory@example.com\n- Phone: 555-0100\n- Lives in: Calgary, Canada\n- Résumé: ~/Documents/Resume.pdf\n- LinkedIn: https://www.linkedin.com/in/gregory-example\n- Work authorization:\n  - Job in Canada: Canadian citizen, no sponsorship needed.\n  - Job in the United States: needs TN visa sponsorship.\n  - Anywhere else: say so and stop.',
          Steps:
            '1. Read the job page. Note the job title, the company and the country the job is in.\n2. Open the application form if it isn’t open yet.\n3. Fill in each field from Context. Pick the work authorization answer for the job’s country.\n4. Attach the résumé if the form asks for one.\n5. Leave any field you have no fact for empty, and list it.\n6. Press Submit last. Klip asks me before it is sent.',
          Checks: '- Every answer comes from Context or my notes, not from a guess.\n- The sponsorship answer matches the job’s country.',
          Output: 'The job title and company, what you filled in, and the fields you left empty.',
          'Stop if': '- The site asks me to sign in or to solve a puzzle.\n- A question asks for something not in Context, such as salary or a cover letter.',
          Never: '- Make up an answer.\n- Answer optional questions about race, gender, disability or veteran status.\n- Upload any file except the résumé.',
        },
      }
    case 'meeting':
      return {
        id,
        name: 'Send meeting message',
        about: 'Makes a meeting doc from your template and posts it in Slack.',
        desktop: 'act',
        sections: {
          Goal: 'Make a new meeting doc from the template below and post a short message about it in the #tech Slack channel.',
          Inputs: '- topic: What is the meeting about? [Weekly sync]\n- when: When is it? [today]',
          Context: 'The meeting doc template:\n\n```\nTitle: {topic}, {when}\nAttendees:\nAgenda:\n1.\n2.\n3.\nDecisions:\nAction items (who, what, by when):\n```',
          Steps:
            '1. Open https://docs.new in the browser to make a new Google Doc.\n2. Type the template, with {topic} and {when} filled in.\n3. Copy the doc’s link from the Share button or the address bar.\n4. Open Slack and go to the #tech channel.\n5. Write the message from Messages, with the link, and send it.',
          Checks: '- The doc title has the topic and the date.\n- The message has the link and nothing else from the doc.',
          Output: 'The doc’s link and the message as it was sent.',
          Messages: '- Slack, channel #tech\n  Text: Notes doc for {topic} ({when}): <link>. Add your items before we start.\n  Tone: plain and friendly. No @channel or @here.',
          'Stop if': '- Google or Slack asks me to sign in.\n- There is no #tech channel.',
          Never: '- Post anywhere except #tech.\n- Share the doc outside my company.',
        },
      }
    case 'outreach':
      return {
        id,
        name: 'Cold outreach',
        about: 'Emails each person on a list, one email each.',
        desktop: 'act',
        sections: {
          Goal: 'Send one short, personal email to each person I list, from my own email app.',
          Inputs: '- people: Who to write to? One per line: name, email\n- reason: Why are you writing? [to ask for a 20-minute intro call]',
          Context: '- I am Gregory Example, a product designer in Calgary.\n- I write in a plain, friendly way and keep emails under 120 words.',
          Steps:
            '1. Open my email app (Mail or Gmail in the browser).\n2. For each person, one at a time: start a new email, fill in To, Subject and the body from Messages, then send it.\n3. After each send, tick that person off before starting the next.',
          Checks: '- Each person gets exactly one email.\n- The greeting uses the name that goes with that address.',
          Output: 'A list: each person, and sent or not sent with the reason.',
          Messages:
            '- Email to each person on the list, one at a time\n  Subject: Quick question, {first name}\n  Body: Hi {first name}, I’m Gregory. I’m writing {reason}. One line on why them. Would a short call next week work?\n  Sign-off: Thanks, Gregory',
          'Stop if': '- An address looks wrong or a name is missing.\n- The email app asks me to sign in.',
          Never: '- Put more than one person in To, Cc or Bcc.\n- Attach files.\n- Send to anyone not on the list.',
        },
      }
  }
}

/** The text of a starter file: the example, with comment lines in the header that explain the rest. */
export function actionStarterText(id: string, kind: StarterKind): string {
  return withHelp(formatActionFile(starterAction(id, kind)), [
    '# Edit this, then press Save. It runs only when you press Run now.',
    '# desktop: look (only looks at your screen) · act (may click and type, with your usual approvals)',
    `# Sections you can use: ${ACTION_SECTIONS.join(', ')}.`,
    '# Never put a password or a key in this file.',
  ])
}
