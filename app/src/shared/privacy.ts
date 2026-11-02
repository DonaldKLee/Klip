/**
 * When proactive context is wiped (docs/09-proactive-mode-hld.md, PFR-15). Every one of
 * these events wipes; the mapping lives here so it is tested.
 */

export type WipeReason = 'lid_closed' | 'sleep' | 'lock' | 'shutdown' | 'quit' | 'off' | 'user'

export type SystemEvent = 'lid-closed' | 'suspend' | 'lock-screen' | 'shutdown' | 'before-quit' | 'proactive-off' | 'wipe-now' | 'resume' | 'unlock-screen' | 'lid-opened'

const WIPES: Partial<Record<SystemEvent, WipeReason>> = {
  'lid-closed': 'lid_closed',
  suspend: 'sleep',
  'lock-screen': 'lock',
  shutdown: 'shutdown',
  'before-quit': 'quit',
  'proactive-off': 'off',
  'wipe-now': 'user',
}

/** The wipe reason for a system event, or null for events that don't wipe (resume, unlock). */
export function wipeReasonFor(e: SystemEvent): WipeReason | null {
  return WIPES[e] ?? null
}

export function isWipeEvent(e: SystemEvent): boolean {
  return wipeReasonFor(e) !== null
}

/** After these, sensing may start again on the next resume, unlock or lid open. */
export function restartsAfter(r: WipeReason): boolean {
  return r === 'lid_closed' || r === 'sleep' || r === 'lock' || r === 'user'
}

export const WIPE_WORDS: Record<WipeReason, string> = {
  lid_closed: 'lid closed',
  sleep: 'Mac went to sleep',
  lock: 'screen locked',
  shutdown: 'logged out',
  quit: 'KiroGo quit',
  off: 'proactive mode turned off',
  user: 'you wiped it',
}
