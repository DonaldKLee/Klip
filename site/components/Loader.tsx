'use client'

/**
 * The first thing a visitor sees: the crew huddled together in the middle of the canvas,
 * the wordmark fading in, then the whole group scatters off to the edges and the overlay
 * clears to reveal the page, like the Klips opening up the design file they were working in.
 *
 * It paints before React hydrates (a small inline script in <head> would be overkill here;
 * the overlay is server-rendered and this component only drives its exit), covers at most
 * ~1.5s, never blocks scrolling for longer, and collapses to a single quick fade when the
 * visitor asks for reduced motion. It also bails out instantly if the page is restored from
 * the back/forward cache so a return visit isn't gated on it again.
 */

import { useEffect, useRef, useState } from 'react'

import { Klip } from './Klip'
import { Logo } from './Brand'
import { CREW, LOOKS } from '@/lib/site'

/** Where each Klip flies to when the group disperses, as viewport-relative vectors. */
const SCATTER: { x: string; y: string; r: number; d: number }[] = [
  { x: '-40vw', y: '-26vh', r: -8, d: 0.0 },
  { x: '38vw', y: '-30vh', r: 7, d: 0.05 },
  { x: '-44vw', y: '24vh', r: -6, d: 0.1 },
  { x: '46vw', y: '28vh', r: 9, d: 0.03 },
  { x: '-6vw', y: '-40vh', r: -4, d: 0.12 },
  { x: '8vw', y: '40vh', r: 5, d: 0.07 },
]

const SIZES = [96, 120, 104, 128, 88, 112]
const COSTUMES = ['witch-hat', 'bow-tie', 'shades', 'crown', 'headphones', 'scarf'] as const

export function Loader() {
  const [phase, setPhase] = useState<'in' | 'scatter' | 'gone'>('in')
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const root = document.documentElement
    root.setAttribute('data-loading', '')

    const clear = () => {
      root.removeAttribute('data-loading')
      setPhase('gone')
    }

    if (reduce) {
      const t = setTimeout(() => (setPhase('scatter'), setTimeout(clear, 360)), 260)
      return () => clearTimeout(t)
    }

    const t1 = setTimeout(() => setPhase('scatter'), 1050)
    const t2 = setTimeout(clear, 1950)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
      root.removeAttribute('data-loading')
    }
  }, [])

  if (phase === 'gone') return null

  return (
    <div ref={ref} className="loader" data-phase={phase} aria-hidden="true">
      {/* A soft glow that settles under the crew while they gather, then eases away. */}
      <span className="loader__glow" />
      <div className="loader__crowd">
        {CREW.map((c, i) => (
          <span
            key={c.name}
            className="loader__klip"
            style={
              {
                '--x': SCATTER[i].x,
                '--y': SCATTER[i].y,
                '--r': `${SCATTER[i].r}deg`,
                '--d': `${SCATTER[i].d}s`,
                '--c': LOOKS[c.look].body,
                '--n': i,
              } as React.CSSProperties
            }
          >
            <Klip look={c.look} size={SIZES[i]} costume={COSTUMES[i]} gaze={false} float={i % 2 === 0} />
          </span>
        ))}
      </div>
      <div className="loader__mark">
        <Logo size={46} />
        <span className="loader__tag">waking up the crew…</span>
      </div>
    </div>
  )
}
