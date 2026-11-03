'use client'

import { useEffect, useRef } from 'react'

import { skyFor, useNight } from '@/lib/night'

/** Fixed stars, placed by a seeded generator so the server and the browser draw the same sky. */
const STARS = (() => {
  let seed = 31
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  return Array.from({ length: 90 }, (_, i) => ({
    x: rand() * 100,
    y: rand() * 72,
    r: rand() < 0.15 ? 2 : 1,
    twinkle: i % 7 === 0,
    delay: rand() * 6,
  }))
})()

/** The wallpaper behind every page: the sky over a Mac desktop, from dusk to dawn as you scroll. */
export function Sky() {
  const t = useNight()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const s = skyFor(t)
    const el = ref.current
    if (!el) return
    el.style.setProperty('--sky-top', s.top)
    el.style.setProperty('--sky-bottom', s.bottom)
    el.style.setProperty('--sky-glow', s.glow)
    el.style.setProperty('--sky-glow-a', String(s.glowA))
    el.style.setProperty('--sky-stars', String(s.stars))
    // The moon crosses from right to left over the night and sinks at dawn.
    el.style.setProperty('--moon-x', `${78 - t * 62}vw`)
    el.style.setProperty('--moon-y', `${14 + Math.pow(t - 0.45, 2) * 70}vh`)
  }, [t])

  return (
    <div className="sky" ref={ref} aria-hidden="true">
      <div className="sky__stars">
        {STARS.map((s, i) => (
          <span key={i} className={s.twinkle ? 'star star--twinkle' : 'star'} style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.r, height: s.r, animationDelay: `${s.delay}s` }} />
        ))}
      </div>
      <div className="sky__moon" />
      <div className="sky__glow" />
    </div>
  )
}
