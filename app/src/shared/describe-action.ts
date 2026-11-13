/** Plain-language descriptions of actions, for the approval UI and the "needs you" banner. Typed text is never in an action, only its length. */

import { formatBytes } from '@shared/notes'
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
      return action.screenshot ? `Send an image of the screen${where} to your AI app` : `Look at the screen${where}`
    case 'read_page':
      return `Read the page${where}`
    case 'read_document':
      return `Read the open document${where}`
    case 'point':
      return `Point at something${action.caption ? `: ${action.caption}` : ''}${where}`
    case 'watch':
      return `Watch the screen for ${action.seconds} s (${action.frames} frames)${where}`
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
    case 'drag': {
      const from = quoted(action.target?.label) || 'a spot on screen'
      if (action.from.x === action.to.x && action.from.y === action.to.y) return `Press and hold ${from}${where}`
      const onto = quoted(action.dropTarget?.label) || 'another spot'
      return `Drag ${from} to ${onto}${where}`
    }
    case 'open_app':
      return `Open ${action.app.name}`
    case 'quit_app':
      return action.force ? `Force ${action.app.name} to quit` : `Quit ${action.app.name}`
    case 'save': {
      const title = action.name.trim().slice(0, 60)
      return `Save a note${title ? ` “${title}”` : ''} (${formatBytes(action.bytes)})`
    }
    case 'wait':
      return `Wait ${Math.round(action.seconds * 10) / 10} s`
    case 'mcp':
      return `Use ${action.tool} from ${action.server}`
  }
}
