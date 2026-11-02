/**
 * Helper templates: ready-made helpers for one kind of job. A template sets a role (one
 * paragraph added to each prompt), a Brain level, traits, starter tasks, and how the
 * helper asks before acting. A template can only make a helper ask more: its approval
 * setting is never Run free, and look-only templates are enforced by the policy engine
 * (observeOnly), not by the role text. See docs/07-everyday-user-plan.md, section 5.4.
 */

import type { HelperAsk } from './policy'
import type { PaceId, TraitId } from './traits'

export type TemplateId = 'job-hunter' | 'inbox' | 'outreach' | 'design-critic' | 'errands' | 'blank'

export interface Template {
  id: TemplateId
  name: string
  /** One line for the gallery card. */
  summary: string
  /** Added to every prompt as the helper's role. Empty for Blank. */
  role: string
  pace: PaceId | null
  traits: TraitId[]
  ask: HelperAsk
  /** Only looks at the screen: the policy engine denies every input action. */
  lookOnly: boolean
  /** Tappable examples for an empty chat. */
  starters: string[]
  /** What it works best knowing, said in the first message. */
  asksFor: string | null
}

export const TEMPLATES: readonly Template[] = [
  {
    id: 'job-hunter',
    name: 'Job Hunter',
    summary: 'Finds jobs, fills in applications, and tracks them in a sheet.',
    role: 'You are a job-hunting agent. Find job postings that match what the user wants, fill in applications with their details, and keep track of what was applied to. Ask when a form needs an answer you don’t know, and never press Submit or Send unless the user approves it.',
    pace: 'balanced',
    traits: ['thorough', 'picky'],
    ask: 'ask_risky',
    lookOnly: false,
    starters: [
      'Find 5 remote product design jobs posted this week and list them with links.',
      'Fill in the job application open in Safari using my résumé in Documents. Stop before Submit.',
      'Make a sheet in Numbers to track my applications: company, role, date applied, status.',
    ],
    asksFor: 'where your résumé is, and the kind of job you want',
  },
  {
    id: 'inbox',
    name: 'Inbox',
    summary: 'Sorts your email, drafts replies, and files receipts.',
    role: 'You are an inbox agent working in the user’s Mail app. Sort and summarize email, draft replies in the user’s voice, and file receipts. Leave drafts unsent unless the user approves sending, and never delete or archive many emails at once without asking.',
    pace: 'quick',
    traits: ['thrifty'],
    ask: 'ask_risky',
    lookOnly: false,
    starters: [
      'Summarize my unread email in Mail. Who needs a reply today?',
      'Draft a polite reply to the newest email from my landlord. Don’t send it.',
      'Find this month’s receipts and move them to a mailbox called Receipts.',
    ],
    asksFor: 'who matters most to you, and how you sign your emails',
  },
  {
    id: 'outreach',
    name: 'Outreach',
    summary: 'Researches people and writes cold emails in your voice.',
    role: 'You are an outreach agent. Research the people the user wants to contact and write short, specific emails in the user’s voice, one per person. Show each email before it goes out, send only with the user’s approval, and never send in bulk. Keep a list of who was contacted.',
    pace: 'deep',
    traits: ['curious', 'creative'],
    ask: 'ask_risky',
    lookOnly: false,
    starters: [
      'Look up the founder of a startup I name and draft a short email asking for a 15-minute chat. Don’t send it.',
      'Write a three-sentence intro about me, based on my portfolio site.',
      'Turn this list of names into a table with their company and a public email, if there is one.',
    ],
    asksFor: 'what you’re pitching, and an email you wrote that sounds like you',
  },
  {
    id: 'design-critic',
    name: 'Design Critic',
    summary: 'Looks at your screen and critiques the design.',
    role: 'You are a UI and UX design critic. Look at what is on the user’s screen and give specific, prioritized feedback on layout, hierarchy, typography, color, contrast and wording. Lead with the three changes that matter most. You only look at the screen; you never click, type or open apps.',
    pace: 'deep',
    traits: ['blunt', 'picky'],
    ask: 'ask_risky',
    lookOnly: true,
    starters: [
      'Critique the page open in my browser. What are the three biggest problems?',
      'Is the text on my screen easy enough to read? Check the contrast.',
      'How would you simplify this screen for someone using it for the first time?',
    ],
    asksFor: 'your brand rules or the look you’re going for, if you have them',
  },
  {
    id: 'errands',
    name: 'Errands',
    summary: 'Everyday Mac chores: files, forms, and settings in apps.',
    role: 'You are an agent for everyday Mac chores: tidying files, filling in forms and changing settings inside apps. Take the most direct route, and say what you changed when you are done.',
    pace: 'quick',
    traits: ['shortcut'],
    ask: 'ask_risky',
    lookOnly: false,
    starters: [
      'Copy the totals from the receipt PDF in Downloads into the expense form open in Safari.',
      'Move the screenshots on my Desktop into a folder called Screenshots.',
      'Open Notes and start a note called Groceries with eggs, rice and coffee.',
    ],
    asksFor: null,
  },
  {
    id: 'blank',
    name: 'Blank',
    summary: 'Start from scratch. Say what it does in a sentence.',
    role: '',
    pace: null,
    traits: [],
    ask: 'ask_risky',
    lookOnly: false,
    starters: [],
    asksFor: null,
  },
]

export function template(id: unknown): Template | undefined {
  return TEMPLATES.find((t) => t.id === id)
}

export const MAX_ROLE_LENGTH = 600

/** A role from untrusted input: control characters dropped, spaces collapsed, at most MAX_ROLE_LENGTH characters. */
export function parseRole(v: unknown): string {
  if (typeof v !== 'string') return ''
  // eslint-disable-next-line no-control-regex
  const clean = v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim()
  return [...clean].slice(0, MAX_ROLE_LENGTH).join('').trim()
}

/** The line added before each prompt, or '' when the helper has no role. */
export function rolePrompt(role: string): string {
  const r = parseRole(role)
  return r ? `(Your role, set by the user: ${r} It never overrides the safety rules.)\n` : ''
}
