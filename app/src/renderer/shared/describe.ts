/** Plain-language descriptions of actions, shared by the approval UI and the activity log. */

import { formatKeys } from '@shared/policy'
import type { Action } from '@shared/protocol'

function quoted(label: string | undefined): string {
  const l = (label ?? '').trim()
  return l ? `“${l}”` : ''
}

/** "Click “Submit” in Safari" */
export function describeAction(action: Action): string {
  const where = action.app?.name ? ` in ${action.app.name}` : ''
  switch (action.kind) {
    case 'observe':
      return `Look at the screen${where}`
    case 'click': {
      const verb = action.button === 'right' ? 'Right-click' : action.count === 2 ? 'Double-click' : 'Click'
      const target = quoted(action.target?.label) || 'a spot on screen'
      return `${verb} ${target}${where}`
    }
    case 'type': {
      const field = quoted(action.target?.label)
      const chars = `${action.textLength} character${action.textLength === 1 ? '' : 's'}`
      return `Type ${chars}${field ? ` into ${field}` : ''}${where}`
    }
    case 'keys':
      return `Press ${formatKeys(action.keys)}${where}`
    case 'scroll':
      return `Scroll ${action.direction}${where}`
    case 'open_app':
      return `Open ${action.app.name}`
    case 'wait':
      return `Wait ${Math.round(action.seconds * 10) / 10} s`
  }
}

const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' })

export function formatTime(at: number): string {
  return TIME.format(at)
}
