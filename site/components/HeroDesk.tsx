'use client'

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import type { Badge } from '@/lib/site'
import { CursorIcon, Ghost } from './Ghost'

/** The demo is drawn at this size and scaled to fit, so every ghost target stays put. */
const W = 880
const H = 580

type Actor = { px: number; py: number; badge: Badge | null; say: string | null; holding: boolean }
type Fields = { merchant: string; date: string; amount: string; category: string }
type FieldId = keyof Fields
type Spot = FieldId | 'submit' | 'total' | null

type Scene = {
  wisp: Actor
  bramble: Actor
  fields: Fields
  focus: Spot
  approval: 'open' | 'allow' | 'deny' | null
  submitted: boolean
  pdf: 'desk' | 'carried' | 'folder'
  user: { x: number; y: number; shown: boolean; down: boolean }
  status: string
}

const WISP_HOME = { px: 846, py: 556 }
const BRAMBLE_HOME = { px: 660, py: 566 }

const fresh = (): Scene => ({
  wisp: { ...WISP_HOME, badge: null, say: null, holding: false },
  bramble: { ...BRAMBLE_HOME, badge: null, say: null, holding: false },
  fields: { merchant: '', date: '', amount: '', category: '' },
  focus: null,
  approval: null,
  submitted: false,
  pdf: 'desk',
  user: { x: 940, y: 640, shown: false, down: false },
  status: 'Wisp has a task: copy the receipt into the expense form.',
})

class Cancelled extends Error {}

/**
 * A replay of Klip's sample task on a pretend desktop: Wisp reads a receipt, types it
 * into an expense form, asks before pressing Submit, and Bramble files the PDF. Nothing
 * here touches the visitor's computer; the receipt and form are made up.
 */
export function HeroDesk() {
  const [scene, setScene] = useState<Scene>(fresh)
  const [scale, setScale] = useState(1)
  const [paused, setPaused] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const gen = useRef(0)
  const pausedRef = useRef(false)
  const visible = useRef(true)
  const answer = useRef<((c: 'allow' | 'deny') => void) | null>(null)
  const scaleRef = useRef(1)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const s = Math.min(1, el.clientWidth / W)
      scaleRef.current = s
      setScale(s)
    })
    ro.observe(el)
    const io = new IntersectionObserver(([e]) => (visible.current = !!e?.isIntersecting), { threshold: 0.1 })
    io.observe(el)
    return () => {
      ro.disconnect()
      io.disconnect()
    }
  }, [])

  useEffect(() => {
    const my = ++gen.current

    const wait = async (ms: number) => {
      let left = ms
      while (left > 0) {
        if (gen.current !== my) throw new Cancelled()
        const step = Math.min(left, 80)
        await new Promise((r) => setTimeout(r, step))
        if (!pausedRef.current && visible.current && !document.hidden) left -= step
      }
      if (gen.current !== my) throw new Cancelled()
    }

    /** A target's position on the stage, from the element marked data-t. */
    const at = (id: string) => {
      const s = stage.current?.getBoundingClientRect()
      const t = stage.current?.querySelector<HTMLElement>(`[data-t="${id}"]`)
      if (!s || !t) return { px: W / 2, py: H / 2 }
      const r = t.getBoundingClientRect()
      const fx = Number(t.dataset.fx ?? 0.18)
      const k = scaleRef.current || 1
      return { px: (r.left - s.left + r.width * fx) / k, py: (r.top - s.top + r.height / 2) / k }
    }

    const set = (fn: (s: Scene) => Partial<Scene>) => setScene((s) => ({ ...s, ...fn(s) }))
    const wisp = (a: Partial<Actor>) => set((s) => ({ wisp: { ...s.wisp, ...a } }))
    const bramble = (a: Partial<Actor>) => set((s) => ({ bramble: { ...s.bramble, ...a } }))
    const status = (text: string) => set(() => ({ status: text }))

    const ask = () =>
      new Promise<'allow' | 'deny'>((resolve) => {
        let done = false
        const finish = (c: 'allow' | 'deny') => {
          if (done) return
          done = true
          answer.current = null
          resolve(c)
        }
        answer.current = finish
        // If the visitor doesn't answer, a pretend user does, so the replay keeps going.
        void (async () => {
          try {
            await wait(4200)
            if (done) return
            const a = at('allow')
            set(() => ({ user: { x: 930, y: 620, shown: true, down: false } }))
            await wait(60)
            set(() => ({ user: { x: a.px + 6, y: a.py + 4, shown: true, down: false } }))
            await wait(1100)
            if (done) return
            set((s) => ({ user: { ...s.user, down: true } }))
            await wait(220)
            finish('allow')
          } catch {
            finish('deny')
          }
        })()
      })

    async function play() {
      setScene(fresh())
      await wait(1200)

      const total = at('total')
      wisp({ ...total, badge: 'dot-cyan', say: 'Reading the receipt. The total is $48.20.' })
      set(() => ({ focus: 'total' }))
      status('Wisp is looking at the receipt.')
      await wait(2800)

      const typing: [FieldId, string, string][] = [
        ['merchant', 'Hollow Lane Hardware', 'Typing the store name.'],
        ['date', 'Oct 31, 2026', 'Now the date.'],
        ['amount', '48.20', 'And the total.'],
      ]
      for (const [id, text, line] of typing) {
        wisp({ ...at(id), badge: 'live', say: line, holding: true })
        set(() => ({ focus: id }))
        status('Wisp has the mouse and keyboard.')
        await wait(1000)
        for (let i = 1; i <= text.length; i++) {
          set((s) => ({ fields: { ...s.fields, [id]: text.slice(0, i) } }))
          await wait(48)
        }
        await wait(420)
      }
      wisp({ ...at('category'), say: 'Category: Supplies.' })
      set(() => ({ focus: 'category' }))
      await wait(1000)
      set((s) => ({ fields: { ...s.fields, category: 'Supplies' } }))
      await wait(800)

      wisp({ ...at('submit'), badge: 'dot-violet', say: 'Submit is an important step, so I’m asking first.', holding: false })
      set(() => ({ focus: 'submit', approval: 'open' }))
      status('Wisp needs your OK.')
      const choice = await ask()
      set((s) => ({ approval: choice, user: { ...s.user, shown: false, down: false } }))

      if (choice === 'allow') {
        wisp({ badge: 'live', say: null, holding: true })
        await wait(600)
        set(() => ({ submitted: true, focus: null }))
        wisp({ badge: 'check', say: 'Submitted. Bramble, can you file the PDF?', holding: false })
        status('Expense submitted.')
      } else {
        set(() => ({ focus: null }))
        wisp({ badge: 'check', say: 'OK, I didn’t press Submit. Bramble, file the PDF?', holding: false })
        status('Not submitted. You said no.')
      }
      await wait(2200)
      set(() => ({ approval: null }))

      bramble({ say: 'On it.' })
      wisp({ ...WISP_HOME, say: null, badge: null })
      await wait(1200)
      bramble({ ...at('pdf'), badge: 'live', say: 'My turn with the mouse.', holding: true })
      status('Bramble has the mouse now. Only one ghost uses it at a time.')
      await wait(1500)
      set(() => ({ pdf: 'carried' }))
      bramble({ ...at('folder'), say: null })
      await wait(1500)
      set(() => ({ pdf: 'folder' }))
      bramble({ badge: 'check', say: 'Filed in Receipts.', holding: false })
      status('Done. Receipt copied and filed.')
      await wait(2600)
      bramble({ ...BRAMBLE_HOME, say: null, badge: null })
      await wait(2200)
    }

    void (async () => {
      try {
        for (;;) await play()
      } catch (e) {
        if (!(e instanceof Cancelled)) throw e
      }
    })()

    return () => {
      gen.current++
      answer.current?.('deny')
    }
  }, [])

  const togglePause = () => {
    pausedRef.current = !pausedRef.current
    setPaused(pausedRef.current)
  }

  const s = scene
  const carriedPdf: CSSProperties | undefined = s.pdf === 'carried' ? { transform: `translate(${s.bramble.px - 30}px, ${s.bramble.py - 26}px)` } : undefined

  return (
    <figure className="desk" data-paused={paused ? '' : undefined}>
      <div className="desk__frame" ref={wrap} style={{ height: H * scale }}>
        <div className="desk__stage" ref={stage} style={{ width: W, height: H, transform: `scale(${scale})` }}>
          <Window title="Receipt-1031.pdf" style={{ left: 8, top: 44, width: 308, height: 416 }}>
            <div className="receipt">
              <p className="receipt__store">Hollow Lane Hardware</p>
              <p className="receipt__meta">14 Hollow Lane · Oct 31, 2026 · 7:12 PM</p>
              <dl className="receipt__rows">
                <Row k="Lanterns × 2" v="18.00" />
                <Row k="Rope, 30 ft" v="12.50" />
                <Row k="Carving kit" v="14.25" />
                <Row k="Subtotal" v="44.75" quiet />
                <Row k="Tax" v="3.45" quiet />
              </dl>
              <div className="receipt__total" data-t="total" data-fx="0.86" data-on={s.focus === 'total' ? '' : undefined}>
                <span>Total</span>
                <span>$48.20</span>
              </div>
              <p className="receipt__thanks">Thanks for shopping local.</p>
            </div>
          </Window>

          <Window title="New expense" url="expenses" style={{ left: 340, top: 4, width: 532, height: 468 }}>
            <div className="xform">
              <p className="xform__title">New expense</p>
              <Field id="merchant" label="Merchant" value={s.fields.merchant} on={s.focus === 'merchant'} />
              <div className="xform__pair">
                <Field id="date" label="Date" value={s.fields.date} on={s.focus === 'date'} />
                <Field id="amount" label="Amount" value={s.fields.amount} on={s.focus === 'amount'} prefix="$" />
              </div>
              <Field id="category" label="Category" value={s.fields.category} on={s.focus === 'category'} select />
              <div className="xform__actions">
                <span className={`xform__submit${s.submitted ? ' is-done' : ''}`} data-t="submit" data-fx="0.3" data-on={s.focus === 'submit' ? '' : undefined}>
                  {s.submitted ? 'Submitted' : 'Submit'}
                </span>
              </div>
            </div>
          </Window>

          {s.approval && (
            <div className="approval approval--mini" role="group" aria-label="Approval request">
              <div className="approval__head">
                <Ghost look="frost" size={30} />
                <p>
                  <strong>Wisp</strong> wants to click <strong>Submit</strong>
                  <span>Expenses · Safari</span>
                </p>
              </div>
              {s.approval === 'open' ? (
                <div className="approval__actions">
                  <button type="button" className="btn btn--quiet btn--s" onClick={() => answer.current?.('deny')}>
                    Don’t
                  </button>
                  <button type="button" className="btn btn--allow btn--s" data-t="allow" data-fx="0.5" onClick={() => answer.current?.('allow')}>
                    Allow
                  </button>
                </div>
              ) : (
                <p className="approval__result">{s.approval === 'allow' ? 'Allowed' : 'Declined'}</p>
              )}
            </div>
          )}

          <DeskIcon kind="pdf" label="Receipt-1031.pdf" t="pdf" style={{ left: 40, top: 486 }} hidden={s.pdf !== 'desk'} />
          <DeskIcon kind="folder" label={s.pdf === 'folder' ? 'Receipts · 1 new' : 'Receipts'} t="folder" style={{ left: 470, top: 486 }} />
          {s.pdf === 'carried' && (
            <span className="desk__carried" style={carriedPdf} aria-hidden="true">
              <PdfGlyph />
            </span>
          )}

          <DeskGhost a={s.wisp} look="frost" name="Wisp" />
          <DeskGhost a={s.bramble} look="moss" name="Bramble" />

          {s.user.shown && (
            <span className="desk__user" data-down={s.user.down ? '' : undefined} style={{ transform: `translate(${s.user.x}px, ${s.user.y}px)` }} aria-hidden="true">
              <CursorIcon className="desk__user-cursor" />
            </span>
          )}
        </div>
      </div>
      <figcaption className="desk__caption">
        <span className="desk__status">
          {s.wisp.say ? <><strong>Wisp:</strong> {s.wisp.say}</> : s.bramble.say ? <><strong>Bramble:</strong> {s.bramble.say}</> : s.status}
        </span>
        <button type="button" className="btn btn--ghost btn--s" onClick={togglePause} aria-pressed={paused}>
          {paused ? <PlayIcon /> : <PauseIcon />}
          {paused ? 'Play' : 'Pause'}
        </button>
      </figcaption>
    </figure>
  )
}

function DeskGhost({ a, look, name }: { a: Actor; look: 'frost' | 'moss'; name: string }) {
  return (
    <>
      <span className="desk__actor" style={{ transform: `translate(${a.px - 80}px, ${a.py - 84}px)` }}>
        {a.say && <span className={a.px > 560 ? 'say say--end' : 'say'}>{a.say}</span>}
        <Ghost look={look} size={60} badge={a.badge} name={name} cursor={a.holding} />
      </span>
      {a.holding && (
        <span className="desk__pointer" style={{ transform: `translate(${a.px}px, ${a.py}px)` }} aria-hidden="true">
          <CursorIcon className="desk__pointer-cursor" />
        </span>
      )}
    </>
  )
}

function Window({ title, url, style, children }: { title: string; url?: string; style: CSSProperties; children: ReactNode }) {
  return (
    <div className="win" style={style}>
      <div className="win__bar">
        <span className="win__lights" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        {url ? <span className="win__url">{url}</span> : <span className="win__title">{title}</span>}
      </div>
      <div className="win__body">{children}</div>
    </div>
  )
}

function Row({ k, v, quiet }: { k: string; v: string; quiet?: boolean }) {
  return (
    <div className={quiet ? 'receipt__row is-quiet' : 'receipt__row'}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  )
}

function Field({ id, label, value, on, prefix, select }: { id: FieldId; label: string; value: string; on: boolean; prefix?: string; select?: boolean }) {
  return (
    <div className="xfield">
      <span className="xfield__label">{label}</span>
      <span className="xfield__box" data-t={id} data-on={on ? '' : undefined}>
        {prefix && value && <span className="xfield__prefix">{prefix}</span>}
        <span>{value}</span>
        {on && !select && <span className="caret" />}
        {select && <ChevronIcon />}
      </span>
    </div>
  )
}

function DeskIcon({ kind, label, t, style, hidden }: { kind: 'pdf' | 'folder'; label: string; t: string; style: CSSProperties; hidden?: boolean }) {
  return (
    <span className="desk__icon" data-t={t} data-fx="0.5" style={{ ...style, visibility: hidden ? 'hidden' : undefined }}>
      {kind === 'pdf' ? <PdfGlyph /> : <FolderGlyph />}
      <span>{label}</span>
    </span>
  )
}

function PdfGlyph() {
  return (
    <svg viewBox="0 0 40 48" width="40" height="48" aria-hidden="true">
      <path d="M6 2h20l10 10v32a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="#f6f2fb" />
      <path d="M26 2v8a2 2 0 0 0 2 2h8" fill="#d9d1ea" />
      <rect x="8" y="28" width="24" height="11" rx="3" fill="#f26d6d" />
      <text x="20" y="36.5" textAnchor="middle" fontSize="8" fontWeight="700" fill="#fff" fontFamily="inherit">
        PDF
      </text>
    </svg>
  )
}

function FolderGlyph() {
  return (
    <svg viewBox="0 0 52 42" width="52" height="42" aria-hidden="true">
      <path d="M3 6a3 3 0 0 1 3-3h13l4 5h23a3 3 0 0 1 3 3v3H3z" fill="#5fb9e8" />
      <rect x="3" y="11" width="46" height="28" rx="3" fill="#7ed5fc" />
    </svg>
  )
}

function ChevronIcon() {
  return (
    <svg className="xfield__chev" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      <path d="M3 4.5 6 7.5l3-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d="M5.5 3.5v9M10.5 3.5v9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d="M5 3.2v9.6L12.5 8z" fill="currentColor" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  )
}
