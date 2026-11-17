/**
 * Doodle mode: the marks an agent draws on the screen (circles, arrows, notes). Display only:
 * nothing here clicks or types. It keeps which marks are up, what the user took down, and when
 * nothing expires on its own. Moved out of the controller as it was.
 */
import { describeHeldNotes, describeMarks, forCall, withoutDismissed, type Dismissed, type DoodleMessage } from '@shared/doodle'
import type { Session } from './session'

export interface DoodleDeps {
  sessions: ReadonlyMap<string, Session>
  /** A line in the agent's chat. */
  note(s: Session, text: string): void
  saveCalls(on: boolean): void
  emit(): void
  /** Tell the controller the marks changed. */
  syncEscape(): void
  /** Ask this agent (or the main one) to mark the next step. */
  next(sessionId: string | null): void
}

export class DoodleHost {
  constructor(private readonly d: DoodleDeps) {}

  /** The marks on screen now, or null. */
  get current(): DoodleMessage | null {
    return this.doodle?.msg ?? null
  }

  private doodle: { msg: DoodleMessage; at: number } | null = null
  private dismissed: Dismissed | null = null
  /** The agent that drew the current marks, for the Next button. */
  private doodleBy: string | null = null
  /** Show sticky notes on screen even while a microphone or camera is on. */
  calls = false

  /**
   * Marks from the agent, already checked whole. A new set (new window id) is announced in the chat.
   * The same set sent again (re-placed after a scroll) never brings back what the user removed. Marks have
   * no timer: they stay until the user clears or closes them, another app comes to the front, or Klip quits.
   */
  show(sessionId: string, incoming: DoodleMessage | null): void {
    const known = incoming !== null && (this.doodle?.msg.windowId === incoming.windowId || this.dismissed?.windowId === incoming.windowId)
    const sameSet = known && this.doodle !== null
    if (incoming && !known) this.dismissed = null
    const whole = withoutDismissed(incoming, this.dismissed)
    if (incoming && !known) this.doodleBy = sessionId
    // During a call the notes' words go to the chat, not the screen, unless the user allowed them.
    const { shown, held } = whole ? forCall(whole, this.calls) : { shown: null, held: [] }
    if (whole && !known) {
      const s = this.d.sessions.get(sessionId)
      if (s) {
        this.d.note(s, describeMarks(whole))
        if (held.length > 0) this.d.note(s, describeHeldNotes(held))
      }
    }
    if (!shown) {
      if (!incoming) this.dismissed = null
      this.doodle = null
      this.d.syncEscape()
      this.d.emit()
      return
    }
    this.doodle = { msg: shown, at: sameSet ? this.doodle!.at : Date.now() }
    this.d.syncEscape()
    this.d.emit()
  }

  setCalls(on: unknown): void {
    if (typeof on !== 'boolean') return
    this.calls = on
    this.d.saveCalls(on)
    this.d.emit()
  }

  /** The Next button: ask the agent that drew the route to mark the next step. Same door as typing. */
  markNext(): void {
    this.d.next(this.doodleBy)
  }

  clear(): void {
    if (!this.doodle) return
    this.dismissed = { windowId: this.doodle.msg.windowId, ids: [], all: true }
    this.doodle = null
    this.d.syncEscape()
    this.d.emit()
  }

  remove(markId: unknown): void {
    if (typeof markId !== 'string' || !this.doodle) return
    const windowId = this.doodle.msg.windowId
    const ids = [...(this.dismissed?.windowId === windowId ? this.dismissed.ids : []), markId]
    this.dismissed = { windowId, ids, all: false }
    const marks = this.doodle.msg.marks.filter((m) => m.id !== markId)
    this.doodle = marks.length > 0 ? { msg: { ...this.doodle.msg, marks }, at: this.doodle.at } : null
    this.d.syncEscape()
    this.d.emit()
  }
}
