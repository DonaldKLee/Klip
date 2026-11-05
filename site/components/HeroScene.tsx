'use client'

/**
 * The hero's live demo, on loop: you've copied two receipts into the expense report by
 * hand; a helper notices the copy-and-switch loop (the app's "Copying by hand" routine),
 * offers once with the app's own words, does the rest while you watch, then stops and asks
 * before submitting. The visitor
 * can answer every question; if they don't, their own cursor answers for them so the
 * story keeps going. The stage is drawn at 640 x 520 and scaled to fit.
 */

import { useCallback, useEffect, useRef, useState } from 'react'

import { Klip, type Eyes } from './Klip'
import { ApprovalCard, Cursor, Nametag, NudgeCard, StatusBadge, type Badge, type Status } from './Ui'

const W = 640
const H = 520

const RECEIPTS = [
  { file: 'cafe-receipt.pdf', merchant: 'Corner Café', amount: '12.40' },
  { file: 'taxi-1103.pdf', merchant: 'Taxi to airport', amount: '28.00' },
  { file: 'hotel-folio.pdf', merchant: 'Harbor Hotel', amount: '214.00' },
  { file: 'parking.pdf', merchant: 'Airport parking', amount: '36.00' },
]
const TOTAL = '290.40'
/** The receipts you already copied over by hand: two merchants and two amounts, four copies. */
const BY_HAND = 2

const receiptAt = (i: number) => ({ x: 150, y: 118 + i * 74 })
const rowAt = (i: number) => ({ x: 548, y: 150 + i * 52 })
const SUBMIT = { x: 566, y: 404 }
const HOME = { x: 420, y: 300 }

type Phase = 'idle' | 'nudge' | 'work' | 'ask' | 'done' | 'declined' | 'snoozed'

interface Scene {
  phase: Phase
  at: { x: number; y: number }
  status: Status
  badge: Badge | null
  eyes: Eyes
  say: string | null
  focus: number | null
  rows: { merchant: string; amount: string }[]
  typing: number | null
  submitted: boolean
  you: { x: number; y: number; click: boolean } | null
  seconds: number
}

const START: Scene = {
  phase: 'idle',
  at: HOME,
  status: 'ready',
  badge: null,
  eyes: 'open',
  say: null,
  focus: null,
  rows: RECEIPTS.map((r, i) => (i < BY_HAND ? { merchant: r.merchant, amount: `$${r.amount}` } : { merchant: '', amount: '' })),
  typing: null,
  submitted: false,
  you: null,
  seconds: 60,
}

class Stopped extends Error {}

export function HeroScene() {
  const box = useRef<HTMLDivElement>(null)
  const [k, setK] = useState(1)
  const [s, setS] = useState<Scene>(START)
  const answer = useRef<((i: number) => void) | null>(null)
  const touched = useRef(false)
  const visible = useRef(true)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setK(Math.min(1, e.contentRect.width / W)))
    ro.observe(el)
    const io = new IntersectionObserver(([e]) => (visible.current = e.isIntersecting), { threshold: 0.2 })
    io.observe(el)
    return () => {
      ro.disconnect()
      io.disconnect()
    }
  }, [])

  const choose = useCallback((i: number) => {
    answer.current?.(i)
  }, [])

  useEffect(() => {
    let stopped = false
    const set = (p: Partial<Scene>) => setS((v) => ({ ...v, ...p }))
    const wait = async (ms: number) => {
      const end = Date.now() + ms
      while (Date.now() < end || !visible.current) {
        if (stopped) throw new Stopped()
        await new Promise((r) => setTimeout(r, Math.min(80, Math.max(0, end - Date.now()) || 80)))
      }
      if (stopped) throw new Stopped()
    }
    /** Waits for the visitor's answer; after `auto` ms their cursor gives the default one. */
    const locate = (sel: string) => {
      const stage = box.current?.firstElementChild as HTMLElement | null
      const el = stage?.querySelector(sel)
      if (!stage || !el) return { x: W / 2, y: H / 2 }
      const a = stage.getBoundingClientRect()
      const b = el.getBoundingClientRect()
      const scale = a.width / W
      return { x: (b.left + b.width / 2 - a.left) / scale - 4, y: (b.top + b.height / 2 - a.top) / scale - 3 }
    }
    const ask = (sel: string, auto: number, fallback: number, tick?: () => void) =>
      new Promise<number>((resolve) => {
        let done = false
        const finish = (i: number) => {
          if (done) return
          done = true
          answer.current = null
          clearInterval(t)
          resolve(i)
        }
        answer.current = finish
        const t0 = Date.now()
        let moved = false
        const t = setInterval(() => {
          if (stopped) return finish(-1)
          if (!visible.current) return
          tick?.()
          const el = Date.now() - t0
          if (touched.current) return
          if (!moved && el > auto - 1400) {
            moved = true
            set({ you: { ...locate(sel), click: false } })
          }
          if (el > auto) {
            set({ you: { ...locate(sel), click: true } })
            setTimeout(() => finish(fallback), 260)
          }
        }, 100)
      })

    const typeInto = async (row: number, field: 'merchant' | 'amount', text: string) => {
      for (let n = 1; n <= text.length; n++) {
        setS((v) => ({ ...v, rows: v.rows.map((r, i) => (i === row ? { ...r, [field]: text.slice(0, n) } : r)) }))
        await wait(field === 'amount' ? 90 : 38)
      }
    }

    const run = async () => {
      for (;;) {
        touched.current = false
        setS(START)
        await wait(1800)
        set({ phase: 'nudge', eyes: 'wide', status: 'ready' })
        await wait(400)
        set({ eyes: 'open' })
        const pick = await ask('.scene__nudge .chip--primary', 6200, 0)
        if (pick === -1) return
        set({ you: null })
        if (pick !== 0) {
          set({ phase: 'snoozed', say: pick === 2 ? 'Okay. I’ll leave it.' : 'Okay. Say no twice and I’ll stop for a week.', eyes: 'happy' })
          await wait(3800)
          continue
        }
        set({ phase: 'work', say: 'On it.', eyes: 'happy' })
        await wait(900)
        for (let i = BY_HAND; i < RECEIPTS.length; i++) {
          set({ say: null, eyes: 'open', status: 'looking', badge: 'look', at: receiptAt(i), focus: i })
          await wait(1300)
          set({ status: 'typing', badge: 'live', at: rowAt(i), typing: i })
          await wait(900)
          await typeInto(i, 'merchant', RECEIPTS[i].merchant)
          await typeInto(i, 'amount', `$${RECEIPTS[i].amount}`)
          set({ typing: null })
          await wait(300)
        }
        set({ focus: null })
        await wait(500)
        set({ phase: 'ask', status: 'asking', badge: 'ask', at: SUBMIT, eyes: 'wide', seconds: 60 })
        let left = 60
        let last = Date.now()
        const decision = await ask('.scene__ask .chip--primary', 6400, 0, () => {
          if (Date.now() - last >= 1000) {
            last = Date.now()
            left = Math.max(0, left - 1)
            set({ seconds: left })
          }
        })
        if (decision === -1) return
        set({ you: null })
        if (decision === 0) {
          set({ phase: 'done', submitted: true, status: 'done', badge: 'done', eyes: 'happy', at: HOME, say: `Done. Added the other 2 and submitted $${TOTAL}.` })
        } else {
          set({ phase: 'declined', status: 'stopped', badge: 'stop', eyes: 'open', at: HOME, say: 'Okay, not submitted. It’s all still in the form.' })
        }
        await wait(4600)
      }
    }
    run().catch((e) => {
      if (!(e instanceof Stopped)) throw e
    })
    return () => {
      stopped = true
      answer.current?.(-1)
    }
  }, [])

  return (
    <div className="scene" ref={box} style={{ height: H * k }} onPointerEnter={() => (touched.current = true)} onFocusCapture={() => (touched.current = true)}>
      <div className="scene__stage" style={{ width: W, height: H, transform: `scale(${k})` }}>
        <div className="mac">
          <div className="mac__bar">
            <span className="mac__lights" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="mac__title">Expense report · November</span>
          </div>
          <div className="mac__body">
            <div className="mac__side">
              <p className="mac__heading">Receipts</p>
              <ul className="receipts">
                {RECEIPTS.map((r, i) => (
                  <li key={r.file} className="receipt" data-focus={s.focus === i || undefined}>
                    <span className="receipt__icon" aria-hidden="true">PDF</span>
                    <span>
                      <span className="receipt__file">{r.file}</span>
                      <span className="receipt__amount">${r.amount}</span>
                    </span>
                    {s.focus === i && <span className="select-box" data-label="Wisp" />}
                  </li>
                ))}
              </ul>
            </div>
            <div className="mac__main">
              <p className="mac__heading">Expense report</p>
              <div className="form">
                <div className="form__head">
                  <span>Merchant</span>
                  <span>Amount</span>
                </div>
                {s.rows.map((r, i) => (
                  <div key={i} className="form__row" data-typing={s.typing === i || undefined}>
                    <span className="field">{r.merchant}</span>
                    <span className="field field--num">
                      {r.amount}
                      {s.typing === i && <i className="caret" />}
                    </span>
                  </div>
                ))}
                <div className="form__total">
                  <span>Total</span>
                  <strong>${s.rows.reduce((sum, r) => sum + (Number(r.amount.replace(/[^0-9.]/g, '')) || 0), 0).toFixed(2)}</strong>
                </div>
              </div>
              <span className="submit" data-done={s.submitted || undefined}>
                {s.submitted ? 'Submitted' : 'Submit'}
              </span>
            </div>
          </div>
        </div>

        {/* A second helper, chatting with you in its own window, and a third having a nap. */}
        <div className="actor actor--static" style={{ left: 490, top: -40 }}>
          <Nametag name="Cinder" agent="codex" status="chatting" look="ember" />
          <Klip look="ember" size={64} wave costume="witch-hat" flip />
        </div>
        <div className="actor actor--static" style={{ left: 14, top: 418 }}>
          <Nametag name="Mallow" status="napping" look="rose" />
          <Klip look="rose" size={58} eyes="asleep" mark="sleep" hair="curly-bob" gaze={false} />
        </div>

        <div className="actor actor--wisp" style={{ translate: `${s.at.x}px ${s.at.y}px` }} data-phase={s.phase}>
          {(s.status === 'typing' || s.status === 'looking') && <Cursor look="frost" className="actor__cursor" />}
          <div className="actor__body">
            <Nametag name="Wisp" agent="claude" status={s.status} look="frost" />
            <span className="actor__klip">
              <Klip look="frost" size={76} eyes={s.eyes} costume="headphones" />
              {s.badge && <StatusBadge kind={s.badge} />}
            </span>
            {s.say && (
              <p className="say" key={s.say}>
                {s.say}
              </p>
            )}
          </div>
          {s.phase === 'nudge' && (
            <NudgeCard className="scene__nudge" choices={['Do the rest', 'Not now']} onChoose={choose} onDismiss={() => choose(2)} timer={6200}>
              You’ve copied from Preview into Safari 4 times. Want me to do the rest?
            </NudgeCard>
          )}
          {s.phase === 'ask' && (
            <ApprovalCard className="scene__ask" title="Submit the expense report?" reason={`Sends $${TOTAL} to your manager. Submitting always asks first.`} seconds={s.seconds} onAllow={() => choose(0)} onDeny={() => choose(1)} />
          )}
        </div>

        {s.you && <Cursor look="you" label="You" className="you" style={{ translate: `${s.you.x}px ${s.you.y}px` }} click={s.you.click} />}
      </div>
      <p className="sr-only" aria-live="polite">
        {s.phase === 'nudge' && 'Wisp offers: You’ve copied from Preview into Safari 4 times. Want me to do the rest?'}
        {s.phase === 'ask' && `Wisp asks: Submit the expense report? Sends $${TOTAL} to your manager.`}
        {s.phase === 'done' && `Wisp: Done. Added the other 2 and submitted $${TOTAL}.`}
      </p>
    </div>
  )
}
