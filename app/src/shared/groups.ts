/**
 * The groups tips are sorted into (docs/12-proactive-settings-and-motion.md, section 3).
 * Klip fixes the group of each built-in tip here, apart from the routine, so a routine's
 * own text (or a model's proposal) can't claim one: anything not listed is the user's own.
 * Pure.
 */

export const GROUP_IDS = ['hand', 'productivity', 'messages', 'study', 'clipboard', 'focus', 'health', 'shortcuts'] as const
export type GroupId = (typeof GROUP_IDS)[number]

export interface GroupInfo {
  id: GroupId
  name: string
  /** One line for the collapsed row. */
  blurb: string
  /** What turning it on lets Klip notice, said once in the first-run sheet. */
  notices: string
}

export const GROUPS: readonly GroupInfo[] = [
  { id: 'hand', name: 'Helping hand', blurb: 'Spots work you repeat and offers to take over.', notices: 'how often you copy between apps (never what you copy, unless you turn on Clipboard), whether the window in front is a dialog, and when you pause while typing in a web form. Never what is in the window or what you type.' },
  { id: 'productivity', name: 'Productivity', blurb: 'Keeps your day moving.', notices: 'when an agent finishes, when you come back to the Mac after a break, when you’re reading a long article, and, if you turn on your calendar, event times and video links.' },
  { id: 'messages', name: 'Messages', blurb: 'When your messages pile up, offers to catch you up.', notices: 'how many unread messages Gmail, Instagram, Messenger and LinkedIn show in a tab’s title, and the number on the Slack, Messages, Mail, Discord, WhatsApp and Teams icons in the Dock. Only the number, never who wrote or what they said.' },
  { id: 'study', name: 'Study help', blurb: 'When you seem stuck on coursework, offers to explain what it asks. It explains; it never does the work for you.', notices: 'when a coursework site like Canvas or Google Classroom is in front and how long since you typed, even in study mode.' },
  { id: 'clipboard', name: 'Clipboard', blurb: 'Offers a next step when you copy a tracking number, a date, an address or an error.', notices: 'what you copy, but only for a moment, only on this Mac, and only when it looks like one of those four. Anything else is dropped unread, and a copy from a password manager is never looked at.' },
  { id: 'focus', name: 'Focus', blurb: 'Protects deep work.', notices: 'which app and browser tab are in front, the site’s name and how long since you scrolled, and whether your mic or camera is on.' },
  { id: 'health', name: 'Health', blurb: 'Looks after you.', notices: 'how long you’ve used the Mac without a break, and the time of day.' },
  { id: 'shortcuts', name: 'Shortcut tips', blurb: 'Teaches Klip’s own keyboard shortcuts, only when you’d use one.', notices: 'how you open Klip’s own windows. Nothing outside Klip.' },
]

export type GroupSwitches = Record<GroupId, boolean>

/**
 * A fresh install (inside proactive mode, which stays opt-in behind the pact). Health and Focus
 * came on in D74. Settings already saved keep their own switches: parseProactiveSettings only
 * falls back to these for a group it can't read.
 */
export const DEFAULT_GROUPS: GroupSwitches = { hand: true, productivity: true, messages: true, study: true, clipboard: false, focus: true, health: true, shortcuts: false }

/** Built-in tip id to its group. A tip that isn't here (the user's own) belongs to none. */
export const GROUP_OF: Readonly<Record<string, GroupId>> = {
  'builtin-unread': 'messages',
  'builtin-assignment': 'study',
  'builtin-copy-loop': 'hand',
  'builtin-stuck': 'hand',
  'builtin-explain-error': 'hand',
  'builtin-dialog-waiting': 'hand',
  'builtin-unfinished-form': 'hand',
  'builtin-clip-tracking': 'clipboard',
  'builtin-clip-date': 'clipboard',
  'builtin-clip-address': 'clipboard',
  'builtin-clip-error': 'clipboard',
  'builtin-agent-finished': 'productivity',
  'builtin-agent-needs-you': 'productivity',
  'builtin-agent-waiting-long': 'productivity',
  'builtin-meeting-soon': 'productivity',
  'builtin-doomscroll': 'focus',
  'builtin-agent-still-going': 'focus',
  'builtin-meeting-quiet': 'focus',
  'builtin-focus-streak': 'health',
  'builtin-wind-down': 'health',
  'builtin-break': 'health',
  'builtin-welcome-back': 'productivity',
  'builtin-tldr': 'productivity',
  'builtin-tip-panel': 'shortcuts',
  'builtin-tip-hide': 'shortcuts',
  'builtin-tip-stop': 'shortcuts',
}

/** What turning a group on enables when none of its tips is on yet. */
export const STARTER_TIPS: Readonly<Record<GroupId, readonly string[]>> = {
  hand: ['builtin-copy-loop', 'builtin-stuck', 'builtin-dialog-waiting', 'builtin-unfinished-form'],
  productivity: ['builtin-agent-finished', 'builtin-agent-needs-you', 'builtin-agent-waiting-long', 'builtin-welcome-back', 'builtin-tldr'],
  messages: ['builtin-unread'],
  study: ['builtin-assignment'],
  clipboard: ['builtin-clip-tracking', 'builtin-clip-date', 'builtin-clip-address', 'builtin-clip-error'],
  focus: ['builtin-doomscroll', 'builtin-meeting-quiet'],
  health: ['builtin-break', 'builtin-wind-down'],
  shortcuts: ['builtin-tip-panel', 'builtin-tip-hide', 'builtin-tip-stop'],
}

export function groupOf(recipeId: string): GroupId | null {
  return Object.prototype.hasOwnProperty.call(GROUP_OF, recipeId) ? GROUP_OF[recipeId]! : null
}

/** Whether a tip's group lets it run. The user's own routines have no group, so it always does. */
export function groupAllows(recipeId: string, groups: GroupSwitches): boolean {
  const g = groupOf(recipeId)
  return g === null || groups[g]
}

/** Switches from storage or IPC: only booleans for known groups count; the rest keep `base`. */
/** Groups added after people had already saved settings: off for them until they switch one on. */
export const ADDED_LATER: readonly GroupId[] = ['messages', 'study']

export function parseGroups(v: unknown, base: GroupSwitches = DEFAULT_GROUPS): GroupSwitches {
  const saved = Boolean(v && typeof v === 'object')
  const o = (saved ? v : {}) as Record<string, unknown>
  const out = { ...base }
  // A saved set of switches never gains a new group already on: that would start noticing something new unasked.
  if (saved) for (const id of ADDED_LATER) out[id] = false
  for (const id of GROUP_IDS) if (typeof o[id] === 'boolean') out[id] = o[id] as boolean
  return out
}

/**
 * Settings saved before groups existed: a group is on exactly when one of its tips is on,
 * so the set of tips that can fire is the same as before. Nothing is switched on or off.
 */
export function groupsFromEnabled(enabledIds: Iterable<string>): GroupSwitches {
  const out: GroupSwitches = { hand: false, productivity: false, messages: false, study: false, clipboard: false, focus: false, health: false, shortcuts: false }
  for (const id of enabledIds) {
    const g = groupOf(id)
    // Groups added since stay off: those settings never agreed to what they notice.
    if (g && !ADDED_LATER.includes(g)) out[g] = true
  }
  return out
}
