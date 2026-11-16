import { useId, useState } from 'react'
import { hasSkipped, receiptHeadline, type TaskReceipt } from '@shared/receipt'
import { CheckIcon, ChevronIcon, StopIcon, WarnIcon } from '../shared/icons'

/** The mark in front of the headline: done, caution (something was skipped), stopped, or failed. */
export function ReceiptMark({ receipt }: { receipt: TaskReceipt }) {
  const skipped = hasSkipped(receipt)
  if (receipt.outcome === 'stopped') return <StopIcon />
  if (receipt.outcome === 'failed' || receipt.outcome === 'limit' || skipped) return <WarnIcon />
  return <CheckIcon />
}

/** The plan and the steps of a task. Used in the chat and in History. */
export function ReceiptBody({ receipt, id }: { receipt: TaskReceipt; id?: string }) {
  const long = receipt.steps.length > 12
  return (
    <div className="receipt__body" id={id}>
      {receipt.plan && (
        <div className="receipt__plan">
          <p className="receipt__label">Plan</p>
          <p className="receipt__goal">{receipt.plan.goal}</p>
          <p className="receipt__done">Done when: {receipt.plan.doneWhen}</p>
        </div>
      )}
      <p className="receipt__label">Steps</p>
      <ol className="receipt__steps" tabIndex={long ? 0 : undefined} role={long ? 'group' : undefined} aria-label={long ? 'Steps of this task' : undefined} data-long={long || undefined}>
        {receipt.more && (
          <li className="receipt__more" aria-hidden="true">
            Earlier steps are not shown
          </li>
        )}
        {receipt.steps.map((s) => (
          <li key={s.id} className="receipt__step" data-state={s.state}>
            <span className="receipt__text">{s.text}</span>
            {s.note && <span className="receipt__state">{s.note}</span>}
            {s.state === 'failed' && !s.note && <span className="receipt__state">Failed</span>}
          </li>
        ))}
      </ol>
    </div>
  )
}

/** What a finished task did, under its last reply. Collapsed by default. */
export function Receipt({ receipt, onOpenHistory }: { receipt: TaskReceipt; onOpenHistory?: (taskId: string) => void }) {
  const [open, setOpen] = useState(false)
  const bodyId = useId()
  const skipped = hasSkipped(receipt)
  return (
    <div className="receipt" data-outcome={receipt.outcome} data-skipped={skipped || undefined}>
      <button type="button" className="receipt__head" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
        <span className="receipt__mark" aria-hidden="true">
          <ReceiptMark receipt={receipt} />
        </span>
        <span className="receipt__line">{receiptHeadline(receipt)}</span>
        <span className="receipt__toggle" data-open={open || undefined}>
          {open ? 'Hide' : 'Show'} <ChevronIcon />
        </span>
      </button>
      {open && (
        <>
          <ReceiptBody receipt={receipt} id={bodyId} />
          {onOpenHistory && (
            <p className="receipt__foot">
              <button type="button" className="linkbtn" onClick={() => onOpenHistory(receipt.taskId)}>
                Open in History
              </button>
            </p>
          )}
        </>
      )}
    </div>
  )
}
