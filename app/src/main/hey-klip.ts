/**
 * "Hey Klip" (docs/19-hey-klip.md): wait for the wake phrase, take one request, send it.
 *
 * It reuses the one speech helper (faster-whisper, on this Mac). The helper listens until
 * someone speaks and pauses, transcribes that one utterance, and Klip checks whether it
 * starts with "hey Klip". If not, the text is dropped on the spot: it is never stored, logged
 * or sent anywhere. If so, what follows goes to the selected helper as an ordinary chat
 * message, so it shows in the chat and passes the same policy and approvals as a typed one.
 *
 * Nothing here can approve a card, turn Remote control on or change a setting; see
 * shared/hey-klip.ts. Side effects are injected, so this is tested with fakes.
 */

import type { DictationEvent, PromptOptions } from '@shared/ipc'
import { acknowledgement, parseWake, routeRequest, type HeyMode, type HeyPhase, type HeyView } from '@shared/hey-klip'
import type { ListenOptions } from './dictation'

export type { HeyPhase, HeyView }

export interface HeyListener {
  listen(options: ListenOptions): void
  cancel(): void
}

export interface HeyActions {
  /** The helper a request goes to (the selected one), and whether its Remote control is on. */
  target(): { id: string; remoteOn: boolean } | null
  send(sessionId: string, text: string, options: PromptOptions): void
  /** Say a short line; resolves when it is said or stopped. */
  say(line: string): Promise<void>
  /** Stop Klip talking, for "never mind". */
  hush(): void
  /** Someone else has the microphone or Klip is talking, so wait. */
  hold(): boolean
}

export interface HeyTimers {
  after(ms: number, fn: () => void): () => void
  now(): number
}

/** How long to wait for the first words of a request after a bare "hey Klip". */
const ASK_WAIT_S = 6
/** Give up on a quiet room after this long and listen again (also frees the helper's buffer). */
const WAKE_WAIT_S = 25
/** Longest a single utterance is kept in memory. */
const WAKE_MAX_S = 10
const RETRY_MS = 700
/** One request at a time: a second wake inside this window is ignored. */
export const COOLDOWN_MS = 3000

export function promptOptionsFor(mode: HeyMode): PromptOptions {
  switch (mode.kind) {
    case 'glance':
      return { glance: true }
    case 'study':
      return { study: mode.seconds }
    case 'breakdown':
      return { breakdown: true }
    case 'show':
      return { show: true }
    default:
      return {}
  }
}

export class HeyKlip {
  private enabled = false
  private phase: HeyPhase = 'off'
  private listening = false
  private problem: string | null = null
  private cancelTimer: (() => void) | null = null
  private lastSentAt = -Infinity
  /** Bumped on every start and stop, so a late callback from an old round does nothing. */
  private round = 0

  constructor(
    private listener: HeyListener,
    private actions: HeyActions,
    private timers: HeyTimers,
    private onChange: () => void,
  ) {}

  view(): HeyView {
    return { on: this.enabled, phase: this.phase, problem: this.problem }
  }

  setEnabled(on: boolean): void {
    if (on === this.enabled) return
    this.enabled = on
    this.round++
    this.clearTimer()
    if (on) {
      this.problem = null
      this.phase = 'waiting'
      this.onChange()
      this.cycle()
      return
    }
    if (this.listening) this.listener.cancel()
    this.listening = false
    this.phase = 'off'
    this.onChange()
  }

  dispose(): void {
    this.setEnabled(false)
  }

  /** Push to talk or an answer Klip asked for took the microphone: listen again when it is free. */
  preempted(): void {
    if (!this.enabled || !this.listening) return
    this.listening = false
    if (this.phase === 'asking') this.phase = 'waiting'
    this.later()
  }

  /**
   * Klip is about to talk. Stop listening so it can't hear itself: a reply is model output,
   * and one that began "Hey Klip" must never start a request.
   */
  pause(): void {
    if (!this.enabled || !this.listening) return
    this.listener.cancel()
    this.listening = false
    if (this.phase === 'asking') this.phase = 'waiting'
    this.later()
  }

  /** Dictation events that belong to this loop. */
  onDictation(e: DictationEvent): void {
    if (!this.enabled || !this.listening) return
    if (e.error) {
      // Stop for good: a blocked microphone would otherwise be retried forever.
      this.listening = false
      this.problem = e.error
      this.enabled = false
      this.phase = 'off'
      this.round++
      this.onChange()
      return
    }
    if (e.final) {
      this.listening = false
      this.handle(e.text)
      return
    }
    // Quiet room, or another owner took the microphone: listen again soon.
    if (e.state === 'idle') {
      this.listening = false
      // Nobody answered "yes?": back to waiting for the phrase.
      if (this.phase === 'asking') return this.backToWaiting()
      this.later()
    }
  }

  // ---- the loop ----------------------------------------------------------------------

  private cycle(): void {
    if (!this.enabled) return
    if (this.listening) return
    if (this.actions.hold()) return this.later()
    this.listening = true
    const asking = this.phase === 'asking'
    this.listener.listen({ endpoint: true, waitS: asking ? ASK_WAIT_S : WAKE_WAIT_S, maxS: asking ? 20 : WAKE_MAX_S })
  }

  private later(ms = RETRY_MS): void {
    this.clearTimer()
    const round = this.round
    this.cancelTimer = this.timers.after(ms, () => {
      this.cancelTimer = null
      if (round === this.round) this.cycle()
    })
  }

  private clearTimer(): void {
    this.cancelTimer?.()
    this.cancelTimer = null
  }

  private backToWaiting(): void {
    this.phase = this.enabled ? 'waiting' : 'off'
    this.onChange()
    this.later(300)
  }

  // ---- what was heard ----------------------------------------------------------------

  private handle(heard: string): void {
    // Asked "yes?" and now has the request: it needs no wake phrase.
    if (this.phase === 'asking') return this.dispatch(heard.trim())
    const wake = parseWake(heard)
    // Not for Klip: dropped here, never kept.
    if (!wake.woke) return this.later(0)
    if (wake.rest) return this.dispatch(wake.rest)
    this.ask()
  }

  /** A bare "hey Klip": say yes, then listen for the request. */
  private ask(): void {
    const round = this.round
    this.phase = 'asking'
    this.onChange()
    void this.actions.say('Yes?').finally(() => {
      if (round !== this.round || !this.enabled) return
      this.cycle()
    })
  }

  private dispatch(request: string): void {
    const target = this.actions.target()
    const mode = routeRequest(request, target?.remoteOn ?? false)
    if (mode.kind === 'cancel') {
      this.actions.hush()
      return this.backToWaiting()
    }
    if (mode.kind === 'none') return this.backToWaiting()
    if (!target) {
      this.phase = 'sending'
      this.onChange()
      void this.actions.say('Open a helper first, then ask me again.').finally(() => this.backToWaiting())
      return
    }
    if (this.timers.now() - this.lastSentAt < COOLDOWN_MS) return this.backToWaiting()
    this.lastSentAt = this.timers.now()
    this.phase = 'sending'
    this.onChange()
    // The request goes in as the user's own message, whatever the mode.
    this.actions.send(target.id, request, promptOptionsFor(mode))
    const ack = acknowledgement(mode)
    if (ack) void this.actions.say(ack).finally(() => this.backToWaiting())
    else this.backToWaiting()
  }
}
