'use client'

/**
 * "Move your mouse. It lets go." A helper drags receipts into a folder; the moment the
 * visitor's pointer moves over it (or they press Esc), it lets go and says so, the way the
 * app gives the mouse back within a second.
 */

import { useEffect, useRef, useState } from 'react'

import { Klip } from './Klip'
import { Nametag, StatusBadge } from './Ui'

const RESUME_MS = 2600

export function TakeOver() {
  const [stopped, setStopped] = useState(false)
  const [times, setTimes] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const stop = () => {
    setStopped((was) => {
      if (!was) setTimes((t) => t + 1)
      return true
    })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setStopped(false), RESUME_MS)
  }

  useEffect(() => () => clearTimeout(timer.current), [])

  return (
    <div
      className="takeover"
      data-stopped={stopped || undefined}
      onPointerMove={stop}
      onKeyDown={(e) => e.key === 'Escape' && stop()}
      tabIndex={0}
      role="group"
      aria-label="Demo: Cinder is dragging receipts into a folder. Move your pointer over it or press Escape to take over."
    >
      <span className="takeover__hint" aria-hidden="true">
        {stopped ? 'You have the mouse' : 'Move your pointer here'}
      </span>
      <div className="takeover__folder" aria-hidden="true">
        <svg viewBox="0 0 80 64" width="96" height="77">
          <path d="M4 12a6 6 0 0 1 6-6h18l7 8h35a6 6 0 0 1 6 6v34a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#5db8f0" />
          <path d="M4 22h72v32a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#7fcaf6" />
        </svg>
        <span>Receipts</span>
      </div>
      <div className="takeover__drag" aria-hidden="true">
        <span className="takeover__file">
          <span>PDF</span>
          taxi-1103.pdf
        </span>
        <span className="takeover__klip">
          <Nametag name="Cinder" agent="codex" status={stopped ? 'stopped' : 'acting'} look="ember" />
          <span className="actor__klip">
            <Klip look="ember" size={70} eyes={stopped ? 'wide' : 'open'} mark={stopped ? 'alert' : null} costume="cape" gaze={false} />
            <StatusBadge kind={stopped ? 'stop' : 'live'} />
          </span>
        </span>
      </div>
      <p className="takeover__say" aria-live="polite">
        {stopped ? (times > 2 ? 'Still yours. I’ll wait until you’re done.' : 'You moved the mouse, so I let go.') : ''}
      </p>
    </div>
  )
}
