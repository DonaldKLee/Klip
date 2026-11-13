/**
 * The live step list under the working line: "Looked at Safari → Clicked “Amount” → Typed 6
 * characters → Waiting for you". Built only from the structured fields of the audit entries
 * (the app, the target's label, a count), so it can never show typed text (security rule 8,
 * which keeps a length only) or anything a page says beyond a button's own label.
 */

import { formatKeys } from './policy'
import type { ActivityItem } from './ipc'

export type StepState = 'done' | 'doing' | 'waiting' | 'failed'

export interface StepView {
  id: string
  text: string
  state: StepState
}

const LABEL_CHARS = 28

function label(l: string | undefined): string {
  const t = (l ?? '').replace(/\s+/g, ' ').trim()
  if (!t) return ''
  return `“${[...t].slice(0, LABEL_CHARS).join('')}${[...t].length > LABEL_CHARS ? '…' : ''}”`
}

/** The step in the past tense and while it is happening: [done, doing]. */
function phrases(a: ActivityItem['action']): [string, string] {
  const where = a.app?.name ? ` ${a.app.name}` : ''
  switch (a.kind) {
    case 'observe':
      if (a.screenshot) return [`Sent an image of ${a.app?.name ?? 'the screen'}`, `Sending an image of ${a.app?.name ?? 'the screen'}`]
      return [a.app?.name ? `Looked at${where}` : 'Looked at the screen', a.app?.name ? `Looking at${where}` : 'Looking at the screen']
    case 'read_page':
      return [`Read the page${a.app?.name ? ` in ${a.app.name}` : ''}`, 'Reading the page']
    case 'read_document':
      return [`Read the document${a.app?.name ? ` in ${a.app.name}` : ''}`, 'Reading the document']
    case 'point':
      return [`Pointed${a.caption ? ` (${a.caption})` : ''}`, `Pointing${a.caption ? ` (${a.caption})` : ''}`]
    case 'watch':
      return [`Watched${where || ' the screen'} for ${a.seconds} s`, `Watching${where || ' the screen'}`]
    case 'click': {
      const verb: [string, string] = a.button === 'right' ? ['Right-clicked', 'Right-clicking'] : a.count === 2 ? ['Double-clicked', 'Double-clicking'] : ['Clicked', 'Clicking']
      const what = label(a.target?.label) || 'a spot on screen'
      return [`${verb[0]} ${what}`, `${verb[1]} ${what}`]
    }
    case 'type':
      return [`Typed ${a.textLength} character${a.textLength === 1 ? '' : 's'}`, `Typing ${a.textLength} character${a.textLength === 1 ? '' : 's'}`]
    case 'keys':
      return [`Pressed ${formatKeys(a.keys)}`, `Pressing ${formatKeys(a.keys)}`]
    case 'scroll':
      return [`Scrolled ${a.direction}`, `Scrolling ${a.direction}`]
    case 'drag':
      return [`Dragged ${label(a.target?.label) || 'a spot on screen'}`, `Dragging ${label(a.target?.label) || 'a spot on screen'}`]
    case 'open_app':
      return [`Opened ${a.app.name}`, `Opening ${a.app.name}`]
    case 'quit_app':
      return [`Quit ${a.app.name}`, `Quitting ${a.app.name}`]
    case 'save':
      return ['Saved a note', 'Saving a note']
    case 'wait':
      return ['Waited a moment', 'Waiting a moment']
    case 'mcp':
      return [`Used ${a.tool} from ${a.server}`, `Using ${a.tool} from ${a.server}`]
  }
}

export function stepOf(item: ActivityItem): StepView {
  const [done, doing] = phrases(item.action)
  const id = item.id
  switch (item.status) {
    case 'ok':
      return { id, text: done, state: 'done' }
    case 'failed':
      return { id, text: `Couldn’t: ${done.charAt(0).toLowerCase()}${done.slice(1)}`, state: 'failed' }
    case 'denied':
      return { id, text: `Not allowed: ${done.charAt(0).toLowerCase()}${done.slice(1)}`, state: 'failed' }
    case 'declined':
      return { id, text: `Declined: ${done.charAt(0).toLowerCase()}${done.slice(1)}`, state: 'failed' }
    case 'running':
      return { id, text: doing, state: 'doing' }
    case 'pending':
      return item.decision === 'ask' ? { id, text: 'Waiting for you', state: 'waiting' } : { id, text: doing, state: 'doing' }
  }
}

export const MAX_LIVE_STEPS = 5

/** The newest steps of a task, oldest first. `more` says earlier steps were left out. */
export function liveSteps(items: readonly ActivityItem[], max = MAX_LIVE_STEPS): { steps: StepView[]; more: boolean } {
  const ordered = [...items].sort((a, b) => a.at - b.at)
  return { steps: ordered.slice(-max).map(stepOf), more: ordered.length > max }
}
