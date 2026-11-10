import { useState } from 'react'
import { truncatePreview } from '@shared/approval-preview'

/**
 * The text a ghost is about to type, shown on an approval card. Plain text only: it is a React
 * text child, so nothing in it is ever read as markup or as an instruction (security rule 6).
 * It lives only as long as the card does (rule 8).
 */
export function ApprovalPreview({ text, compact = false, kind = 'type' }: { text: string; compact?: boolean; kind?: 'type' | 'save' }) {
  const [all, setAll] = useState(false)
  const { shown, truncated } = truncatePreview(text)
  const count = [...text].length
  return (
    <div className="approval-preview" data-compact={compact || undefined} data-all={all || undefined}>
      <pre className="approval-preview__text" tabIndex={all ? 0 : undefined} aria-label={kind === 'save' ? 'Text of the note' : 'Text to be typed'}>
        {all || !truncated ? text : `${shown}…`}
      </pre>
      <div className="approval-preview__foot">
        <span>
          {count} character{count === 1 ? '' : 's'}
        </span>
        {truncated && (
          <button type="button" className="approval-preview__toggle" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? 'Show less' : 'Show all'}
          </button>
        )}
      </div>
    </div>
  )
}
