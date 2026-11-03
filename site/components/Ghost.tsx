import type { CSSProperties } from 'react'

import type { Badge, LookId } from '@/lib/site'

const BADGE_TEXT: Record<Badge, string> = {
  'dot-cyan': 'Looking',
  live: 'Using the mouse',
  'dot-violet': 'Needs you',
  check: 'Done',
  pause: 'Stopped',
  'ring-green': 'Chatting',
  alert: 'Problem',
}

type Props = {
  look: LookId
  size?: number
  badge?: Badge | null
  name?: string
  /** Faces left instead of right. */
  flip?: boolean
  /** Shows the small cursor the app puts on the name tag of the ghost holding the mouse. */
  cursor?: boolean
  className?: string
  style?: CSSProperties
}

/** One ghost from the app's sticker sheet. State shows as a badge and in words, never by color alone. */
export function Ghost({ look, size = 72, badge, name, flip, cursor, className, style }: Props) {
  return (
    <span className={`ghost ${className ?? ''}`} data-flip={flip ? '' : undefined} style={{ '--g': `${size}px`, ...style } as CSSProperties}>
      <span className="ghost__body">
        <img src={`/ghosts/${look}.png`} alt="" width={256} height={256} draggable={false} />
        {badge && <img className="ghost__badge" src={`/icons/${badge}.png`} alt={BADGE_TEXT[badge]} width={64} height={64} />}
      </span>
      {name && (
        <span className="ghost__tag">
          {cursor && <CursorIcon />}
          {name}
        </span>
      )}
    </span>
  )
}

export function CursorIcon({ className }: { className?: string }) {
  return (
    <svg className={className ?? 'cursor-icon'} viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path d="M3 1.5v11.2l3.1-2.9 2.1 4.7 2-.9-2.1-4.6h4.3z" fill="currentColor" stroke="var(--ink-0)" strokeWidth="1.1" strokeLinejoin="round" />
    </svg>
  )
}
