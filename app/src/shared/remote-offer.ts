/**
 * When an agent can only look or point (Remote control is off) and the task needs
 * clicking, typing or opening an app, it should not hand the user a to-do list. It says so in
 * one line and ends its reply with a marker. Klip strips the marker and shows one button:
 * "Turn on Remote control and do it". The agent proposes; the user's click is what turns
 * Remote control on, so the policy engine and the approvals are untouched (D61). Pure.
 */

export const REMOTE_MARKER = '[[needs-remote-control]]'

/** The sentence added to an agent's instructions while it cannot act. */
export function remoteOfferInstruction(): string {
  return `(If the task needs you to click, type, scroll or open an app, do not give the user a list of steps to do themselves. Say in one short sentence that Remote control is off, and end your reply with the exact line ${REMOTE_MARKER} so Klip can offer a button that turns Remote control on and runs the task. If a detail is missing and a sensible default exists, use it and say what you assumed.)\n`
}

/**
 * The sentence added while macOS hasn't let Klip see the screen. The agent doesn't just say it can't
 * see: it asks, and Klip's button takes the user to the permission and then runs the task.
 */
export function screenOfferInstruction(): string {
  return `(macOS hasn’t let Klip see or use the screen yet, so the desktop tools will fail. Answer what you can without them. If the request needs the screen, do not just say you can’t see it: say in one short sentence that Klip needs permission to see the screen, and end your reply with the exact line ${REMOTE_MARKER} so Klip can offer a button that asks macOS and then runs the task.)\n`
}

/**
 * The sentence added to a tapped glance. A glance only looks, so after it suggests what to do next
 * it must not do it. If a sensible next step needs clicking, typing, scrolling or opening an app, it
 * ends with the marker so Klip can offer one button that turns Remote control on and runs that step.
 */
export function glanceOfferInstruction(): string {
  return `(You can only look right now. After you suggest the next step, if that step needs clicking, typing, scrolling or opening an app, do not do it and do not hand the user a list to do by hand. Name the one next step in a short sentence and end your reply with the exact line ${REMOTE_MARKER} so Klip can offer a button that turns Remote control on and does it. If the next step is only something the user reads or decides, do not add the line.)\n`
}

/** The offer button's words: what the user's one click turns on. */
export function offerLabel(remoteOff: boolean, screenMissing: boolean): string {
  if (remoteOff) return 'Turn on Remote control and do it'
  return screenMissing ? 'Let Klip see your screen and do it' : 'Turn on Remote control and do it'
}

/** The reply without the marker, and whether it carried one. */
export function extractRemoteOffer(text: string): { text: string; offer: boolean } {
  if (!text.includes(REMOTE_MARKER)) return { text, offer: false }
  return { text: text.split(REMOTE_MARKER).join('').replace(/\n{3,}/g, '\n\n').trim(), offer: true }
}

/** The newest reply that offers it, until the user writes again. Never a reply older than their latest message. */
export function offerMessageId(messages: readonly { id: string; role: string; offerRemote?: boolean }[]): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!
    if (m.role === 'user') return null
    if (m.role === 'ghost' && m.offerRemote === true) return m.id
  }
  return null
}
