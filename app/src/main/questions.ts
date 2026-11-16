/**
 * Follow-up questions (D82): one agent's question waiting for the user, with up to three answers
 * to pick from and the message box for any other answer. Nothing here touches the desktop.
 *
 * The agent's ask_user call can only wait so long (an agent CLI gives a tool call about 150 s), so
 * after QUESTION_WAIT_MS the call returns `waiting` and the question becomes `late`: it stays on
 * screen, and an answer then goes to the agent as the user's next message instead.
 */

import type { QuestionView } from '@shared/ipc'
import type { QuestionStatus } from '@shared/protocol'

/** How long ask_user waits for an answer before it lets the agent end its turn. Under the CLIs' 150 s tool limit. */
export const QUESTION_WAIT_MS = 110_000

export interface QuestionAnswer {
  status: QuestionStatus
  answer: string | null
  choice: number | null
}

interface Pending {
  view: QuestionView
  done: ((a: QuestionAnswer) => void) | null
  timer: ReturnType<typeof setTimeout> | null
}

export class Questions {
  private pending: Pending | null = null

  constructor(private onChange: () => void, private waitMs = QUESTION_WAIT_MS) {}

  get current(): QuestionView | null {
    return this.pending?.view ?? null
  }

  /** Show a question and wait for the answer. A newer question replaces an older one, which reads as stopped. */
  ask(id: string, question: string, options: readonly string[]): Promise<QuestionAnswer> {
    this.settle({ status: 'stopped', answer: null, choice: null })
    return new Promise((done) => {
      const p: Pending = { view: { id, question, options: [...options], late: false }, done, timer: null }
      p.timer = setTimeout(() => {
        if (this.pending !== p) return
        // The agent stops waiting; the question stays for the user.
        p.done?.({ status: 'waiting', answer: null, choice: null })
        p.done = null
        p.timer = null
        p.view = { ...p.view, late: true }
        this.onChange()
      }, this.waitMs)
      this.pending = p
      this.onChange()
    })
  }

  /**
   * The user's answer: an option's index, or their own words (choice null). Returns `live` when it went
   * back into the running call, `late` when the caller must send it as the next message, or null when
   * there is no such question.
   */
  answer(id: string, text: string, choice: number | null): 'live' | 'late' | null {
    const p = this.pending
    if (!p || p.view.id !== id) return null
    const live = p.done !== null
    this.settle({ status: 'answered', answer: text, choice })
    return live ? 'live' : 'late'
  }

  /** The task ended or was stopped: a call still waiting gets `stopped`. A late question stays unless `all`. */
  cancel(all = false): void {
    if (!this.pending) return
    if (this.pending.done || all) this.settle({ status: 'stopped', answer: null, choice: null })
  }

  private settle(a: QuestionAnswer): void {
    const p = this.pending
    if (!p) return
    if (p.timer) clearTimeout(p.timer)
    this.pending = null
    p.done?.(a)
    this.onChange()
  }
}
