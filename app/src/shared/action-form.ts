/**
 * The action editor's form (docs/17-actions.md): the same action file, as fields a person fills
 * in instead of Markdown. Pure. The file text stays the one source of truth: the form is read
 * from a parsed file and written back with `formatActionFile`, so Save, Approve and the
 * exact-text check in main work the same whichever way it was edited.
 */

import { actionInputs, formatActionFile, type ActionFile } from './action-file'
import type { Sections } from './doc-file'

export interface FormQuestion {
  /** The input's name in the file. Kept when editing so a saved file doesn't change for nothing. */
  name: string
  question: string
  default: string
}

export interface ActionForm {
  name: string
  about: string
  /** What it should do: the Goal. */
  goal: string
  /** One step per line, without numbers. */
  steps: string
  questions: FormQuestion[]
  /** One place per line, without bullets. */
  sources: string
  /** One fact per line, without bullets. */
  context: string
  checks: string
  output: string
  messages: string
  stopIf: string
  never: string
  canAct: boolean
}

const unbullet = (s: string | undefined): string =>
  (s ?? '')
    .split('\n')
    .map((l) => l.replace(/^[-*]\s+/, ''))
    .join('\n')
    .trim()

const unnumber = (s: string | undefined): string =>
  (s ?? '')
    .split('\n')
    .map((l) => l.replace(/^\d+[.)]\s+/, ''))
    .join('\n')
    .trim()

/** The form for a parsed file. */
export function formFromFile(f: ActionFile): ActionForm {
  const s = f.sections
  return {
    name: f.name,
    about: f.about ?? '',
    goal: (s.Goal ?? '').trim(),
    steps: unnumber(s.Steps),
    questions: actionInputs(f).map((x) => ({ name: x.name, question: x.question, default: x.default ?? '' })),
    sources: unbullet(s.Sources),
    context: unbullet(s.Context),
    checks: (s.Checks ?? '').trim(),
    output: (s.Output ?? '').trim(),
    messages: (s.Messages ?? '').trim(),
    stopIf: (s['Stop if'] ?? '').trim(),
    never: (s.Never ?? '').trim(),
    canAct: f.desktop === 'act',
  }
}

/** Lines that aren't empty, with a bullet in front unless they're indented under the line above. */
function bulletLines(text: string): string | undefined {
  const lines = text.split('\n').filter((l) => l.trim() !== '')
  if (lines.length === 0) return undefined
  return lines.map((l) => (/^\s/.test(l) || /^[-*]\s/.test(l) ? l : `- ${l.trim()}`)).join('\n')
}

/** One numbered step per line; an indented line stays under the step above. */
function numberLines(text: string): string {
  let n = 0
  return text
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => (/^\s/.test(l) ? l : `${++n}. ${l.trim()}`))
    .join('\n')
}

const optional = (text: string): string | undefined => (text.trim() === '' ? undefined : text.trim())

/** An input name the format accepts (a letter, then letters, numbers or _), from a question. */
export function inputName(question: string, taken: readonly string[]): string {
  const words = question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !['what', 'which', 'who', 'the', 'a', 'an', 'is', 'to', 'of', 'should', 'do', 'you', 'it', 'i'].includes(w))
  let base = words.slice(0, 3).join('_').slice(0, 28) || 'answer'
  if (!/^[a-z]/.test(base)) base = `q_${base}`.slice(0, 28)
  let name = base
  for (let i = 2; taken.includes(name); i++) name = `${base}_${i}`
  return name
}

/** Square brackets close the default in the file format, so they can't be in a question or a default. */
const plain = (s: string): string => s.replace(/[[\]\n\r]/g, ' ').replace(/\s+/g, ' ').trim()

/** The file for a form. The text it gives is `formatActionFile`'s canonical text. */
export function fileFromForm(id: string, form: ActionForm): ActionFile {
  const names: string[] = []
  const inputs = form.questions
    .filter((q) => plain(q.question) !== '')
    .map((q) => {
      const name = /^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(q.name) && !names.includes(q.name) ? q.name : inputName(q.question, names)
      names.push(name)
      const d = plain(q.default)
      return `- ${name}: ${plain(q.question)}${d ? ` [${d}]` : ''}`
    })
  const sections: Sections = {
    Goal: form.goal.trim(),
    Inputs: inputs.length ? inputs.join('\n') : undefined,
    Sources: bulletLines(form.sources),
    Context: bulletLines(form.context),
    Steps: numberLines(form.steps),
    Checks: optional(form.checks),
    Output: optional(form.output),
    Messages: optional(form.messages),
    'Stop if': optional(form.stopIf),
    Never: optional(form.never),
  }
  for (const k of Object.keys(sections) as (keyof Sections)[]) if (sections[k] === undefined) delete sections[k]
  return { id, name: form.name.trim().replace(/\s+/g, ' '), about: form.about.trim() || null, desktop: form.canAct ? 'act' : 'look', sections }
}

export function formText(id: string, form: ActionForm): string {
  return formatActionFile(fileFromForm(id, form))
}

/** True when any of the less common fields has something in it, so "More options" opens by itself. */
export function hasMore(form: ActionForm): boolean {
  return [form.about, form.checks, form.output, form.messages, form.stopIf, form.never].some((v) => v.trim() !== '')
}

/**
 * The parser's message, in form words: it talks about sections and lines of a file, which the
 * form doesn't show.
 */
export function formProblem(error: string): string {
  if (error === 'The Goal section is required.') return 'Say what it should do.'
  if (error === 'The Steps section is required.') return 'Add at least one step.'
  const name = /^name must be 1 to (\d+) characters\.$/.exec(error)
  if (name) return `Give it a name (up to ${name[1]} characters).`
  if (/^about must be at most/.test(error)) return error.replace(/^about/, 'The short description')
  return error.replace(/\s*\(line \d+\)\s*$/, '').replace(/ section /, ' box ')
}
