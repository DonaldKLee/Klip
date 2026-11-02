/** Plain-language descriptions of actions, shared by the approval UI and the Tasks view. */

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
    case 'drag': {
      const from = quoted(action.target?.label) || 'a spot on screen'
      if (action.from.x === action.to.x && action.from.y === action.to.y) return `Press and hold ${from}${where}`
      const onto = quoted(action.dropTarget?.label) || 'another spot'
      return `Drag ${from} to ${onto}${where}`
    }
    case 'open_app':
      return `Open ${action.app.name}`
    case 'wait':
      return `Wait ${Math.round(action.seconds * 10) / 10} s`
  }
}

const TIME = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })

/** "Fri 4:05 PM": minutes are enough to find a task. */
export function formatTime(at: number): string {
  return TIME.format(at)
}

const ACCELERATOR_KEYS: Record<string, string> = { Alt: '⌥', Option: '⌥', Shift: '⇧', Control: '⌃', Ctrl: '⌃', Command: '⌘', Cmd: '⌘', CommandOrControl: '⌘', CmdOrCtrl: '⌘', Space: 'Space' }

/** "Alt+Shift+Space" as macOS writes it: "⌥⇧Space". */
export function formatAccelerator(accelerator: string): string {
  return accelerator
    .split('+')
    .map((k) => ACCELERATOR_KEYS[k] ?? k)
    .join('')
}
