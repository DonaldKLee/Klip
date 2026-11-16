/**
 * A follow-up question (D82): the agent's answers as buttons under its question, which is already in
 * the chat as its message. The message box is the "Other" answer: what the user types there answers
 * the question. The options are the agent's words, shown as plain text. Choosing one only sends that
 * text; nothing here touches the desktop.
 */

import { useEffect, useState } from 'react'
import type { QuestionView } from '@shared/ipc'

export function QuestionCard({ sessionId, question, name, compact = false }: { sessionId: string; question: QuestionView; name: string; compact?: boolean }) {
  const [sent, setSent] = useState<number | null>(null)
  useEffect(() => setSent(null), [question.id])
  const pick = (i: number) => {
    if (sent !== null) return
    setSent(i)
    void window.kirogo.answerQuestion(sessionId, question.id, i, null)
  }
  return (
    <div
      className="question"
      data-compact={compact || undefined}
      role="group"
      aria-label={`${name} asks: ${question.question}`}
      onKeyDown={(e) => {
        // 1, 2 or 3 picks that answer while focus is on the card.
        if (e.metaKey || e.ctrlKey || e.altKey) return
        const i = Number(e.key) - 1
        if (Number.isInteger(i) && i >= 0 && i < question.options.length) {
          e.preventDefault()
          pick(i)
        }
      }}
    >
      <ol className="question__options">
        {question.options.map((o, i) => (
          <li key={i}>
            <button type="button" className="question__option" disabled={sent !== null} aria-keyshortcuts={String(i + 1)} onClick={() => pick(i)}>
              <span className="question__key" aria-hidden="true">
                {i + 1}
              </span>
              <span className="question__text">{o}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="question__other">Or type your own answer below.</p>
    </div>
  )
}

/** The message box's placeholder while a question waits for the user. */
export function answerPlaceholder(name: string): string {
  return `Answer ${name}, or pick one above`
}
