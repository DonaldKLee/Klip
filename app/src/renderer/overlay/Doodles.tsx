/**
 * Doodle mode: what Klip draws on the screen to show you something (.kiro/specs/doodle-mode).
 * Display only. Everything here is click-through except the small controls and notes (data-hit),
 * and nothing here ever sends input to another app. Text is plain text, never HTML.
 */

import { useEffect, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import type { DoodleMessage, Mark } from '@shared/doodle'
import { Markdown } from '../panel/Markdown'

const PAD = 6

export function DoodleBar({ doodle, hidden, onToggle }: { doodle: DoodleMessage; hidden: boolean; onToggle: () => void }) {
  const fading = doodle.marks.some((m) => m.kind !== 'note')
  return (
    <div className="doodle__bar" data-hit role="status">
      <span className="doodle__dot" aria-hidden="true" />
      <span>Klip marked {doodle.marks.length === 1 ? '1 thing' : `${doodle.marks.length} things`}</span>
      <button type="button" className="doodle__btn" onClick={onToggle}>
        {hidden ? 'Show' : 'Hide'}
      </button>
      {doodle.marks.some((m) => m.kind === 'badge') && (
        <button type="button" className="doodle__btn" onClick={() => void window.kirogo.markNext()}>
          Next
        </button>
      )}
      <button type="button" className="doodle__btn" onClick={() => void window.kirogo.clearDoodles()}>
        Clear
      </button>
      {fading && <kbd className="doodle__esc">esc</kbd>}
    </div>
  )
}

/** Hide lasts until the next set of marks. */
export function useDoodleHidden(doodle: DoodleMessage | null): [boolean, () => void] {
  const [hidden, setHidden] = useState(false)
  const id = doodle?.windowId ?? null
  useEffect(() => setHidden(false), [id])
  return [hidden && doodle !== null, () => setHidden((h) => !h)]
}

export function Doodles({ doodle }: { doodle: DoodleMessage }) {
  const key = doodle.windowId + ':' + doodle.marks.map((m) => m.id).join(',')
  const w = doodle.window
  const notes = doodle.marks.filter((m) => m.kind === 'note')
  const shapes = doodle.marks.filter((m) => m.kind !== 'note')
  return (
    <>
      {(
        <div className="doodle" style={{ left: w.x, top: w.y, width: w.width, height: w.height }} key={key}>
          <svg className="doodle__svg" width={w.width} height={w.height} viewBox={`0 0 ${w.width} ${w.height}`} aria-hidden="true">
            {shapes.map((m, i) => (
              // Several marks draw one after another, like a hand moving between them.
              <g key={m.id} style={{ '--doodle-delay': `${Math.min(i, 6) * 140}ms` } as CSSProperties}>
                <Shape mark={m} />
              </g>
            ))}
          </svg>
          {shapes.map((m) => (
            <button
              key={m.id}
              type="button"
              className="doodle__x"
              data-hit
              style={{ left: m.rect.x + m.rect.width + PAD, top: m.rect.y - PAD - 8 }}
              onClick={() => void window.kirogo.removeMark(m.id)}
              aria-label={`Remove this ${m.kind}`}
            >
              ×
            </button>
          ))}
          {notes.map((m) => (
            <Note key={m.id} mark={m} bounds={w} />
          ))}
        </div>
      )}
    </>
  )
}

/**
 * A felt-tip marker: a wide, soft, see-through band under a firmer stroke of the same ink, both with
 * round ends, so a mark reads on light and dark pages without a hard outline.
 */
function Stroke({ children }: { children: (props: { stroke: string; width: number; className: string }) => React.ReactNode }) {
  return (
    <>
      {children({ stroke: 'var(--doodle-glow)', width: 12, className: 'doodle__ink doodle__ink--under' })}
      {children({ stroke: 'var(--doodle-ink)', width: 4.5, className: 'doodle__ink' })}
    </>
  )
}

function Shape({ mark: m }: { mark: Mark }) {
  const { x, y, width, height } = m.rect
  const cx = x + width / 2
  const cy = y + height / 2
  switch (m.kind) {
    case 'circle':
      return <Stroke>{(p) => <ellipse cx={cx} cy={cy} rx={width / 2 + PAD * 1.6} ry={height / 2 + PAD} fill="none" strokeLinecap="round" transform={`rotate(-2 ${cx} ${cy})`} stroke={p.stroke} strokeWidth={p.width} className={p.className} pathLength={1} />}</Stroke>
    case 'box':
      return <Stroke>{(p) => <rect x={x - PAD / 2} y={y - PAD / 2} width={width + PAD} height={height + PAD} rx={5} fill="none" stroke={p.stroke} strokeWidth={p.width} className={p.className} pathLength={1} />}</Stroke>
    case 'highlight': {
      // A highlighter swipe: one thick stroke across the text, its ends a little past it, drawn left to right.
      const thick = Math.max(10, height * 0.92)
      const tilt = Math.min(2, height / 10)
      return <path d={`M ${x - 3} ${cy + tilt} L ${x + width + 3} ${cy - tilt}`} className="doodle__marker" strokeWidth={thick} strokeLinecap="round" fill="none" pathLength={1} />
    }
    case 'underline':
      return <Stroke>{(p) => <path d={`M ${x - 2} ${y + height + 3} q ${width / 2} 3 ${width + 4} -1`} fill="none" strokeLinecap="round" stroke={p.stroke} strokeWidth={p.width} className={p.className} pathLength={1} />}</Stroke>
    case 'cross':
      return <Stroke>{(p) => <path d={`M ${x} ${y} L ${x + width} ${y + height} M ${x + width} ${y} L ${x} ${y + height}`} fill="none" strokeLinecap="round" stroke={p.stroke} strokeWidth={p.width} className={p.className} pathLength={1} />}</Stroke>
    case 'badge': {
      const bx = x - 4
      const by = y - 4
      return (
        <g>
          <circle cx={bx} cy={by} r={13} fill="#ffffff" />
          <circle cx={bx} cy={by} r={11} className="doodle__badge" />
          <text x={bx} y={by + 4.5} textAnchor="middle" className="doodle__num">
            {m.n}
          </text>
        </g>
      )
    }
    case 'arrow': {
      const to = m.to ?? { x: cx, y: cy }
      const dx = to.x - cx
      const dy = to.y - cy
      const len = Math.hypot(dx, dy) || 1
      const ux = dx / len
      const uy = dy / len
      // Start at the edge of the source element and stop just short of the target.
      const sx = cx + ux * Math.min(width / 2 + PAD, len / 3)
      const sy = cy + uy * Math.min(height / 2 + PAD, len / 3)
      const ex = to.x - ux * 8
      const ey = to.y - uy * 8
      const bend = Math.min(30, len / 6)
      const qx = (sx + ex) / 2 - uy * bend
      const qy = (sy + ey) / 2 + ux * bend
      const ang = Math.atan2(ey - qy, ex - qx)
      const head = (a: number) => `${ex - Math.cos(ang + a) * 12} ${ey - Math.sin(ang + a) * 12}`
      return <Stroke>{(p) => <path d={`M ${sx} ${sy} Q ${qx} ${qy} ${ex} ${ey} M ${head(0.45)} L ${ex} ${ey} L ${head(-0.45)}`} fill="none" strokeLinecap="round" strokeLinejoin="round" stroke={p.stroke} strokeWidth={p.width} className={p.className} pathLength={1} />}</Stroke>
    }
    default:
      return null
  }
}

/** A sticky note you can drag, pin by leaving it, and close. Plain text only. */
function Note({ mark: m, bounds }: { mark: Mark; bounds: { width: number; height: number } }) {
  const [at, setAt] = useState({ x: Math.min(m.rect.x + m.rect.width + 12, Math.max(0, bounds.width - 240)), y: m.rect.y })
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    const start = { px: e.clientX, py: e.clientY, x: at.x, y: at.y }
    const move = (ev: PointerEvent) => setAt({ x: Math.max(0, Math.min(bounds.width - 60, start.x + ev.clientX - start.px)), y: Math.max(0, Math.min(bounds.height - 40, start.y + ev.clientY - start.py)) })
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  return (
    <div className="doodle__note" data-hit style={{ left: at.x, top: at.y } as CSSProperties}>
      <div className="doodle__grip" onPointerDown={down} aria-label="Drag this note">
        <span>Note from Klip</span>
        <button type="button" className="doodle__noteclose" onClick={() => void window.kirogo.removeMark(m.id)} onPointerDown={(e) => e.stopPropagation()} aria-label="Close this note">
          ×
        </button>
      </div>
      <div className="doodle__text">
        <Markdown text={m.text ?? ''} />
      </div>
    </div>
  )
}
