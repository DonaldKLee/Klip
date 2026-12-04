'use client'

/**
 * "Watch it work": the things Klip does that a still picture can't show, each as a short
 * scene inside a Mac window, like the demo clips on a product page but live. Every scene is
 * drawn from what the app really does (docs/features.md, docs/14-voice-conversation.md):
 * the marks, the tips and the words they use, the quiet-then-send voice loop, reading a
 * document, and a routine that runs only once its exact text is approved. The documents,
 * names and replies in them are made up and labeled as examples.
 *
 * Scenes are drawn at 600 x 380 and scale with the stage (container query units).
 */

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { Klip } from './Klip'
import { Nametag, NudgeCard } from './Ui'

type SceneId = 'mark' | 'tips' | 'talk' | 'read' | 'routine'

const SCENES: { id: SceneId; name: string; blurb: string; window: string; alt: string }[] = [
  {
    id: 'mark',
    name: 'Marks your screen',
    blurb: 'Circles, arrows, numbered steps and notes on the real window. It shows; it never clicks.',
    window: 'New expense',
    alt: 'A Klip draws three numbered steps, a highlight on the Amount field, an arrow and a sticky note on an expense form. A small bar says Klip marked 5 things, with Hide, Next and Clear.',
  },
  {
    id: 'tips',
    name: 'Offers a hand',
    blurb: 'Notices a stuck dialog, a half-filled form, a copied tracking number. Off until you switch tips on.',
    window: 'Your Mac',
    alt: 'Six tips Klip can offer, each with the plain reason it was offered.',
  },
  {
    id: 'talk',
    name: 'Talks with you',
    blurb: 'Press ⌥Space and speak. A 3 second pause sends it. Klip reads the reply, then listens 3.5 seconds more.',
    window: 'Quick bar',
    alt: 'Option Space turns the microphone on. You speak with some ums, pause for three seconds, and the message is sent with the ums removed. Klip reads the reply aloud, listens for a follow-up for three and a half seconds, then turns the microphone off.',
  },
  {
    id: 'read',
    name: 'Reads for you',
    blurb: 'Whole pages and PDFs as text, page by page. You can watch it read.',
    window: 'invoices-november.pdf',
    alt: 'A Klip sweeps down a twelve page PDF, counting pages as it reads, then gives a three line summary.',
  },
  {
    id: 'routine',
    name: 'Repeats your routines',
    blurb: 'A short note for work you repeat. It only runs once you’ve read and approved it.',
    window: 'weekly-report.md',
    alt: 'A routine written as a Markdown document. Run now is unavailable until you approve the text; then the run shows its steps and that sends still ask first.',
  },
]

/** A box in the 600 x 380 scene, as percentages of the stage. */
const box = (x: number, y: number, w: number, h: number): CSSProperties => ({ left: `${x / 6}%`, top: `${y / 3.8}%`, width: `${w / 6}%`, height: `${h / 3.8}%` })

function useReducedMotion(): boolean {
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

/** The 600 x 380 scene, scaled to the width it is given. */
function Stage({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [k, setK] = useState(1)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => setK(Math.min(1.4, el.clientWidth / 600))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={ref} className="stage" aria-hidden="true" style={{ '--k': k } as CSSProperties}>
      <div className="stage__in">{children}</div>
    </div>
  )
}

/** How long each scene holds before the reel moves on by itself (ms). */
const REEL_AUTO_MS = 9000

export function Reel() {
  const [id, setId] = useState<SceneId>('mark')
  const [auto, setAuto] = useState(true)
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [scrollMode, setScrollMode] = useState(false)
  const [atEnd, setAtEnd] = useState(false)
  const reduced = useReducedMotion()
  const sceneRef = useRef<HTMLDivElement>(null)
  const scene = SCENES.find((s) => s.id === id)!

  // Same rule as the use cases: scroll-drive on tall desktop viewports, else tabs + auto.
  useEffect(() => {
    const decide = () => setScrollMode(window.innerHeight >= 620 && window.innerWidth >= 900 && !reduced)
    decide()
    window.addEventListener('resize', decide)
    return () => window.removeEventListener('resize', decide)
  }, [reduced])

  // Map how far the tall section has scrolled to a scene index.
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
        const next = Math.min(SCENES.length - 1, Math.floor(p * SCENES.length))
        setId((prev) => (prev === SCENES[next].id ? prev : SCENES[next].id))
        setAtEnd(p > 0.82)
      })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(raf)
    }
  }, [scrollMode])

  // Auto-advance only when not scroll-driven. Stops once the visitor interacts.
  useEffect(() => {
    if (scrollMode || !auto || reduced) return
    const t = setTimeout(() => {
      const next = (SCENES.findIndex((s) => s.id === id) + 1) % SCENES.length
      setId(SCENES[next].id)
    }, REEL_AUTO_MS)
    return () => clearTimeout(t)
  }, [id, auto, reduced, scrollMode])

  const select = (next: SceneId) => {
    setAuto(false)
    setId(next)
    if (scrollMode && sceneRef.current) {
      const sec = sceneRef.current
      const r = sec.getBoundingClientRect()
      const travel = sec.offsetHeight - window.innerHeight
      const n = SCENES.findIndex((s) => s.id === next)
      const target = window.scrollY + r.top + (travel * (n + 0.5)) / SCENES.length
      window.scrollTo({ top: target, behavior: 'smooth' })
    }
  }

  const onKey = (e: React.KeyboardEvent) => {
    const i = SCENES.findIndex((s) => s.id === id)
    const n = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? (i + 1) % SCENES.length : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? (i + SCENES.length - 1) % SCENES.length : -1
    if (n < 0) return
    e.preventDefault()
    select(SCENES[n].id)
    refs.current[SCENES[n].id]?.focus()
  }

  const reel = (
    <div className="reel" onPointerEnter={() => setAuto(false)}>
      <div className="reel__tabs" role="tablist" aria-label="What Klip does" aria-orientation="vertical" onKeyDown={onKey}>
        {SCENES.map((s) => (
          <button
            key={s.id}
            ref={(el) => {
              refs.current[s.id] = el
            }}
            type="button"
            role="tab"
            id={`reel-tab-${s.id}`}
            aria-selected={id === s.id}
            aria-controls="reel-panel"
            tabIndex={id === s.id ? 0 : -1}
            className="reel__tab"
            onClick={() => select(s.id)}
          >
            <span className="reel__tab-name">{s.name}</span>
            <span className="reel__tab-blurb">{s.blurb}</span>
            {id === s.id && !scrollMode && auto && !reduced && <span className="reel__tab-timer" style={{ animationDuration: `${REEL_AUTO_MS}ms` }} aria-hidden="true" />}
            {id === s.id && scrollMode && <span className="reel__tab-held" aria-hidden="true" />}
          </button>
        ))}
      </div>

      <div className="reel__panel" role="tabpanel" id="reel-panel" aria-labelledby={`reel-tab-${id}`}>
        <div className="mwin">
          <div className="mwin__bar" aria-hidden="true">
            <i />
            <i />
            <i />
            <span>{scene.window}</span>
          </div>
          <Stage>
            {id === 'mark' && <MarkScene key="mark" />}
            {id === 'tips' && <TipsScene key="tips" />}
            {id === 'talk' && <TalkScene key="talk" />}
            {id === 'read' && <ReadScene key="read" />}
            {id === 'routine' && <RoutineScene key="routine" />}
          </Stage>
        </div>
        <p className="sr-only">{scene.alt}</p>
        <p className="reel__fine">An example, drawn for this page. The names, documents and replies are made up; what Klip does and says is the app’s own.</p>
      </div>
    </div>
  )

  if (!scrollMode) return reel

  // Tall wrapper: one viewport of scroll per scene, the reel pinned, plus a scroll hint.
  return (
    <div ref={sceneRef} className="cases-scroll reel-scroll" style={{ height: `${SCENES.length * 100}vh` }}>
      <div className="cases-scroll__pin">
        {reel}
        <p className="scroll-pill" data-dim={atEnd || undefined} aria-hidden="true">
          <svg viewBox="0 0 16 16" width="14" height="14">
            <path d="M8 3v8M4.5 7.5L8 11l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {atEnd ? 'That’s the reel' : 'Keep scrolling'}
        </p>
      </div>
    </div>
  )
}

/* ---- Marks ------------------------------------------------------------------------ */

const FIELDS = [
  { label: 'Merchant', value: 'Harbor Hotel', y: 70 },
  { label: 'Amount', value: '$214.00', y: 130 },
  { label: 'Category', value: 'Travel', y: 190 },
]

function MarkScene() {
  const [hidden, setHidden] = useState(false)
  const [cleared, setCleared] = useState(false)
  const [now, setNow] = useState(1)
  const [run, setRun] = useState(0)

  return (
    <>
      <div className="page">
        <p className="page__title" style={{ left: '6.6%', top: '8%' }}>New expense</p>
        {FIELDS.map((f) => (
          <div key={f.label} className="page__field" style={box(40, f.y, 300, 34)}>
            <span>{f.label}</span>
            <b>{f.value}</b>
          </div>
        ))}
        <div className="page__btn page__btn--ghost" style={box(40, 250, 150, 34)}>Attach receipt</div>
        <div className="page__btn" style={box(450, 312, 110, 34)}>Submit</div>
      </div>

      {!cleared && (
        <svg key={run} className="marks" data-hidden={hidden || undefined} viewBox="0 0 600 380" preserveAspectRatio="none">
          {/* highlight on a field */}
          <rect className="mk mk--hl" x="36" y="126" width="308" height="42" rx="8" style={{ '--d': '1.2s' } as CSSProperties} />
          {/* a numbered route */}
          {[
            { n: 1, y: 87, d: 0.3 },
            { n: 2, y: 147, d: 0.7 },
            { n: 3, y: 267, d: 1.8 },
          ].map((b) => (
            <g key={b.n} className={`mk mk--badge ${now === b.n ? 'is-now' : ''}`} style={{ '--d': `${b.d}s` } as CSSProperties}>
              <circle cx="20" cy={b.y} r="13" />
              <text x="20" y={b.y + 5} textAnchor="middle">{b.n}</text>
            </g>
          ))}
          {/* an arrow from the note to the button it is about */}
          <path className="mk mk--arrow" d="M376 238 C 320 232, 260 250, 204 264" pathLength="1" style={{ '--d': '2.3s' } as CSSProperties} />
          <path className="mk mk--head" d="M214 252 L 196 266 L 218 275" style={{ '--d': '2.9s' } as CSSProperties} />
          <g className="mk mk--note" style={{ '--d': '2.1s' } as CSSProperties}>
            <rect x="378" y="198" width="196" height="64" rx="8" />
            <text x="392" y="224">Drop the PDF here,</text>
            <text x="392" y="244">then press Submit.</text>
          </g>
        </svg>
      )}

      <span className="stage__klip" style={{ left: '78%', top: '17%' }}>
        <Nametag name="Wisp" agent="claude" status="looking" look="frost" />
        <Klip look="frost" size={68} eyes="open" />
      </span>

      <div className="dbar" data-hit>
        <span className="dbar__dot" />
        {cleared ? (
          <>
            <span>Cleared</span>
            <button type="button" tabIndex={-1} onClick={() => (setCleared(false), setHidden(false), setNow(1), setRun((r) => r + 1))}>Mark again</button>
          </>
        ) : (
          <>
            <span>Klip marked 5 things</span>
            <button type="button" tabIndex={-1} onClick={() => setHidden((h) => !h)}>{hidden ? 'Show' : 'Hide'}</button>
            <button type="button" tabIndex={-1} onClick={() => setNow((n) => (n % 3) + 1)}>Next</button>
            <button type="button" tabIndex={-1} onClick={() => setCleared(true)}>Clear</button>
          </>
        )}
      </div>
    </>
  )
}

/* ---- Tips ------------------------------------------------------------------------- */

interface Tip {
  id: string
  label: string
  text: string
  choices: string[]
  why: string
  back: ReactNode
}

const TIPS: Tip[] = [
  {
    id: 'dialog',
    label: 'Stuck dialog',
    text: 'That window’s been waiting two minutes. Read it for you?',
    choices: ['Read it to me', 'Not now'],
    why: 'The front window is a dialog and has sat open two minutes while you were idle. Klip read the window’s role, never what it says.',
    back: (
      <div className="bk-dialog">
        <b>Replace “Q3-final.xlsx”?</b>
        <span>A file with that name already exists here.</span>
        <div><i>Keep both</i><i>Replace</i></div>
      </div>
    ),
  },
  {
    id: 'form',
    label: 'Half-filled form',
    text: 'You stopped partway through a form. Want me to finish it?',
    choices: ['Finish it', 'Not now'],
    why: 'The tab’s title looks like a form, you typed for about 30 seconds, then stopped. Klip read the title and key timing, not the page. Finishing asks first.',
    back: (
      <div className="bk-form">
        <b>Apply: Design Intern</b>
        <i><em>Name</em> Ashley Park</i>
        <i><em>Email</em> ashley@example.com</i>
        <i className="is-empty"><em>Portfolio</em></i>
      </div>
    ),
  },
  {
    id: 'tracking',
    label: 'Tracking number',
    text: 'Copied a tracking number. Check on that package?',
    choices: ['Check package', 'Not now'],
    why: 'You copied text that looks like a tracking number, a moment ago. Klip looks only at that copy, never at anything a password manager marked secret, and drops it unless it matches.',
    back: (
      <div className="bk-mail">
        <b>Your order has shipped</b>
        <span>Tracking: <mark>TBA 0123 4567 8901</mark></span>
      </div>
    ),
  },
  {
    id: 'unread',
    label: 'Unread messages',
    text: '23 unread messages in Gmail. Want help catching up?',
    choices: ['Help me catch up', 'Not now'],
    why: 'The tab shows 10 or more unread. Klip read the number, never who wrote or what they said. Catching up reads and summarizes; it never replies or marks anything.',
    back: (
      <div className="bk-inbox">
        <b>Inbox <u>23</u></b>
        <i /><i /><i /><i />
      </div>
    ),
  },
  {
    id: 'break',
    label: 'Time for a break',
    text: '50 minutes in. Stand up, look 20 feet away for 20 seconds?',
    choices: ['Done', 'In 10 min'],
    why: 'About 50 minutes of use with no 5-minute break. Timing only: no screenshot, no page text, no model.',
    back: (
      <div className="bk-doc">
        <i /><i /><i /><i /><i />
      </div>
    ),
  },
  {
    id: 'tldr',
    label: 'Long read',
    text: 'Long read? Want a 3-line TL;DR?',
    choices: ['TL;DR', 'Not now'],
    why: 'The front tab looks like an article. The page is read only if you tap TL;DR, and that runs on a model on your Mac when you have one.',
    back: (
      <div className="bk-article">
        <b>The slow rise of the paperclip</b>
        <i /><i /><i /><i /><i /><i />
      </div>
    ),
  },
]

function TipsScene() {
  const [i, setI] = useState(0)
  const [auto, setAuto] = useState(true)
  const reduced = useReducedMotion()
  useEffect(() => {
    if (!auto || reduced) return
    const t = setInterval(() => setI((x) => (x + 1) % TIPS.length), 5600)
    return () => clearInterval(t)
  }, [auto, reduced])
  const tip = TIPS[i]

  return (
    <>
      <div className="menubar">
        <span className="menubar__apple" />
        <span>Finder</span>
        <span>File</span>
        <span>Edit</span>
        <i />
        <span className="menubar__klip"><Klip look="dusk" size={18} gaze={false} /></span>
        <span>9:41</span>
      </div>
      <div className="desk" key={tip.id}>{tip.back}</div>

      <div className="tipcard" key={`c-${tip.id}`}>
        <NudgeCard choices={tip.choices} timer={undefined}>{tip.text}</NudgeCard>
        <p className="why"><b>Why you’re seeing this</b>{tip.why}</p>
      </div>

      <span className="stage__klip" style={{ left: '90%', top: '84%' }}>
        <Klip look="dusk" size={72} eyes="wide" gaze={false} costume="bow-tie" />
      </span>

      <div className="tipbar" data-hit onMouseEnter={() => setAuto(false)}>
        {TIPS.map((t, n) => (
          <button key={t.id} type="button" tabIndex={-1} aria-pressed={n === i} onClick={() => (setI(n), setAuto(false))}>
            {t.label}
          </button>
        ))}
      </div>
    </>
  )
}

/* ---- Talk ------------------------------------------------------------------------- */

/** Each step of one voice loop, and how long it holds (ms). */
const LOOP = [1300, 2600, 3000, 1900, 2600, 3500, 1800] as const
const RAW: [string, boolean][] = [['um so can you ', false], ['uh ', true], ['open the ', false], ['the ', true], ['calendar and add lunch with Sam', false]]

function TalkScene() {
  const [step, setStep] = useState(0)
  const reduced = useReducedMotion()
  useEffect(() => {
    if (reduced) return setStep(4)
    const t = setTimeout(() => setStep((s) => (s + 1) % LOOP.length), LOOP[step])
    return () => clearTimeout(t)
  }, [step, reduced])

  const listening = step === 1 || step === 2 || step === 5
  const sent = step >= 3
  return (
    <>
      <div className="keys-row">
        <kbd data-down={step === 0 || undefined}>⌥</kbd>
        <kbd data-down={step === 0 || undefined}>Space</kbd>
        <span>{step === 0 ? 'Mic on' : step === 6 ? 'Mic off' : listening ? 'Listening' : step === 4 ? 'Reading it aloud' : 'Sent'}</span>
      </div>

      <div className="qbar">
        <span className="qbar__mic" data-on={listening || undefined} data-step={step}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <rect x="9" y="3" width="6" height="12" rx="3" fill="currentColor" />
            <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          {listening && <span className="qbar__level"><i /><i /><i /><i /><i /></span>}
        </span>
        <p className="qbar__text">
          {step === 0 && <span className="qbar__ph">Listening…</span>}
          {step >= 1 && step <= 2 &&
            RAW.map(([w, filler], n) => (
              <span key={n} className={filler && step === 2 ? 'is-filler' : undefined}>{w}</span>
            ))}
          {step >= 3 && <span className="qbar__clean">Can you open the calendar and add lunch with Sam</span>}
        </p>
      </div>

      <div className="clock" data-on={step === 2 || step === 5 || undefined} data-step={step}>
        {step === 2 && (
          <>
            <span>Quiet for 3 seconds: sending</span>
            <i style={{ animationDuration: '3s' }} />
          </>
        )}
        {step === 5 && (
          <>
            <span>Waiting for a follow-up: 3.5 seconds</span>
            <i style={{ animationDuration: '3.5s' }} />
          </>
        )}
        {step === 3 && <span>Sent. Ums and repeats removed on your Mac.</span>}
        {step === 6 && <span>Nothing heard. Microphone off.</span>}
      </div>

      <div className="speak" data-on={step === 4 || undefined}>
        <span className="stage__klip speak__klip">
          <Klip look="moss" size={86} eyes={step === 4 ? 'happy' : 'open'} gaze={false} hair="sprout" />
        </span>
        {(step === 4 || step === 5) && (
          <p className="speak__bubble">
            <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
              <path d="M3 8v4h3l4 3V5L6 8zM13 7.5a3.5 3.5 0 0 1 0 5M15.5 5a7 7 0 0 1 0 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Added lunch with Sam to Friday at noon.
          </p>
        )}
      </div>
      <p className="stage__aside">Or hold the mic button, talk, and let go to send.</p>
    </>
  )
}

/* ---- Read ------------------------------------------------------------------------- */

const PAGES = 12

function ReadScene() {
  const [p, setP] = useState(1)
  const reduced = useReducedMotion()
  useEffect(() => {
    if (reduced) return setP(PAGES + 1)
    const t = setTimeout(() => setP((x) => (x > PAGES + 3 ? 1 : x + 1)), p > PAGES ? 1300 : 420)
    return () => clearTimeout(t)
  }, [p, reduced])
  const done = p > PAGES

  return (
    <>
      <div className="doc" data-reading={!done || undefined}>
        <div className="doc__page">
          <b>INVOICE 1107</b>
          {Array.from({ length: 11 }, (_, n) => (
            <i key={n} style={{ width: `${46 + ((n * 37) % 50)}%` }} />
          ))}
        </div>
        {!done && <span className="doc__sweep" style={{ top: `${((p - 1) / PAGES) * 100}%` }} />}
        {!done && <span className="doc__frame" />}
      </div>

      <div className="readout">
        {!done ? (
          <>
            <span className="readout__n">page {p} of {PAGES}</span>
            <span className="readout__bar"><i style={{ width: `${(p / PAGES) * 100}%` }} /></span>
            <span className="readout__sub">Reading with its eyes, not your mouse.</span>
          </>
        ) : (
          <ul className="readout__tldr">
            <li>Total due: $1,284.00</li>
            <li>Terms: net 30, due Dec 12</li>
            <li>3 of 12 invoices need a PO number</li>
          </ul>
        )}
      </div>

      <span className="stage__klip" style={{ left: '76%', top: '76%' }}>
        <Nametag name="Moth" agent="codex" status="looking" look="mist" />
        <Klip look="mist" size={70} eyes={done ? 'happy' : 'open'} gaze={false} costume="shades" />
      </span>
    </>
  )
}

/* ---- Routine ---------------------------------------------------------------------- */

const RUN_STEPS = ['Open the spreadsheet', 'Copy last week’s totals', 'Write the summary', 'Message Katie']

function RoutineScene() {
  const [phase, setPhase] = useState<'draft' | 'approved' | 'running'>('draft')
  const [n, setN] = useState(0)
  const [replay, setReplay] = useState(0)
  const [scheduled, setScheduled] = useState(false)
  const [manual, setManual] = useState(false) // the visitor took over by clicking
  const reduced = useReducedMotion()

  // The demo plays itself, unless the visitor starts clicking the buttons.
  useEffect(() => {
    if (reduced) {
      setPhase('running')
      setN(RUN_STEPS.length)
      return
    }
    if (manual) return
    setPhase('draft')
    setN(0)
    setScheduled(false)
    const a = setTimeout(() => setPhase('approved'), 2300)
    const b = setTimeout(() => setPhase('running'), 3700)
    return () => (clearTimeout(a), clearTimeout(b))
  }, [reduced, replay, manual])

  useEffect(() => {
    if (phase !== 'running' || reduced) return
    const t = setInterval(() => setN((x) => Math.min(RUN_STEPS.length, x + 1)), 900)
    return () => clearInterval(t)
  }, [phase, reduced])

  const approve = () => {
    setManual(true)
    setScheduled(false)
    setPhase((p) => (p === 'draft' ? 'approved' : p))
  }
  const runNow = () => {
    if (phase === 'draft') return
    setManual(true)
    setScheduled(false)
    setN(0)
    setPhase('running')
  }
  const replayDemo = () => {
    setManual(false)
    setPhase('draft')
    setN(0)
    setScheduled(false)
    setReplay((r) => r + 1)
  }

  return (
    <>
      <div className="md">
        <p className="md__h"><b>name</b> Weekly report</p>
        <p className="md__s md__s--goal"><b>Goal</b>Summarize last week’s numbers and tell Katie.</p>
        <p className="md__s md__s--in"><b>Inputs</b>Which sheet? (asked when you run it)</p>
        <p className="md__s md__s--steps"><b>Steps</b>Open the sheet, copy the totals, write three lines, message Katie.</p>
        <p className="md__s md__s--never"><b>Never</b>Send without asking.</p>
      </div>

      <div className="rside">
        <button type="button" tabIndex={-1} className="rbtn" data-state={phase === 'draft' ? 'ask' : 'done'} onClick={approve}>
          {phase === 'draft' ? 'Approve this text' : 'Approved'}
        </button>
        <button type="button" tabIndex={-1} className="rbtn rbtn--run" disabled={phase === 'draft'} title={phase === 'draft' ? 'Approve the text first' : undefined} onClick={runNow}>
          Run now
        </button>
        <button type="button" tabIndex={-1} className="rbtn rbtn--quiet" data-on={scheduled || undefined} onClick={() => (setManual(true), setScheduled((s) => !s))}>
          {scheduled ? 'Scheduled · every Monday 9am' : 'Schedule it…'}
        </button>

        <ol className="runlist" data-on={phase === 'running' || undefined}>
          {RUN_STEPS.map((s, k) => (
            <li key={s} data-state={k < n ? 'done' : k === n ? 'now' : 'wait'} data-ask={k === 3 || undefined}>
              {s}
              {k === 3 && k <= n && <em>asks first</em>}
            </li>
          ))}
        </ol>
        <button type="button" tabIndex={-1} className="rside__replay" onClick={replayDemo}>Replay</button>
      </div>

      <span className="stage__klip" style={{ left: '91%', top: '86%' }}>
        <Klip look="ember" size={64} gaze={false} costume="laptop" hair="middle-perm" />
      </span>
    </>
  )
}
