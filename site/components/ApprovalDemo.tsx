'use client'

import { useEffect, useRef, useState } from 'react'

import { Ghost } from './Ghost'

const SECONDS = 60
type Outcome = 'waiting' | 'sent' | 'kept' | 'timeout'

/**
 * The approval card from the app, working. It waits 60 seconds, then counts as no,
 * which is what happens when nobody's at the Mac.
 */
export function ApprovalDemo() {
  const [left, setLeft] = useState(SECONDS)
  const [outcome, setOutcome] = useState<Outcome>('waiting')
  const [started, setStarted] = useState(false)
  const card = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = card.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setStarted(true), { threshold: 0.5 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!started || outcome !== 'waiting') return
    const id = setInterval(() => {
      setLeft((s) => {
        if (s <= 1) {
          setOutcome('timeout')
          return 0
        }
        return s - 1
      })
    }, 1000)
    return () => clearInterval(id)
  }, [started, outcome])

  const reset = () => {
    setLeft(SECONDS)
    setOutcome('waiting')
  }

  const ring = 2 * Math.PI * 15

  return (
    <div className="approval approval--big" ref={card} role="group" aria-labelledby="approval-title">
      <div className="approval__head">
        <Ghost look="ember" size={44} badge={outcome === 'waiting' ? 'dot-violet' : outcome === 'sent' ? 'check' : 'pause'} />
        <p id="approval-title">
          <strong>Cinder</strong> wants to press <strong>Send</strong>
          <span>Mail · always asks first</span>
        </p>
        {outcome === 'waiting' && (
          <span className="approval__timer" aria-label={`${left} seconds left`}>
            <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
              <circle cx="18" cy="18" r="15" fill="none" stroke="var(--line-strong)" strokeWidth="3" />
              <circle cx="18" cy="18" r="15" fill="none" stroke="var(--hue-ask)" strokeWidth="3" strokeLinecap="round" strokeDasharray={ring} strokeDashoffset={ring * (1 - left / SECONDS)} transform="rotate(-90 18 18)" />
            </svg>
            <span>{left}</span>
          </span>
        )}
      </div>
      <dl className="approval__detail">
        <div>
          <dt>To</dt>
          <dd>David Park</dd>
        </div>
        <div>
          <dt>Subject</dt>
          <dd>Cabin weekend</dd>
        </div>
        <div>
          <dt>Says</dt>
          <dd>“Lanterns and rope are packed. We leave Friday at 4.”</dd>
        </div>
      </dl>
      <div className="approval__foot" aria-live="polite">
        {outcome === 'waiting' ? (
          <div className="approval__actions">
            <button type="button" className="btn btn--quiet" onClick={() => setOutcome('kept')}>
              Don’t send
            </button>
            <button type="button" className="btn btn--allow" onClick={() => setOutcome('sent')}>
              Send
            </button>
          </div>
        ) : (
          <div className="approval__done">
            <p>
              {outcome === 'sent' && 'Sent. Cinder pressed Send, and the step is in the activity log.'}
              {outcome === 'kept' && 'Not sent. Cinder left the draft open for you.'}
              {outcome === 'timeout' && 'No answer in 60 seconds, so it counted as no. Nothing was sent.'}
            </p>
            <button type="button" className="btn btn--ghost btn--s" onClick={reset}>
              Ask again
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
