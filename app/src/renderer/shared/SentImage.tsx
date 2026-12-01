/**
 * An image of the screen an agent sent to its AI app (sent-image-preview): a small copy the user can
 * open in place for 30 minutes, then a line that says it was deleted. Same box either way, so the chat
 * doesn't jump. The copy lives in main's memory only; this only shows the data: URL it is given.
 */

import { useState } from 'react'
import type { SentImageView } from '@shared/ipc'
import { sentImageAlt, sentImageCaption } from '@shared/sent-image'

export function SentImage({ text, view, at }: { text: string; view: SentImageView; at: number }) {
  const [open, setOpen] = useState(false)
  const kept = view.state === 'kept' && view.src.startsWith('data:image/jpeg;base64,')
  return (
    <div className="sentimg" role="group" aria-label={text}>
      <p className="sentimg__text">{text}</p>
      {kept ? (
        <button
          type="button"
          className="sentimg__thumb"
          data-open={open || undefined}
          aria-expanded={open}
          aria-label={open ? 'Make the image smaller' : 'Show the image larger'}
          onClick={() => setOpen((o) => !o)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && open) {
              e.stopPropagation()
              setOpen(false)
            }
          }}
        >
          <img src={view.src} alt={sentImageAlt(text, at)} draggable={false} />
        </button>
      ) : view.state === 'gone' && view.why !== 'off_record' ? (
        <div className="sentimg__thumb sentimg__thumb--gone" aria-hidden="true" />
      ) : null}
      <p className="sentimg__caption">{sentImageCaption(view, at)}</p>
    </div>
  )
}
