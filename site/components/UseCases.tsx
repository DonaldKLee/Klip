'use client'

/**
 * Use cases from the trailer (docs/25-video-script.md): stuck on homework, a job
 * application, private work on a local model, and a crew. Each is a still of what the
 * app does, drawn with its own UI pieces. Names, fields and files are made up.
 *
 * Driven by scroll: the section is taller than the viewport and pins its panel while the
 * visitor scrolls through it, so each case slides in as they move down the page. When the
 * section isn't the one being scrolled (or the visitor prefers reduced motion, or the
 * viewport is short), it falls back to a gentle auto-advance and plain tabs.
 */

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { Klip } from './Klip'
import { ApprovalCard, Cursor, Nametag, NudgeCard } from './Ui'
import { LOOKS, type LookId } from '@/lib/site'

/** True when the OS asks for less motion; stage animations collapse to their end state. */
function useReduced() {
  const [reduced, set] = useState(false)
  useEffect(() => {
    const q = window.matchMedia('(prefers-reduced-motion: reduce)')
    set(q.matches)
    const on = () => set(q.matches)
    q.addEventListener('change', on)
    return () => q.removeEventListener('change', on)
  }, [])
  return reduced
}

type CaseId = 'homework' | 'apply' | 'private' | 'crew'

const CASES: { id: CaseId; look: LookId; tab: string; title: string; text: string }[] = [
  { id: 'homework', look: 'frost', tab: 'Stuck on homework', title: 'Shows you how. Never the answer.', text: 'It notices you stopped, offers once, then marks each step on your screen.' },
  { id: 'apply', look: 'moss', tab: 'Job applications', title: 'Fills the form. Asks before Submit.', text: 'It types what it knows about you and leaves the rest blank instead of guessing.' },
  { id: 'private', look: 'dusk', tab: 'Private work', title: 'Nothing leaves your Mac.', text: 'Run Klip on a free AI that lives on your own computer. No account, no paid plan.' },
  { id: 'crew', look: 'ember', tab: 'A busy day', title: 'A whole crew, at once.', text: 'One Klip leads and hands out the work. Only one uses the mouse at a time.' },
]

const AUTO_MS = 6500

function prefersReduced() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function UseCases() {
  const [i, setI] = useState(0)
  const [scrollMode, setScrollMode] = useState(false)
  const [auto, setAuto] = useState(true)
  const sceneRef = useRef<HTMLDivElement>(null)
  const pinRef = useRef<HTMLDivElement>(null)
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const c = CASES[i]

  // Decide whether this device scrolls tall enough to drive the panel by scroll.
  useEffect(() => {
    const decide = () => setScrollMode(window.innerHeight >= 620 && window.innerWidth >= 760 && !prefersReduced())
    decide()
    window.addEventListener('resize', decide)
    return () => window.removeEventListener('resize', decide)
  }, [])

  // Scroll-driven: map how far the tall section has scrolled past the top to a case index.
  useEffect(() => {
    if (!scrollMode) return
    const sec = sceneRef.current
    if (!sec) return
    let raf = 0
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        const r = sec.getBoundingClientRect()
        const vh = window.innerHeight
        // progress 0..1 across the scrollable travel of the tall section
        const travel = r.height - vh
        if (travel <= 0) return
        const p = Math.min(1, Math.max(0, -r.top / travel))
        const next = Math.min(CASES.length - 1, Math.floor(p * CASES.length))
        setI((prev) => (prev === next ? prev : next))
      })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(raf)
    }
  }, [scrollMode])

  // Fallback auto-advance when not scroll-driven.
  useEffect(() => {
    if (scrollMode || !auto || prefersReduced()) return
    const t = setTimeout(() => setI((v) => (v + 1) % CASES.length), AUTO_MS)
    return () => clearTimeout(t)
  }, [i, auto, scrollMode])

  const pick = (next: number) => {
    setAuto(false)
    setI(next)
    if (scrollMode && sceneRef.current) {
      // Jump the page so the chosen case is the one pinned.
      const sec = sceneRef.current
      const r = sec.getBoundingClientRect()
      const travel = sec.offsetHeight - window.innerHeight
      const target = window.scrollY + r.top + (travel * (next + 0.5)) / CASES.length
      window.scrollTo({ top: target, behavior: 'smooth' })
    }
  }

  const onKey = (e: React.KeyboardEvent) => {
    const n = e.key === 'ArrowRight' ? (i + 1) % CASES.length : e.key === 'ArrowLeft' ? (i + CASES.length - 1) % CASES.length : -1
    if (n < 0) return
    e.preventDefault()
    pick(n)
    refs.current[CASES[n].id]?.focus()
  }

  const panel = (
    <div className="cases" style={{ '--look': LOOKS[c.look].body } as CSSProperties} onPointerEnter={() => setAuto(false)}>
      <div className="cases__tabs" role="tablist" aria-label="Use cases" onKeyDown={onKey}>
        {CASES.map((x, n) => (
          <button
            key={x.id}
            ref={(el) => {
              refs.current[x.id] = el
            }}
            type="button"
            role="tab"
            id={`case-tab-${x.id}`}
            aria-selected={i === n}
            aria-controls="case-panel"
            tabIndex={i === n ? 0 : -1}
            className="cases__tab"
            style={{ '--c': LOOKS[x.look].body } as CSSProperties}
            onClick={() => pick(n)}
          >
            <span className="cases__dot" aria-hidden="true" />
            {x.tab}
            {i === n && !scrollMode && auto && <span className="cases__timer" style={{ animationDuration: `${AUTO_MS}ms` }} aria-hidden="true" />}
            {i === n && scrollMode && <span className="cases__held" aria-hidden="true" />}
          </button>
        ))}
      </div>
      <div className="cases__panel" role="tabpanel" id="case-panel" aria-labelledby={`case-tab-${c.id}`}>
        <div className="cases__copy" key={`copy-${c.id}`}>
          <h3 className="h2 cases__title">{c.title}</h3>
          <p className="lead">{c.text}</p>
          <ol className="cases__dots" aria-hidden="true">
            {CASES.map((x, n) => (
              <li key={x.id} data-on={i === n || undefined} style={{ '--c': LOOKS[x.look].body } as CSSProperties} />
            ))}
          </ol>
        </div>
        <div className="cases__stage" key={`stage-${c.id}`}>
          {c.id === 'homework' && <Homework />}
          {c.id === 'apply' && <Apply />}
          {c.id === 'private' && <Private />}
          {c.id === 'crew' && <Crew />}
        </div>
      </div>
    </div>
  )

  if (!scrollMode) return panel

  // Tall wrapper: total height gives one viewport of scroll per case; the inner panel pins.
  const atEnd = i >= CASES.length - 1
  return (
    <div ref={sceneRef} className="cases-scroll" style={{ height: `${CASES.length * 100}vh` }}>
      <div ref={pinRef} className="cases-scroll__pin">
        {panel}
        <p className="scroll-pill" data-dim={atEnd || undefined} aria-hidden="true">
          <svg viewBox="0 0 16 16" width="14" height="14">
            <path d="M8 3v8M4.5 7.5L8 11l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {atEnd ? 'Last one' : 'Keep scrolling'}
        </p>
      </div>
    </div>
  )
}

function Win({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className={`cwin ${className ?? ''}`}>
      <div className="cwin__bar">
        <i />
        <i />
        <i />
        <span>{title}</span>
      </div>
      <div className="cwin__body">{children}</div>
    </div>
  )
}

/**
 * Klip notices you're stuck, offers once, then (on "Show me" or after a beat) reads the
 * problem with a sweep and explains it one step at a time. It never fills the final answer.
 */
function Homework() {
  // asking -> reading -> step1 -> step2 -> done (answer still the user's). Or dismissed.
  type S = 'asking' | 'reading' | 's1' | 's2' | 'done' | 'dismissed'
  const [state, setState] = useState<S>('asking')
  const reduced = useReduced()

  const start = () => setState(reduced ? 'done' : 'reading')
  const dismiss = () => setState('dismissed')

  // Advance the explain sequence on its own clock once reading begins.
  useEffect(() => {
    if (reduced) return
    const next: Partial<Record<S, [S, number]>> = {
      reading: ['s1', 1500],
      s1: ['s2', 1400],
      s2: ['done', 1400],
    }
    const n = next[state]
    if (!n) return
    const t = setTimeout(() => setState(n[0]), n[1])
    return () => clearTimeout(t)
  }, [state, reduced])

  const active = state !== 'asking' && state !== 'dismissed'
  const show1 = state === 's1' || state === 's2' || state === 'done'
  const show2 = state === 's2' || state === 'done'
  const done = state === 'done'
  const says = state === 'reading' ? 'Reading the problem…' : state === 's1' ? 'First, take 6 off both sides.' : state === 's2' ? 'Now halve what’s left.' : done ? 'Your turn for the last step.' : null

  return (
    <>
      <Win title="Algebra · Problem 4">
        <div className="hw__scanwrap" data-reading={state === 'reading' || undefined}>
          <p className="hw__q">2x + 6 = 14</p>
          <ol className="hw__steps">
            <li data-on={show1 || undefined}>
              <b>1</b>Take 6 from both sides
            </li>
            <li data-on={show2 || undefined}>
              <b>2</b>Then split what’s left in half
            </li>
          </ol>
          <p className="hw__a">
            x = <span className="hw__blank" data-filled={done || undefined}>?</span>
            <span className="hw__note">{done ? 'You’ve got it' : 'Your turn'}</span>
          </p>
          {state === 'reading' && <span className="scan" aria-hidden="true" />}
        </div>
      </Win>
      <div className="cases__klip cases__klip--peek">
        {state === 'asking' && (
          <NudgeCard className="cases__nudge" choices={['Show me', 'Not now']} onChoose={(i) => (i === 0 ? start() : dismiss())} onDismiss={dismiss}>
            You seem stuck on this one. Want me to show you how?
          </NudgeCard>
        )}
        {active && says && <p className="cases__said" key={state}>{says}</p>}
        {state === 'dismissed' && (
          <button type="button" className="cases__again" onClick={() => setState('asking')}>
            Ask Klip again
          </button>
        )}
        <span className="cases__who">
          {active && !done && <Nametag name="Wisp" status="looking" look="frost" />}
          <Klip look="frost" size={84} gaze={false} eyes={done ? 'happy' : 'wide'} />
        </span>
      </div>
    </>
  )
}

const FIELDS: { label: string; value: string | null }[] = [
  { label: 'Full name', value: 'Ashley Park' },
  { label: 'Email', value: 'ashley@example.com' },
  { label: 'Portfolio', value: 'ashleypark.design' },
  { label: 'Salary expectation', value: null },
]

/**
 * Klip reads the form, then its cursor moves field to field and types what it knows,
 * leaving the one it isn't sure about blank, and asks before it submits.
 */
function Apply() {
  // reading -> fill fields one by one (fill=0..n) -> ask -> submitted | declined
  type Phase = 'reading' | 'fill' | 'ask' | 'submitted' | 'declined'
  const [phase, setPhase] = useState<Phase>('reading')
  const [fill, setFill] = useState(-1) // index of the field the cursor is on while filling
  const reduced = useReduced()

  const reset = () => {
    setPhase(reduced ? 'ask' : 'reading')
    setFill(reduced ? FIELDS.length : -1)
  }

  // Drive read -> fill -> ask on a timeline.
  useEffect(() => {
    if (reduced) {
      setPhase('ask')
      setFill(FIELDS.length)
      return
    }
    if (phase !== 'reading') return
    setFill(-1)
    const t = setTimeout(() => (setPhase('fill'), setFill(0)), 1600)
    return () => clearTimeout(t)
  }, [phase, reduced])

  useEffect(() => {
    if (phase !== 'fill' || reduced) return
    if (fill >= FIELDS.length) {
      const t = setTimeout(() => setPhase('ask'), 600)
      return () => clearTimeout(t)
    }
    const t = setTimeout(() => setFill((f) => f + 1), 850)
    return () => clearTimeout(t)
  }, [phase, fill, reduced])

  const filledThrough = phase === 'ask' || phase === 'submitted' || phase === 'declined' ? FIELDS.length : fill
  const cursorOn = phase === 'fill' && fill >= 0 && fill < FIELDS.length

  return (
    <>
      <Win title="Apply · Product Designer">
        <div className="ap__fields" data-reading={phase === 'reading' || undefined}>
          {FIELDS.map((f, i) => {
            const typed = i < filledThrough
            return (
              <div key={f.label} className="ap__field" data-active={cursorOn && fill === i || undefined}>
                <span>{f.label}</span>
                {f.value ? (
                  <b data-typed={typed || undefined}>{typed ? f.value : ''}{cursorOn && fill === i && <i className="ap__caret" />}</b>
                ) : (
                  <b className="ap__empty" data-typed={typed || undefined}>{typed ? 'Left blank for you' : ''}</b>
                )}
              </div>
            )
          })}
          {phase === 'reading' && <span className="scan" aria-hidden="true" />}
          {cursorOn && (
            <Cursor look="moss" label="Bramble" className="ap__cursor" style={{ '--row': fill } as CSSProperties} />
          )}
        </div>
        {(phase === 'submitted' || phase === 'declined') && (
          <p className="ap__result" data-ok={phase === 'submitted' || undefined}>
            {phase === 'submitted' ? 'Sent. Klip asked first, like it always does.' : 'Left as a draft. Nothing was sent.'}
          </p>
        )}
      </Win>
      <div className="cases__klip cases__klip--ask">
        {phase === 'ask' && (
          <ApprovalCard className="cases__approval" title="Submit application?" reason="Klip always asks before it sends anything." seconds={60} onAllow={() => setPhase('submitted')} onDeny={() => setPhase('declined')} />
        )}
        {(phase === 'reading' || phase === 'fill') && (
          <p className="cases__said" key={phase}>{phase === 'reading' ? 'Reading the form…' : 'Filling in what I know.'}</p>
        )}
        {(phase === 'submitted' || phase === 'declined') && (
          <button type="button" className="cases__again" onClick={reset}>
            Try it again
          </button>
        )}
        <span className="cases__who">
          <Nametag name="Bramble" status={phase === 'reading' ? 'looking' : phase === 'fill' ? 'typing' : phase === 'ask' ? 'asking' : phase === 'submitted' ? 'done' : 'stopped'} look="moss" />
          <Klip look="moss" size={72} gaze={false} costume="scarf" eyes={phase === 'submitted' ? 'happy' : 'open'} />
        </span>
      </div>
    </>
  )
}

const FILES: [string, string][] = [
  ['IMG_2041.jpg', 'harbor-hotel-receipt.jpg'],
  ['Scan 3.pdf', 'lease-2026.pdf'],
  ['document(1).pdf', 'offer-letter.pdf'],
]

function Private() {
  return (
    <>
      <Win title="Downloads">
        <p className="pv__local">
          <span className="pv__lock" />
          Running on a model on this Mac
        </p>
        <ul className="pv__files">
          {FILES.map(([from, to], i) => (
            <li key={from} style={{ '--d': `${0.4 + i * 0.5}s` } as CSSProperties}>
              <s>{from}</s>
              <span className="pv__arrow">→</span>
              <b>{to}</b>
            </li>
          ))}
        </ul>
      </Win>
      <div className="cases__klip cases__klip--side">
        <span className="cases__who">
          <Nametag name="Hex" status="typing" look="dusk" />
          <Klip look="dusk" size={76} gaze={false} costume="headphones" />
        </span>
      </div>
    </>
  )
}

const TEAM: { look: LookId; name: string; status: 'chatting' | 'looking' | 'typing' | 'acting'; job: string; costume?: 'crown' | 'shades' | 'lab-coat' | 'witch-hat' }[] = [
  { look: 'ember', name: 'Cinder', status: 'chatting', job: 'Leads', costume: 'crown' },
  { look: 'frost', name: 'Wisp', status: 'looking', job: 'Digs up answers', costume: 'shades' },
  { look: 'moss', name: 'Bramble', status: 'typing', job: 'Writes them up', costume: 'lab-coat' },
  { look: 'rose', name: 'Mallow', status: 'acting', job: 'Files them away', costume: 'witch-hat' },
]

function Crew() {
  return (
    <ul className="cr">
      {TEAM.map((t, i) => (
        <li key={t.name} className={`cr__one ${i === 0 ? 'cr__one--lead' : ''}`} style={{ '--d': `${i * 0.15}s` } as CSSProperties}>
          <Nametag name={t.name} status={t.status} look={t.look} />
          <Klip look={t.look} size={i === 0 ? 104 : 84} gaze={false} costume={t.costume} wave={i === 0} />
          <span className="cr__job">{t.job}</span>
        </li>
      ))}
    </ul>
  )
}
