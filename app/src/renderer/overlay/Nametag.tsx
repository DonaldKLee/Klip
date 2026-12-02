import type { CSSProperties } from 'react'
import { TAG_WORDS, type TagBadge, type TagStatus } from '@shared/status-tag'

/**
 * The name tag above a Klip: its name and status word. No agent — the tag never announces which
 * AI a Klip runs on. Decorative (aria-hidden) and click-through (pointer-events: none, no data-hit).
 */
export function Nametag({ name, status, look }: { name: string; status: TagStatus; look: string }) {
  const possessing = status === 'acting' || status === 'typing'
  return (
    <span className="nametag" data-status={status} style={{ '--ring': `var(--look-${look})` } as CSSProperties} aria-hidden="true">
      {possessing && (
        <svg className="nametag__desk" viewBox="0 0 16 16" width="12" height="12">
          <path d="M3 1.5v11.2l3.1-2.9 2.1 4.7 2-.9-2.1-4.6h4.3z" fill="currentColor" />
        </svg>
      )}
      <span className="nametag__name">{name}</span>
      <span className="nametag__state">{TAG_WORDS[status]}</span>
    </span>
  )
}

/** The corner badge on a working Klip: live, ask, look, done or stop. */
export function StatusBadge({ kind }: { kind: Exclude<TagBadge, null> }) {
  return (
    <span className={`badge badge--${kind}`} aria-hidden="true">
      {kind === 'done' && (
        <svg viewBox="0 0 16 16">
          <path d="M4 8.4l2.6 2.6L12 5.4" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      {kind === 'stop' && (
        <svg viewBox="0 0 16 16">
          <path d="M6 5v6M10 5v6" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      )}
    </span>
  )
}
