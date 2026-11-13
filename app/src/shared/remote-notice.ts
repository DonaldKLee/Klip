/**
 * The notice shown the first time someone turns Remote control on, and the fine print that
 * stays in Settings. It is information only: it grants nothing, blocks nothing, and every
 * action is still judged by the policy engine (D56). Words live here so the pop-up, the quick
 * bar and Settings say the same thing and tests can pin them.
 */

export const REMOTE_NOTICE_TITLE = 'Before you let an agent use your Mac'

export interface NoticeRow {
  id: 'acts' | 'sees' | 'tricks'
  title: string
  body: string
  /** The last row is drawn as a warning. */
  warn?: boolean
}

export const REMOTE_NOTICE_ROWS: readonly NoticeRow[] = [
  { id: 'acts', title: 'It clicks and types for you', body: 'It can open apps, press buttons and fill in forms. What you approve is on you, so read each card before you say yes.' },
  { id: 'sees', title: 'It reads your screen', body: 'It reads the text and controls on your screen, and that goes to the company behind your AI app. An image goes only after you say yes. Keep private screens like banking or health out of view.' },
  { id: 'tricks', title: 'Words on a page can fool an AI', body: 'A web page, email or file can hide text meant to steer an agent. Klip treats what it reads as plain text and asks before it sends, pays or deletes. That lowers the risk. It does not remove it.', warn: true },
] as const

export const REMOTE_NOTICE_CONFIRM = 'I understand'
export const REMOTE_NOTICE_SKIP = "Don't show this again"

/** How to take control back, in words, with the user's own stop shortcut when they have one. */
export function remoteStopLine(stopKeys: string | null): string {
  const keys = stopKeys ? `, or press ${stopKeys}` : ''
  // A shortcut that ends in "." (⌥⌘.) already ends the sentence.
  return `To stop at any time: press Esc, click Stop at the top right of your screen${keys}${keys.endsWith('.') ? '' : '.'}`
}

/** The notice appears when Remote control is about to go on and the user has not dismissed it for good. */
export function needsRemoteNotice(seen: boolean, turningOn: boolean): boolean {
  return turningOn && !seen
}

/** Fine print for Settings: the three points as one paragraph a reader can skim. */
export const REMOTE_FINE_PRINT = REMOTE_NOTICE_ROWS.map((r) => `${r.title}. ${r.body}`).join(' ')
