'use client'

import { useSyncExternalStore } from 'react'

/**
 * The page is one night on a Mac: scrolling moves the clock from 6 PM on Halloween to
 * 8 AM the next morning. Progress is 0 at the top of the page and 1 at the bottom.
 */

const START_MIN = 18 * 60
const SPAN_MIN = 14 * 60

let progress = 0
const listeners = new Set<() => void>()
let frame = 0

function read() {
  frame = 0
  const max = document.documentElement.scrollHeight - window.innerHeight
  const next = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0
  const rounded = Math.round(next * 1000) / 1000
  if (rounded === progress) return
  progress = rounded
  for (const l of listeners) l()
}

function schedule() {
  if (!frame) frame = requestAnimationFrame(read)
}

function subscribe(l: () => void) {
  if (listeners.size === 0) {
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    read()
  }
  listeners.add(l)
  return () => {
    listeners.delete(l)
    if (listeners.size === 0) {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }
}

export function useNight(): number {
  return useSyncExternalStore(subscribe, () => progress, () => 0)
}

/** "Sat Oct 31", "6:05 PM": the menu bar clock for a point in the night, in 5-minute steps. */
export function clockFor(t: number): { day: string; time: string; iso: string } {
  const total = START_MIN + Math.round((t * SPAN_MIN) / 5) * 5
  const nextDay = total >= 24 * 60
  const mins = total % (24 * 60)
  const h24 = Math.floor(mins / 60)
  const m = mins % 60
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  const pad = String(m).padStart(2, '0')
  return {
    day: nextDay ? 'Sun Nov 1' : 'Sat Oct 31',
    time: `${h12}:${pad} ${h24 < 12 ? 'AM' : 'PM'}`,
    iso: `2026-${nextDay ? '11-01' : '10-31'}T${String(h24).padStart(2, '0')}:${pad}`,
  }
}

type Stop = { at: number; top: string; bottom: string; glow: string; glowA: number; stars: number }

/** Sky colors through the night: dusk glow, deep night with stars, then dawn. */
const STOPS: Stop[] = [
  { at: 0, top: '#1b1630', bottom: '#3a2546', glow: '#fd925f', glowA: 0.34, stars: 0.15 },
  { at: 0.28, top: '#13101f', bottom: '#1d1730', glow: '#a670fa', glowA: 0.1, stars: 0.9 },
  { at: 0.7, top: '#0f0d18', bottom: '#171326', glow: '#66d5fc', glowA: 0.06, stars: 1 },
  { at: 1, top: '#1e1a35', bottom: '#4a2f45', glow: '#fdb27f', glowA: 0.4, stars: 0.1 },
]

function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function mix(a: string, b: string, k: number): string {
  const [ar, ag, ab] = hex(a)
  const [br, bg, bb] = hex(b)
  const c = (x: number, y: number) => Math.round(x + (y - x) * k)
  return `rgb(${c(ar, br)} ${c(ag, bg)} ${c(ab, bb)})`
}

export function skyFor(t: number) {
  let i = 0
  while (i < STOPS.length - 2 && t > STOPS[i + 1]!.at) i++
  const a = STOPS[i]!
  const b = STOPS[i + 1]!
  const k = Math.min(1, Math.max(0, (t - a.at) / (b.at - a.at)))
  return {
    top: mix(a.top, b.top, k),
    bottom: mix(a.bottom, b.bottom, k),
    glow: mix(a.glow, b.glow, k),
    glowA: a.glowA + (b.glowA - a.glowA) * k,
    stars: a.stars + (b.stars - a.stars) * k,
  }
}
