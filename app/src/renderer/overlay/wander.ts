/**
 * An idle ghost's occasional stroll (shared/ambient.ts has the rules). Main says whether it
 * may; this only picks when and where, and the moment it may not, the stroll is dropped and
 * the ghost heads back to its spot. Cosmetic: a stroll is never a sign of work.
 */
import { useEffect, useRef, useState } from 'react'
import { nextStrollDelayMs, pickStroll, strollMs } from '@shared/ambient'
import type { Wander } from '@shared/nudge'
import type { Area } from './area'
import type { Pos } from './motion'

export interface Leg {
  to: Pos
  /** How long this leg takes: a calm pace, not the quick glide used for work. */
  ms: number
}

/** The ghost stays a few seconds where it got to before it heads back. */
const PAUSE_MIN_MS = 2_500
const PAUSE_SPAN_MS = 2_500

export function useStroll(on: boolean, level: Wander, home: Pos, size: number, areaOf: (p: Pos) => Area, where: () => Pos | null): Leg | null {
  const [leg, setLeg] = useState<Leg | null>(null)
  // The latest, read when a timer fires rather than captured when it was set.
  const live = useRef({ areaOf, where })
  live.current = { areaOf, where }

  useEffect(() => {
    if (!on || level === 'off') {
      setLeg(null)
      return
    }
    const timers: ReturnType<typeof setTimeout>[] = []
    const later = (fn: () => void, ms: number) => void timers.push(setTimeout(fn, ms))

    const schedule = () => {
      later(() => {
        const from = live.current.where() ?? home
        const to = pickStroll(home, live.current.areaOf(home), size, Math.random(), Math.random())
        const out = strollMs(from, to)
        setLeg({ to, ms: out })
        later(() => {
          const back = strollMs(to, home)
          setLeg({ to: home, ms: back })
          later(() => {
            setLeg(null)
            schedule()
          }, back)
        }, out + PAUSE_MIN_MS + Math.random() * PAUSE_SPAN_MS)
      }, nextStrollDelayMs(level, Math.random()))
    }
    schedule()
    return () => {
      timers.forEach(clearTimeout)
      // Whatever ended it, a stroll in progress is dropped at once.
      setLeg(null)
    }
    // A new spot (the dock moved) or a new level starts over.
  }, [on, level, home.x, home.y, size])

  return leg
}
