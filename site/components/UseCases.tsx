'use client'

/**
 * Everyday things people actually ask Klip, phrased the way you'd type them into the quick
 * bar (⌥Space). Each case types the command, then Klip does it on a little Mac window:
 *  - "Summarize this page for me"            -> reads the page, gives a short summary
 *  - "Circle the unsubscribe link"           -> draws a circle, never clicks
 *  - "Reply to my unread messages"           -> opens Messages, drafts, asks before sending
 *  - "Teach me how to do this"               -> shows the steps, never does it for you
 *
 * Driven by scroll: the section is taller than the viewport and pins its panel while the
 * visitor scrolls, so each case comes up as they move down. On short/mobile viewports or
 * with reduced motion it falls back to tabs and a gentle auto-advance. Names, pages and
 * replies are made up and labelled as examples.
 */

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { Klip } from './Klip'
import { ApprovalCard, Cursor, Nametag } from './Ui'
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

type CaseId = 'read' | 'mark' | 'messages' | 'teach'

const CASES: { id: CaseId; look: LookId; tab: string; ask: string; title: string; text: string }[] = [
  { id: 'read', look: 'frost', tab: 'Summarize a page', ask: 'Summarize this page for me', title: 'Reads it so you don’t have to.', text: 'Klip reads the whole page and hands back the short version. Long articles and PDFs too.' },
  { id: 'mark', look: 'dusk', tab: 'Point something out', ask: 'Circle the unsubscribe link', title: 'Shows you where. Never clicks.', text: 'Ask it to point at anything and it draws right on the screen. It shows; you click.' },
  { id: 'messages', look: 'moss', tab: 'Catch up on messages', ask: 'Open iMessage and reply to my unread messages', title: 'Works across your apps.', text: 'Klip opens Messages, drafts a reply to each one, and always asks before it sends.' },
  { id: 'teach', look: 'ember', tab: 'Learn how', ask: 'Teach me how to do this', title: 'Teaches you, step by step.', text: 'Stuck on something? Klip walks you through it on your own screen instead of doing it for you.' },
]

const AUTO_MS = 7000

function prefersReduced() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function UseCases() {
  const [i, setI] = useState(0)
  const [scrollMode, setScrollMode] = useState(false)
  const [auto, setAuto] = useState(true)
  const sceneRef = useRef<HTMLDivElement>(null)
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const c = CASES[i]

  useEffect(() => {
    const decide = () => setScrollMode(window.innerHeight >= 620 && window.innerWidth >= 760 && !prefersReduced())
    decide()
    window.addEventListener('resize', decide)
    return () => window.removeEventListener('resize', decide)
  }, [])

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
        const travel = r.height - window.innerHeight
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

  useEffect(() => {
    if (scrollMode || !auto || prefersReduced()) return
    const t = setTimeout(() => setI((v) => (v + 1) % CASES.length), AUTO_MS)
    return () => clearTimeout(t)
  }, [i, auto, scrollMode])

  const pick = (next: number) => {
    setAuto(false)
    setI(next)
    if (scrollMode && sceneRef.current) {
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
      <div className="cases__tabs" role="tablist" aria-label="Things to try" onKeyDown={onKey}>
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
          <QuickBarAsk text={c.ask} />
          <h3 className="h2 cases__title">{c.title}</h3>
          <p className="lead">{c.text}</p>
          <ol className="cases__dots" aria-hidden="true">
            {CASES.map((x, n) => (
              <li key={x.id} data-on={i === n || undefined} style={{ '--c': LOOKS[x.look].body } as CSSProperties} />
            ))}
          </ol>
        </div>
        <div className="cases__stage" key={`stage-${c.id}`}>
          {c.id === 'read' && <ReadCase />}
          {c.id === 'mark' && <MarkCase />}
          {c.id === 'messages' && <MessagesCase />}
          {c.id === 'teach' && <TeachCase />}
        </div>
      </div>
    </div>
  )

  if (!scrollMode) return panel

  const atEnd = i >= CASES.length - 1
  return (
    <div ref={sceneRef} className="cases-scroll" style={{ height: `${CASES.length * 100}vh` }}>
      <div className="cases-scroll__pin">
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

/** The Option+Space quick bar with the typed command, shown above every case's copy. */
function QuickBarAsk({ text }: { text: string }) {
  return (
    <p className="askbar" aria-label={`You press Option Space and type: ${text}`}>
      <span className="askbar__keys" aria-hidden="true">
        <kbd>⌥</kbd>
        <kbd>Space</kbd>
      </span>
      <span className="askbar__text">“{text}”</span>
    </p>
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

/* ---- "Summarize this page for me" ------------------------------------------------- */

function ReadCase() {
  // reading (sweep) -> done (summary appears)
  const [done, setDone] = useState(false)
  const reduced = useReduced()
  useEffect(() => {
    if (reduced) return setDone(true)
    setDone(false)
    const t = setTimeout(() => setDone(true), 1900)
    return () => clearTimeout(t)
  }, [reduced])

  return (
    <>
      <Win title="The slow rise of the paperclip — blog">
        <div className="rd" data-reading={!done || undefined}>
          <b className="rd__h">The slow rise of the paperclip</b>
          {Array.from({ length: 6 }, (_, n) => (
            <i key={n} style={{ width: `${92 - (n % 3) * 16}%` }} />
          ))}
          {!done && <span className="scan" aria-hidden="true" />}
        </div>
        {done && (
          <ul className="rd__tldr">
            <li>Invented in the 1890s; the Gem shape won out.</li>
            <li>Cheap spring steel made it a desk staple.</li>
            <li>Became a wartime symbol of quiet resistance.</li>
          </ul>
        )}
      </Win>
      <div className="cases__klip cases__klip--side">
        <p className="cases__said" key={done ? 'd' : 'r'}>{done ? 'Here’s the short version.' : 'Reading the page…'}</p>
        <span className="cases__who">
          <Nametag name="Wisp" status={done ? 'done' : 'looking'} look="frost" />
          <Klip look="frost" size={74} gaze={false} eyes={done ? 'happy' : 'open'} costume="shades" />
        </span>
      </div>
    </>
  )
}

/* ---- "Circle the unsubscribe link" ------------------------------------------------ */

function MarkCase() {
  // reading -> circle drawn
  const [drawn, setDrawn] = useState(false)
  const reduced = useReduced()
  useEffect(() => {
    if (reduced) return setDrawn(true)
    setDrawn(false)
    const t = setTimeout(() => setDrawn(true), 1500)
    return () => clearTimeout(t)
  }, [reduced])

  return (
    <>
      <Win title="Newsletter — email">
        <div className="mkc">
          <b className="mkc__h">Weekly roundup</b>
          <i className="mkc__line" style={{ width: '88%' }} />
          <i className="mkc__line" style={{ width: '72%' }} />
          <i className="mkc__line" style={{ width: '80%' }} />
          <p className="mkc__foot">
            You’re getting this because you signed up. <span className="mkc__unsub">Unsubscribe</span>
          </p>
          <svg className="mkc__ring" data-on={drawn || undefined} viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true">
            <path d="M150 44 C 120 20, 196 18, 188 38 C 182 54, 140 56, 150 40" pathLength={1} fill="none" stroke="var(--dusk)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      </Win>
      <div className="cases__klip cases__klip--side">
        <p className="cases__said" key={drawn ? 'd' : 'r'}>{drawn ? 'Down here — I circled it.' : 'Finding it…'}</p>
        <span className="cases__who">
          <Nametag name="Hex" status="looking" look="dusk" />
          <Klip look="dusk" size={74} gaze={false} eyes={drawn ? 'happy' : 'wide'} costume="bow-tie" />
        </span>
      </div>
    </>
  )
}

/* ---- "Open iMessage and reply to my unread messages" ------------------------------ */

const THREADS: { name: string; msg: string; reply: string }[] = [
  { name: 'Mom', msg: 'Are you coming Sunday?', reply: 'Yes — I’ll be there by noon.' },
  { name: 'David', msg: 'Lunch this week?', reply: 'Thursday works. Noon?' },
  { name: 'Katie', msg: 'Did you see the file?', reply: 'Got it, looks good. Thanks!' },
]

function MessagesCase() {
  // reading -> draft replies one by one (draft=0..n) -> ask -> sent | kept
  type Phase = 'reading' | 'draft' | 'ask' | 'sent' | 'kept'
  const [phase, setPhase] = useState<Phase>('reading')
  const [draft, setDraft] = useState(-1)
  const reduced = useReduced()

  useEffect(() => {
    if (reduced) {
      setPhase('ask')
      setDraft(THREADS.length)
      return
    }
    if (phase !== 'reading') return
    setDraft(-1)
    const t = setTimeout(() => (setPhase('draft'), setDraft(0)), 1400)
    return () => clearTimeout(t)
  }, [phase, reduced])

  useEffect(() => {
    if (phase !== 'draft' || reduced) return
    if (draft >= THREADS.length) {
      const t = setTimeout(() => setPhase('ask'), 500)
      return () => clearTimeout(t)
    }
    const t = setTimeout(() => setDraft((d) => d + 1), 850)
    return () => clearTimeout(t)
  }, [phase, draft, reduced])

  const through = phase === 'ask' || phase === 'sent' || phase === 'kept' ? THREADS.length : draft

  return (
    <>
      <Win title="Messages" className="cwin--msg">
        <ul className="msg" data-reading={phase === 'reading' || undefined}>
          {THREADS.map((t, n) => (
            <li key={t.name} className="msg__row">
              <span className="msg__avatar" aria-hidden="true">{t.name[0]}</span>
              <span className="msg__body">
                <b>{t.name}</b>
                <span className="msg__in">{t.msg}</span>
                {n < through && <span className="msg__out" data-draft>{t.reply}</span>}
              </span>
              {n >= through && <span className="msg__dot" aria-hidden="true" />}
            </li>
          ))}
          {phase === 'reading' && <span className="scan" aria-hidden="true" />}
        </ul>
        {(phase === 'sent' || phase === 'kept') && (
          <p className="ap__result" data-ok={phase === 'sent' || undefined}>
            {phase === 'sent' ? 'Sent all three. It asked first, like always.' : 'Kept as drafts. Nothing was sent.'}
          </p>
        )}
      </Win>
      <div className="cases__klip cases__klip--ask">
        {phase === 'ask' && (
          <ApprovalCard className="cases__approval" title="Send 3 replies?" reason="Klip always asks before it sends anything." seconds={60} onAllow={() => setPhase('sent')} onDeny={() => setPhase('kept')} />
        )}
        {(phase === 'reading' || phase === 'draft') && (
          <p className="cases__said" key={phase}>{phase === 'reading' ? 'Reading your unread…' : 'Drafting a reply to each.'}</p>
        )}
        {(phase === 'sent' || phase === 'kept') && (
          <button type="button" className="cases__again" onClick={() => (setPhase(reduced ? 'ask' : 'reading'), setDraft(-1))}>
            Try it again
          </button>
        )}
        <span className="cases__who">
          <Nametag name="Bramble" status={phase === 'reading' ? 'looking' : phase === 'draft' ? 'typing' : phase === 'ask' ? 'asking' : phase === 'sent' ? 'done' : 'stopped'} look="moss" />
          <Klip look="moss" size={72} gaze={false} costume="scarf" eyes={phase === 'sent' ? 'happy' : 'open'} />
        </span>
      </div>
    </>
  )
}

/* ---- "Teach me how to do this" ---------------------------------------------------- */

const LESSON = ['Open System Settings', 'Click Wallpaper', 'Pick a photo you like']

function TeachCase() {
  // reading -> reveal steps one by one -> done
  const [n, setN] = useState(0)
  const [reading, setReading] = useState(true)
  const reduced = useReduced()

  useEffect(() => {
    if (reduced) {
      setReading(false)
      setN(LESSON.length)
      return
    }
    setReading(true)
    setN(0)
    const r = setTimeout(() => setReading(false), 1400)
    return () => clearTimeout(r)
  }, [reduced])

  useEffect(() => {
    if (reading || reduced) return
    if (n >= LESSON.length) return
    const t = setTimeout(() => setN((x) => x + 1), 900)
    return () => clearTimeout(t)
  }, [reading, n, reduced])

  const done = !reading && n >= LESSON.length
  return (
    <>
      <Win title="How do I change my wallpaper?">
        <div className="teach" data-reading={reading || undefined}>
          <p className="teach__q">Change my wallpaper</p>
          <ol className="teach__steps">
            {LESSON.map((s, k) => (
              <li key={s} data-on={!reading && k < n || undefined}>
                <b>{k + 1}</b>{s}
              </li>
            ))}
          </ol>
          <p className="teach__note">{done ? 'Your turn — give it a go.' : 'Klip shows you. You do it.'}</p>
          {reading && <span className="scan" aria-hidden="true" />}
        </div>
      </Win>
      <div className="cases__klip cases__klip--side">
        <p className="cases__said" key={reading ? 'r' : done ? 'd' : 'g'}>{reading ? 'Looking at your screen…' : done ? 'That’s all three steps.' : 'Step by step…'}</p>
        <span className="cases__who">
          <Nametag name="Cinder" status={reading ? 'looking' : 'chatting'} look="ember" />
          <Klip look="ember" size={74} gaze={false} eyes={done ? 'happy' : 'wide'} costume="witch-hat" />
        </span>
      </div>
    </>
  )
}
