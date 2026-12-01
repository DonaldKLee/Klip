/** The words under a sent image's copy in the chat (sent-image-preview). Pure. */

import type { SentImageView } from './ipc'

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export function sentImageCaption(view: SentImageView, sentAt: number, time: (ms: number) => string = clock): string {
  if (view.state === 'kept') return `Kept until ${time(view.until)}, then deleted`
  switch (view.why) {
    case 'expired':
      return `Image deleted after 30 minutes · sent ${time(sentAt)}`
    case 'quit':
      return `Image deleted when Klip quit · sent ${time(sentAt)}`
    case 'deleted':
      return `Image deleted · sent ${time(sentAt)}`
    case 'off_record':
      return 'Not kept: this chat is off the record'
  }
}

export function sentImageAlt(appLine: string, sentAt: number, time: (ms: number) => string = clock): string {
  // "Sent an image of the screen to Claude Code." → "Image of the screen sent to Claude Code at 3:12 PM"
  const to = /to (.+?)\.?$/.exec(appLine)?.[1] ?? 'your AI app'
  return `Image of the screen sent to ${to} at ${time(sentAt)}`
}
