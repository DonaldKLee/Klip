/**
 * The site watch list (docs/20-habit-memory.md section 5, rule 3): the only site names habit
 * memory ever writes down. The browser's window title is matched here, in memory, against a few
 * lowercase words, and only the label comes out ("Gmail"); the title itself goes nowhere. A page
 * that matches nothing is recorded as the browser app alone. The list is shown to the user in the
 * habit-memory pact and in Settings (`HabitsState.sites`).
 */

import { BROWSERS } from '@shared/activity'
import { isSiteLabel } from '@shared/habits'

export const SITE_WATCH: ReadonlyArray<{ label: string; contains: string }> = [
  { label: 'Gmail', contains: 'gmail' },
  { label: 'Outlook', contains: 'outlook' },
  { label: 'Google Calendar', contains: 'google calendar' },
  { label: 'Google Docs', contains: 'google docs' },
  { label: 'Google Sheets', contains: 'google sheets' },
  { label: 'Google Drive', contains: 'google drive' },
  { label: 'GitHub', contains: 'github' },
  { label: 'Jira', contains: 'jira' },
  { label: 'Notion', contains: 'notion' },
  { label: 'Slack', contains: 'slack' },
  { label: 'LinkedIn', contains: 'linkedin' },
  { label: 'Canvas', contains: 'canvas' },
  // Coursework (D84), so habit memory can learn when and where homework happens.
  { label: 'Google Classroom', contains: 'google classroom' },
  { label: 'Blackboard', contains: 'blackboard' },
  { label: 'Moodle', contains: 'moodle' },
  { label: 'Brightspace', contains: 'brightspace' },
  { label: 'Gradescope', contains: 'gradescope' },
  { label: 'PrairieLearn', contains: 'prairielearn' },
  { label: 'Schoology', contains: 'schoology' },
]

export const SITE_LABELS: readonly string[] = SITE_WATCH.map((s) => s.label).filter(isSiteLabel)

/** The watch-list label for a browser window, or null. The title is only read, never kept. */
export function siteOf(bundleId: string | null | undefined, title: string | null | undefined): string | null {
  if (!bundleId || !title || !BROWSERS.includes(bundleId)) return null
  const t = title.toLowerCase()
  return SITE_WATCH.find((s) => t.includes(s.contains))?.label ?? null
}
