/**
 * Which message offers "Try again": the latest notice that asks for it, as long as the user has not
 * written anything since. An agent that stopped mid-task and an approval that timed out both set it.
 * A decline the user chose never does.
 */
export function retryMessageId(messages: readonly { id: string; role: string; retry?: boolean }[]): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!
    if (m.role === 'user') return null
    if (m.role === 'system' && m.retry === true) return m.id
  }
  return null
}

/** The chat line for an approval that was not approved. A timeout can be retried; a decline was the user's choice. */
export function declinedNotice(outcome: 'declined' | 'expired'): { text: string; retry: boolean } {
  return outcome === 'expired' ? { text: 'Declined: timed out. Nobody answered in 60 seconds.', retry: true } : { text: 'Declined.', retry: false }
}
