/**
 * Copies of the images Klip's agents sent to their AI apps, so the user can see what left the Mac
 * (sent-image-preview). Memory only: never the disk, the store, a log or the renderer's storage
 * (security rule 8). Each is kept for KEEP_MS, at most MAX_KEPT in all, and all go when Klip quits.
 * One timer, for the next expiry, so nothing polls (docs/23-energy.md).
 */

import type { SentImageView } from '@shared/ipc'

export const KEEP_MS = 30 * 60_000
export const MAX_KEPT = 20

type Entry = { chatId: string; src: string; until: number }
type Gone = Extract<SentImageView, { state: 'gone' }>['why']

export interface SentImageClock {
  now(): number
  setTimer(fn: () => void, ms: number): unknown
  clearTimer(handle: unknown): void
}

export class SentImages {
  private kept = new Map<string, Entry>()
  /** Why a copy this session had is gone. Ids only, so the chat can say so. */
  private gone = new Map<string, Gone>()
  private timer: unknown = null

  constructor(
    private clock: SentImageClock,
    private onChange: () => void,
  ) {}

  put(messageId: string, chatId: string, jpegBase64: string): void {
    const now = this.clock.now()
    this.kept.delete(messageId)
    this.kept.set(messageId, { chatId, src: `data:image/jpeg;base64,${jpegBase64}`, until: now + KEEP_MS })
    // Oldest first: Map keeps insertion order.
    while (this.kept.size > MAX_KEPT) {
      const oldest = this.kept.keys().next().value as string
      this.drop(oldest, 'expired')
    }
    this.schedule()
  }

  /** What the chat shows for a message that sent an image, or null if this session never held it (then: gone when Klip quit). */
  view(messageId: string): SentImageView | null {
    const e = this.kept.get(messageId)
    if (e && e.until > this.clock.now()) return { state: 'kept', src: e.src, until: e.until }
    if (e) this.drop(messageId, 'expired')
    const why = this.gone.get(messageId)
    return why ? { state: 'gone', why } : null
  }

  dropChat(chatId: string): void {
    for (const [id, e] of [...this.kept]) if (e.chatId === chatId) this.drop(id, 'deleted')
    this.schedule()
  }

  /** Everything, at once: a wipe, or Klip losing permission to see the screen. */
  wipe(): void {
    for (const id of [...this.kept.keys()]) this.drop(id, 'deleted')
    this.schedule()
  }

  size(): number {
    return this.kept.size
  }

  private drop(id: string, why: Gone): void {
    if (!this.kept.delete(id)) return
    this.gone.set(id, why)
    if (this.gone.size > 500) this.gone.delete(this.gone.keys().next().value as string)
  }

  private schedule(): void {
    if (this.timer !== null) this.clock.clearTimer(this.timer)
    this.timer = null
    let next = Infinity
    for (const e of this.kept.values()) next = Math.min(next, e.until)
    if (next === Infinity) return
    this.timer = this.clock.setTimer(() => {
      this.timer = null
      const now = this.clock.now()
      for (const [id, e] of [...this.kept]) if (e.until <= now) this.drop(id, 'expired')
      this.schedule()
      this.onChange()
    }, Math.max(0, next - this.clock.now()))
  }
}
