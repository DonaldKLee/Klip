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
  quit: 'Klip quit',
  off: 'proactive mode turned off',
  user: 'you wiped it',
}

/**
 * What leaves this Mac and what does not. One set of sentences for the first-run step and
 * Settings → Privacy, so they cannot drift apart. Each says only what the code does: text-first
 * (D70) sends a picture of the screen only after a yes, once per task.
 */
export const DISCLOSURE = {
  sent: 'Your messages, and the text and controls of the app in front.',
  /** screen-context-rule Layer 2: a vague message makes Klip read the front window first. Toggle in Settings -> This Mac. */
  lookWhenVague: 'When a message doesn’t say what it’s about, Klip reads the front window’s text first so it can answer. On a cloud agent that text goes to the model; on a model on this Mac it stays here. Turn it off in Settings → This Mac.',
  sentAfterYes: 'A picture of your screen, only after you say yes, once per task.',
  staysHere: 'Your chats and history stay on this Mac. Typed text is logged only as a character count, and screenshots are never saved.',
  neverRead: 'Password fields are never read or typed into.',
} as const

/** "It goes to Kiro CLI, and from there to the company that runs its model." */
export function disclosureTo(aiAppName: string): string {
  return `It goes to ${aiAppName}, and from there to the company that runs its model.`
}
