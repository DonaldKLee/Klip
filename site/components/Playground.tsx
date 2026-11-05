'use client'

/**
 * The page's own crew, like collaborators in a shared design file:
 * - Klips' eyes follow the visitor's pointer.
 * - Two helpers wander the page, hover over things and comment on them.
 * - Proactive nudges, with the app's rules: something specific you just did, at most
 *   three per visit, gone after 20 seconds, and two "Not now"s stop them.
 * - The toolbar's Summon tool drops a new Klip wherever you click (up to five).
 */

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'

import { Klip } from './Klip'
import { Cursor, Nametag, NudgeCard } from './Ui'
import { AGENTS, DOWNLOAD_URL, ISSUES_URL, LOOK_IDS, SUMMON_NAMES, type AgentId, type CostumeId, type LookId } from '@/lib/site'

const NUDGE_MS = 20000
const MAX_NUDGES = 3
const MAX_SUMMONED = 5

type NudgeId = 'copy' | 'download' | 'faq' | 'idle'
interface Nudge {
  id: NudgeId
  text: string
  choices: string[]
  act?: () => void
}

interface Summoned {
  key: number
  name: string
  look: LookId
  agent: AgentId
  x: number
  y: number
  hello: boolean
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function Playground() {
  useGaze()
  return (
    <>
      <Roamers />
      <Nudges />
      <Summon />
    </>
  )
}

/** Moves each Klip's eyes toward the pointer. */
function useGaze() {
  useEffect(() => {
    if (reduced()) return
    let x = 0
    let y = 0
    let raf = 0
    const tick = () => {
      raf = 0
      for (const el of document.querySelectorAll<HTMLElement>('.klip[data-gaze]')) {
        const r = el.getBoundingClientRect()
        if (r.bottom < 0 || r.top > innerHeight) continue
        const dx = (x - (r.left + r.width / 2)) / Math.max(160, r.width * 2)
        const dy = (y - (r.top + r.height / 2)) / Math.max(200, r.height * 2)
        el.style.setProperty('--gx', Math.max(-1, Math.min(1, dx)).toFixed(2))
        el.style.setProperty('--gy', Math.max(-1, Math.min(1, dy)).toFixed(2))
      }
    }
    const move = (e: PointerEvent) => {
      x = e.clientX
      y = e.clientY
      if (!raf) raf = requestAnimationFrame(tick)
    }
    addEventListener('pointermove', move, { passive: true })
    return () => {
      removeEventListener('pointermove', move)
      cancelAnimationFrame(raf)
    }
  }, [])
}

// ---- Roamers --------------------------------------------------------------------

const ROAMERS: { name: string; look: LookId; agent: AgentId; costume: CostumeId }[] = [
  { name: 'Moth', look: 'mist', agent: 'codex', costume: 'shades' },
  { name: 'Bramble', look: 'moss', agent: 'kiro', costume: 'scarf' },
]

function Roamers() {
  const [on, setOn] = useState(false)
  const [spots, setSpots] = useState<{ x: number; y: number; say: string | null; flip: boolean }[]>(ROAMERS.map(() => ({ x: -200, y: -200, say: null, flip: false })))

  useEffect(() => {
    const ok = () => innerWidth >= 1000 && !reduced()
    setOn(ok())
    const resize = () => setOn(ok())
    addEventListener('resize', resize)
    return () => removeEventListener('resize', resize)
  }, [])

  useEffect(() => {
    if (!on) return
    const timers: ReturnType<typeof setTimeout>[] = []
    const last: (Element | null)[] = ROAMERS.map(() => null)
    const go = (i: number) => {
      const seen = [...document.querySelectorAll('[data-roam]')].filter((el) => {
        const r = el.getBoundingClientRect()
        return r.top > 80 && r.bottom < innerHeight - 60 && el !== last[i] && !last.includes(el)
      })
      if (seen.length) {
        const el = seen[Math.floor(Math.random() * seen.length)]
        last[i] = el
        const r = el.getBoundingClientRect()
        // Stand beside the element, never over its first words: go right when there's no room on the left.
        const right = r.left < 110 || Math.random() < 0.5
        const x = (right ? r.right - 10 : r.left - 70) + scrollX
        const y = r.top + scrollY - 40 + Math.random() * Math.min(60, r.height)
        const say = Math.random() < 0.6 ? (el.getAttribute('data-roam') || null) : null
        setSpots((v) => v.map((p, j) => (j === i ? { x: Math.max(8, Math.min(document.documentElement.scrollWidth - 120, x)), y, say: null, flip: !right } : p)))
        if (say) timers.push(setTimeout(() => setSpots((v) => v.map((p, j) => (j === i ? { ...p, say } : p))), 1700))
        timers.push(setTimeout(() => setSpots((v) => v.map((p, j) => (j === i ? { ...p, say: null } : p))), 6200))
      }
      timers.push(setTimeout(() => go(i), 7000 + Math.random() * 4000))
    }
    ROAMERS.forEach((_, i) => timers.push(setTimeout(() => go(i), 1500 + i * 3800)))
    return () => timers.forEach(clearTimeout)
  }, [on])

  if (!on) return null
  return (
    <div className="layer" aria-hidden="true">
      {ROAMERS.map((r, i) => (
        <div key={r.name} className="roamer" style={{ translate: `${spots[i].x}px ${spots[i].y}px` }}>
          <Cursor look={r.look} className="roamer__cursor" />
          <Nametag name={r.name} agent={r.agent} look={r.look} />
          <Klip look={r.look} size={60} costume={r.costume} flip={spots[i].flip} />
          {spots[i].say && <p className="say say--roam">{spots[i].say}</p>}
        </div>
      ))}
    </div>
  )
}

// ---- Proactive nudges -------------------------------------------------------------

function Nudges() {
  const [nudge, setNudge] = useState<Nudge | null>(null)
  const [count, setCount] = useState(0)
  const state = useRef({ shown: new Set<NudgeId>(), count: 0, noes: 0, active: false })
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const close = useCallback(() => {
    clearTimeout(hideTimer.current)
    state.current.active = false
    setNudge(null)
  }, [])

  const offer = useCallback((n: Nudge) => {
    const s = state.current
    if (s.active || s.shown.has(n.id) || s.count >= MAX_NUDGES || s.noes >= 2) return
    if (document.documentElement.dataset.tool === 'summon') return
    s.shown.add(n.id)
    s.count += 1
    s.active = true
    setCount(s.count)
    setNudge(n)
    clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(close, NUDGE_MS)
  }, [close])

  useEffect(() => {
    let sel: ReturnType<typeof setTimeout>
    const onSelect = () => {
      clearTimeout(sel)
      sel = setTimeout(() => {
        const text = String(getSelection() ?? '').trim()
        if (text.length < 12 || (document.activeElement as HTMLElement | null)?.closest('input, textarea')) return
        offer({
          id: 'copy',
          text: 'It looks like you’re copying text. In the app, I can paste it into another app and fill in the rest for you.',
          choices: ['Show me', 'Not now'],
          act: () => document.getElementById('demo')?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' }),
        })
      }, 900)
    }
    document.addEventListener('selectionchange', onSelect)

    let hover: ReturnType<typeof setTimeout>
    const over = (e: PointerEvent) => {
      const a = (e.target as Element | null)?.closest?.('.btn--download')
      clearTimeout(hover)
      if (a) {
        hover = setTimeout(
          () =>
            offer({
              id: 'download',
              text: 'Thinking about it? It needs a Mac with Apple silicon on macOS 14 or later. It’s 128 MB and free.',
              choices: ['Download', 'Not now'],
              act: () => (location.href = DOWNLOAD_URL),
            }),
          1600,
        )
      }
    }
    document.addEventListener('pointerover', over)

    const faq = document.getElementById('faq')
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting)
        offer({
          id: 'faq',
          text: 'Reading the questions? If yours isn’t here, ask it on GitHub and a person will answer.',
          choices: ['Ask a question', 'Not now'],
          act: () => window.open(ISSUES_URL, '_blank', 'noopener'),
        })
    }, { threshold: 0.4 })
    if (faq) io.observe(faq)

    let idle: ReturnType<typeof setTimeout>
    const poke = () => {
      clearTimeout(idle)
      idle = setTimeout(() => offer({ id: 'idle', text: 'Still reading? Take your time. I’ll nap until you need me.', choices: ['Thanks'] }), 45000)
    }
    poke()
    const events = ['pointermove', 'keydown', 'scroll'] as const
    events.forEach((ev) => addEventListener(ev, poke, { passive: true }))

    return () => {
      document.removeEventListener('selectionchange', onSelect)
      document.removeEventListener('pointerover', over)
      io.disconnect()
      events.forEach((ev) => removeEventListener(ev, poke))
      clearTimeout(sel)
      clearTimeout(hover)
      clearTimeout(idle)
      clearTimeout(hideTimer.current)
    }
  }, [offer])

  const choose = (i: number) => {
    const n = nudge
    close()
    if (!n) return
    if (n.choices[i] === 'Not now') state.current.noes += 1
    else n.act?.()
  }

  return (
    <div className="dock" data-open={nudge ? '' : undefined}>
      {nudge && (
        <>
          <NudgeCard key={nudge.id} className="dock__nudge" choices={nudge.choices} onChoose={choose} onDismiss={() => ((state.current.noes += 1), close())} timer={NUDGE_MS}>
            {nudge.text}
          </NudgeCard>
          <p className="dock__rule">
            Tip {count} of {MAX_NUDGES} this visit{state.current.noes === 1 ? ' · say Not now once more and I’ll stop' : ''}
          </p>
        </>
      )}
      <span className="dock__klip" aria-hidden="true">
        <Klip look="dusk" size={84} eyes={nudge?.id === 'idle' ? 'asleep' : 'open'} mark={nudge?.id === 'idle' ? 'sleep' : null} costume="bow-tie" wave={!!nudge && nudge.id !== 'idle'} />
      </span>
      <p className="sr-only" role="status" aria-live="polite">
        {nudge ? `Tip from Hex: ${nudge.text}` : ''}
      </p>
    </div>
  )
}

// ---- Summon tool ------------------------------------------------------------------

function Summon() {
  const [tool, setTool] = useState<'move' | 'summon'>('move')
  const [crew, setCrew] = useState<Summoned[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const n = useRef(0)

  useEffect(() => {
    document.documentElement.dataset.tool = tool
  }, [tool])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4200)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'k' || e.key === 'K') setTool((t) => (t === 'summon' ? 'move' : 'summon'))
      if (e.key === 'v' || e.key === 'V' || e.key === 'Escape') setTool('move')
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  useEffect(() => {
    if (tool !== 'summon') return
    const click = (e: MouseEvent) => {
      const t = e.target as Element
      if (t.closest('a, button, input, label, summary, .toolbar, .summoned')) return
      e.preventDefault()
      setTool('move')
      setCrew((c) => {
        if (c.length >= MAX_SUMMONED) {
          setToast('That’s five. The app runs up to five helpers at once, too.')
          return c
        }
        const i = n.current++
        const look = LOOK_IDS.filter((l) => !c.some((s) => s.look === l))[0] ?? LOOK_IDS[i % 6]
        const agent = (Object.keys(AGENTS) as AgentId[])[i % 3]
        return [...c, { key: i, name: SUMMON_NAMES[i % SUMMON_NAMES.length], look, agent, x: e.pageX - 36, y: e.pageY - 52, hello: true }]
      })
    }
    addEventListener('click', click, true)
    return () => removeEventListener('click', click, true)
  }, [tool])

  useEffect(() => {
    const fresh = crew.filter((c) => c.hello)
    if (!fresh.length) return
    const t = setTimeout(() => setCrew((c) => c.map((s) => ({ ...s, hello: false }))), 3200)
    return () => clearTimeout(t)
  }, [crew])

  return (
    <>
      <div className="layer">
        {crew.map((s) => (
          <button
            key={s.key}
            type="button"
            className="summoned"
            style={{ left: s.x, top: s.y } as CSSProperties}
            onClick={() => setCrew((c) => c.filter((x) => x.key !== s.key))}
            aria-label={`${s.name}. Click to send it away.`}
          >
            <Nametag name={s.name} agent={s.agent} status="ready" look={s.look} />
            <Klip look={s.look} size={72} eyes={s.hello ? 'happy' : 'open'} wave={s.hello} float={!s.hello} />
            {s.hello && <span className="say">Hi, I’m {s.name}. What should we do?</span>}
          </button>
        ))}
      </div>
      <div className="toolbar" role="toolbar" aria-label="Canvas tools">
        <button type="button" className="toolbar__btn" aria-pressed={tool === 'move'} onClick={() => setTool('move')} title="Move (V)">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M5 3v16l4.5-4.2 3 6.8 2.8-1.3-3-6.6H19z" fill="currentColor" />
          </svg>
          <span className="sr-only">Move</span>
        </button>
        <button type="button" className="toolbar__btn toolbar__btn--summon" aria-pressed={tool === 'summon'} onClick={() => setTool((t) => (t === 'summon' ? 'move' : 'summon'))} title="Summon a Klip (K)">
          <Klip look="frost" size={26} gaze={false} />
          <span>{tool === 'summon' ? 'Click anywhere' : 'Summon a Klip'}</span>
          <kbd>K</kbd>
        </button>
        {crew.length > 0 && (
          <button type="button" className="toolbar__btn toolbar__text" onClick={() => setCrew([])}>
            Send {crew.length === 1 ? 'it' : `all ${crew.length}`} away
          </button>
        )}
        {toast && (
          <p className="toolbar__toast" role="status">
            {toast}
          </p>
        )}
      </div>
    </>
  )
}
