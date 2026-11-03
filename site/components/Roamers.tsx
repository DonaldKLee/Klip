'use client'

import { useEffect, useRef, useState } from 'react'

import { useNight } from '@/lib/night'
import type { LookId } from '@/lib/site'
import { Ghost } from './Ghost'

type Roamer = { look: LookId; x: number; y: number; flip: boolean; say: string | null; below?: boolean }

const START: Roamer[] = [
  { look: 'mist', x: 40, y: 220, flip: false, say: null },
  { look: 'ember', x: -120, y: 520, flip: true, say: null },
  { look: 'rose', x: 60, y: 640, flip: false, say: null },
]

/** What two ghosts say when one floats over to the other. Idle ghosts in the app visit each other too. */
const VISITS: [string, string][] = [
  ['Got the receipt?', 'Filing it now.'],
  ['Need the mouse?', 'In a sec. Almost done.'],
  ['Can you check my form?', 'Looks right to me.'],
  ['Who has Mail?', 'Cinder. Waiting on an OK.'],
  ['Want to split the list?', 'I’ll take the PDFs.'],
  ['Boo.', 'Very funny.'],
]

const CONTENT_WIDTH = 1120
const SIZE = 56
const MIN_GUTTER = SIZE + 40
/** Speech bubbles need wider margins than the ghosts, or they'd cover the page text. */
const CHAT_GUTTER = 220

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * A few ghosts that drift in the page margins and visit each other, the way idle
 * ghosts wander in the app. Decorative only: hidden from assistive tech, and still
 * when the visitor prefers reduced motion or the margins are too narrow.
 */
export function Roamers() {
  const [ghosts, setGhosts] = useState<Roamer[]>(START)
  const [room, setRoom] = useState(false)
  const [heroInView, setHeroInView] = useState(true)
  const t = useNight()
  const alive = useRef(true)
  const live = useRef(ghosts)
  live.current = ghosts
  const nightRef = useRef(0)
  nightRef.current = t

  useEffect(() => {
    alive.current = true
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const vw = () => document.documentElement.clientWidth
    const gutter = () => (vw() - CONTENT_WIDTH) / 2
    const spot = (side: 'left' | 'right') => {
      const g = gutter()
      const x = side === 'left' ? 16 + Math.random() * Math.max(0, g - SIZE - 40) : vw() - g + 24 + Math.random() * Math.max(0, g - SIZE - 40)
      return { x, y: 96 + Math.random() * (window.innerHeight - 260) }
    }

    const place = () => {
      const fits = gutter() >= MIN_GUTTER
      setRoom(fits)
      if (!fits) return
      setGhosts((gs) => gs.map((g, i) => ({ ...g, ...spot(i === 1 ? 'right' : 'left'), say: null })))
    }
    place()
    window.addEventListener('resize', place)

    // The hero has its own ghosts at work; the roamers join once it scrolls away.
    const hero = document.querySelector('.hero')
    const io = hero ? new IntersectionObserver(([e]) => setHeroInView(!!e && e.intersectionRatio > 0.35), { threshold: [0, 0.35, 0.7] }) : null
    if (hero && io) io.observe(hero)

    const move = (i: number, x: number, y: number) =>
      setGhosts((gs) => gs.map((g, j) => (j === i ? { ...g, flip: x < g.x, x, y } : g)))
    const say = (i: number, text: string | null, below = false) => setGhosts((gs) => gs.map((g, j) => (j === i ? { ...g, say: text, below } : g)))

    async function loop() {
      await sleep(1800)
      while (alive.current) {
        if (reduce.matches || gutter() < MIN_GUTTER || document.hidden || nightRef.current > 0.94) {
          await sleep(2000)
          continue
        }
        if (Math.random() < 0.4) {
          // A visit: one ghost floats up or down to another in the same margin, they trade
          // a line, then part. The upper one talks above itself, the lower one below.
          const a = Math.floor(Math.random() * 3)
          const b = (a + 1 + Math.floor(Math.random() * 2)) % 3
          const target = live.current[b]
          if (!target) continue
          const above = target.y > window.innerHeight / 2
          move(a, target.x + 6, target.y + (above ? -112 : 112))
          await sleep(3200)
          if (gutter() >= CHAT_GUTTER) {
            const [line1, line2] = VISITS[Math.floor(Math.random() * VISITS.length)]!
            say(a, line1, !above)
            await sleep(1700)
            say(b, line2, above)
          }
          await sleep(2600)
          say(a, null)
          say(b, null)
          await sleep(600)
          const back = spot(Math.random() < 0.5 ? 'left' : 'right')
          move(a, back.x, back.y)
          await sleep(3400)
        } else {
          const i = Math.floor(Math.random() * 3)
          const to = spot(Math.random() < 0.5 ? 'left' : 'right')
          move(i, to.x, to.y)
          await sleep(3600 + Math.random() * 2400)
        }
      }
    }
    void loop()

    return () => {
      alive.current = false
      window.removeEventListener('resize', place)
      io?.disconnect()
    }
  }, [])

  if (!room) return null
  // Ghosts nap at dawn, when there's nothing left to do.
  const napping = t > 0.94

  return (
    <div className="roamers" data-away={heroInView ? '' : undefined} aria-hidden="true">
      {ghosts.map((g) => (
        <div key={g.look} className="roamer" style={{ transform: `translate3d(${g.x}px, ${g.y}px, 0)` }}>
          {(g.say || napping) && <p className={napping ? 'roamer__say roamer__say--nap' : g.below ? 'roamer__say roamer__say--below' : 'roamer__say'}>{napping ? 'z z z' : g.say}</p>}
          <Ghost look={g.look} size={SIZE} flip={g.flip} />
        </div>
      ))}
    </div>
  )
}
