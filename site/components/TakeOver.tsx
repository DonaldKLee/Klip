'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { Ghost } from './Ghost'

const NOTE = 'Cabin weekend: two lanterns, 30 ft of rope, the carving kit, marshmallows. Ask Ashley about the cooler and tell Gregory we leave at 4.'

type Mode = 'ready' | 'typing' | 'stopped' | 'done'

/**
 * The kill switch, for real: Cinder types a note, and moving the mouse over it (or pressing
 * a key, or tapping) makes it let go, the same rule as the app. Nothing leaves the page.
 */
export function TakeOver() {
  const [text, setText] = useState('')
  const [mode, setMode] = useState<Mode>('ready')
  const box = useRef<HTMLDivElement>(null)
  const modeRef = useRef<Mode>('ready')
  const moved = useRef(0)

  const go = useCallback((m: Mode) => {
    modeRef.current = m
    setMode(m)
  }, [])

  // Start typing once the note scrolls into view.
  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting && modeRef.current === 'ready') go('typing')
      },
      { threshold: 0.6 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [go])

  useEffect(() => {
    if (mode !== 'typing') return
    const id = setInterval(() => {
      setText((t) => {
        if (t.length >= NOTE.length) {
          clearInterval(id)
          go('done')
          return t
        }
        return NOTE.slice(0, t.length + 1)
      })
    }, 52)
    return () => clearInterval(id)
  }, [mode, go])

  const stop = () => {
    if (modeRef.current === 'typing') go('stopped')
  }

  // Real pointer movement only: scrolling under a still mouse doesn't count.
  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    moved.current += Math.abs(e.movementX) + Math.abs(e.movementY)
    if (moved.current > 6) {
      moved.current = 0
      stop()
    }
  }

  const resume = () => {
    if (text.length >= NOTE.length) setText('')
    go('typing')
  }

  const say =
    mode === 'stopped' ? 'You moved, so I let go. It’s all yours.' : mode === 'done' ? 'Done. Want me to type it again?' : mode === 'typing' ? 'Typing your packing list…' : 'Ready when you are.'

  return (
    <div className="takeover">
      <div
        ref={box}
        className="takeover__win win"
        data-mode={mode}
        tabIndex={0}
        role="group"
        aria-label="Try it: Cinder types a note. Move the mouse over it, press any key, or tap to make it stop."
        onPointerMove={onMove}
        onPointerDown={stop}
        onKeyDown={(e) => {
          if (e.key !== 'Tab') stop()
        }}
      >
        <div className="win__bar">
          <span className="win__lights" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="win__title">Notes</span>
        </div>
        <div className="takeover__note">
          <p>
            {text}
            {mode === 'typing' && <span className="caret" />}
          </p>
        </div>
        <div className="takeover__ghost">
          <span className="say">{say}</span>
          <Ghost look="ember" size={64} name="Cinder" badge={mode === 'typing' ? 'live' : mode === 'stopped' ? 'pause' : mode === 'done' ? 'check' : null} cursor={mode === 'typing'} />
        </div>
      </div>
      <div className="takeover__bar">
        <p className="takeover__hint" aria-live="polite">
          {mode === 'stopped' ? 'Stopped the moment you moved. In the app it’s the same, within a second.' : 'Move your mouse over the note while Cinder types. Or press any key, or tap.'}
        </p>
        {(mode === 'stopped' || mode === 'done') && (
          <button type="button" className="btn btn--ghost btn--s" onClick={resume}>
            {mode === 'done' ? 'Type it again' : 'Let Cinder finish'}
          </button>
        )}
      </div>
    </div>
  )
}
