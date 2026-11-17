/**
 * The habit-memory pact (docs/20-habit-memory.md section 5, rule 1): a second consent, separate
 * from proactive mode's, shown once when the user turns Habit memory on. It lists exactly the
 * fields `formatRecord` writes and what is never recorded. Raise the version whenever the log
 * starts to hold something new: an older acceptance then turns habit memory off until the user
 * reads and accepts again.
 */

import type { HabitsPactView } from '@shared/ipc'
import { SITE_LABELS } from './sites'

// 3 (D84): coursework sites joined the site list.
export const HABITS_PACT_VERSION = 3

export const HABITS_PACT: HabitsPactView = {
  version: HABITS_PACT_VERSION,
  title: 'Let Klip remember your habits?',
  logged: [
    'When a Routine ran, to the minute',
    'Which Routine, by its id, never its text',
    'Why it ran: by hand, on its schedule, from an offer or from the quick bar',
    'Where you were: the app, or a site from the list below',
    'How it ended (done, stopped or failed) and how long it took',
    'Offers Klip made and how you answered',
    'When you switch back and forth between two apps, only the two app ids',
  ],
  never: ['Window titles or web addresses', 'Page text or keystrokes', 'What you copy', 'Screenshots', 'What you ask agents, or what you type into a Routine', 'File names'],
  sites: SITE_LABELS,
  where: 'Kept on this Mac only, in habits/log.jsonl and habits/habits.md, for 90 days. You can read, edit or delete it any time.',
}
