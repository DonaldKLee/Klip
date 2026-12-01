'use client'

/**
 * Use cases from the trailer (docs/25-video-script.md): stuck on homework, a job
 * application, private work on a local model, and a crew. Each is a still of what the
 * app does, drawn with its own UI pieces. Names, fields and files are made up.
 */

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { Klip } from './Klip'
import { ApprovalCard, Nametag, NudgeCard } from './Ui'
import { LOOKS, type LookId } from '@/lib/site'

type CaseId = 'homework' | 'apply' | 'private' | 'crew'

const CASES: { id: CaseId; look: LookId; tab: string; title: string; text: string }[] = [
  { id: 'homework', look: 'frost', tab: 'Stuck on homework', title: 'Shows you how. Never the answer.', text: 'It notices you stopped, offers once, then marks each step on your screen.' },
  { id: 'apply', look: 'moss', tab: 'Job applications', title: 'Fills the form. Asks before Submit.', text: 'It types what it knows about you and leaves the rest blank instead of guessing.' },
  { id: 'private', look: 'dusk', tab: 'Private work', title: 'Nothing leaves your Mac.', text: 'Point a Klip at a model on your own computer. No paid plan needed.' },
  { id: 'crew', look: 'ember', tab: 'A busy day', title: 'A whole crew, at once.', text: 'One Klip leads and hands out the work. Only one uses the mouse at a time.' },
]

const AUTO_MS = 7000

export function UseCases() {
  const [id, setId] = useState<CaseId>('homework')
  const [auto, setAuto] = useState(true)
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const c = CASES.find((x) => x.id === id)!

  useEffect(() => {
    if (!auto || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setTimeout(() => setId((v) => CASES[(CASES.findIndex((x) => x.id === v) + 1) % CASES.length].id), AUTO_MS)
    return () => clearTimeout(t)
  }, [id, auto])

  const pick = (next: CaseId) => {
    setAuto(false)
    setId(next)
  }

  const onKey = (e: React.KeyboardEvent) => {
    const i = CASES.findIndex((x) => x.id === id)
    const n = e.key === 'ArrowRight' ? (i + 1) % CASES.length : e.key === 'ArrowLeft' ? (i + CASES.length - 1) % CASES.length : -1
    if (n < 0) return
    e.preventDefault()
    pick(CASES[n].id)
    refs.current[CASES[n].id]?.focus()
  }

  return (
    <div className="cases" style={{ '--look': LOOKS[c.look].body } as CSSProperties} onPointerEnter={() => setAuto(false)}>
      <div className="cases__tabs" role="tablist" aria-label="Use cases" onKeyDown={onKey}>
        {CASES.map((x) => (
          <button
            key={x.id}
            ref={(el) => {
              refs.current[x.id] = el
            }}
            type="button"
            role="tab"
            id={`case-tab-${x.id}`}
            aria-selected={id === x.id}
            aria-controls="case-panel"
            tabIndex={id === x.id ? 0 : -1}
            className="cases__tab"
            style={{ '--c': LOOKS[x.look].body } as CSSProperties}
            onClick={() => pick(x.id)}
          >
            <span className="cases__dot" aria-hidden="true" />
            {x.tab}
            {id === x.id && auto && <span className="cases__timer" style={{ animationDuration: `${AUTO_MS}ms` }} aria-hidden="true" />}
          </button>
        ))}
      </div>
      <div className="cases__panel" role="tabpanel" id="case-panel" aria-labelledby={`case-tab-${id}`}>
        <div className="cases__copy" key={`copy-${id}`}>
          <h3 className="h2 cases__title">{c.title}</h3>
          <p className="lead">{c.text}</p>
        </div>
        <div className="cases__stage" aria-hidden="true" key={`stage-${id}`}>
          {id === 'homework' && <Homework />}
          {id === 'apply' && <Apply />}
          {id === 'private' && <Private />}
          {id === 'crew' && <Crew />}
        </div>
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

function Homework() {
  return (
    <>
      <Win title="Algebra · Problem 4">
        <p className="hw__q">2x + 6 = 14</p>
        <ol className="hw__steps">
          <li style={{ '--d': '0.5s' } as CSSProperties}>
            <b>1</b>Take 6 from both sides
          </li>
          <li style={{ '--d': '1.1s' } as CSSProperties}>
            <b>2</b>Then split what’s left in half
          </li>
        </ol>
        <p className="hw__a">
          x = <span className="hw__blank">?</span>
          <span className="hw__note">Your turn</span>
        </p>
      </Win>
      <div className="cases__klip cases__klip--peek">
        <NudgeCard className="cases__nudge" choices={['Show me', 'Not now']}>
          You seem stuck on this one. Want me to show you how?
        </NudgeCard>
        <Klip look="frost" size={84} gaze={false} eyes="wide" />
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

function Apply() {
  return (
    <>
      <Win title="Apply · Product Designer">
        <div className="ap__fields">
          {FIELDS.map((f, i) => (
            <div key={f.label} className="ap__field" style={{ '--d': `${0.2 + i * 0.35}s` } as CSSProperties}>
              <span>{f.label}</span>
              {f.value ? <b>{f.value}</b> : <b className="ap__empty">Left blank for you</b>}
            </div>
          ))}
        </div>
      </Win>
      <div className="cases__klip cases__klip--ask">
        <ApprovalCard className="cases__approval" title="Submit application?" reason="Submitting always asks first." seconds={60} />
        <span className="cases__who">
          <Nametag name="Bramble" status="asking" look="moss" />
          <Klip look="moss" size={72} gaze={false} costume="scarf" />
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
