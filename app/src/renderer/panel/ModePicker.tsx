/**
 * Approval mode menu in the composer. Keyboard: arrow keys open and move, 1 to 3 pick
 * directly, Escape closes. Only the user can change the mode; the agent has no way to
 * reach this.
 */

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { APPROVAL_MODES, type ApprovalMode } from '@shared/policy'
import { BoltIcon, CheckIcon, ChevronIcon, ShieldCheckIcon, ShieldIcon } from '../shared/icons'

const ICONS: Record<ApprovalMode, () => React.JSX.Element> = {
  ask_every: ShieldCheckIcon,
  ask_risky: ShieldIcon,
  run_free: BoltIcon,
}

export function ModeIcon({ mode }: { mode: ApprovalMode }) {
  const Icon = ICONS[mode]
  return <Icon />
}

export function ModePicker({ mode }: { mode: ApprovalMode }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const items = useRef<Array<HTMLButtonElement | null>>([])
  const current = APPROVAL_MODES.find((m) => m.id === mode) ?? APPROVAL_MODES[1]!

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open])

  useEffect(() => {
    if (open) items.current[active]?.focus()
  }, [open, active])

  const show = () => {
    setActive(Math.max(0, APPROVAL_MODES.findIndex((m) => m.id === mode)))
    setOpen(true)
  }

  const pick = (id: ApprovalMode) => {
    setOpen(false)
    trigger.current?.focus()
    if (id !== mode) void window.kirogo.setApprovalMode(id)
  }

  const onMenuKey = (e: KeyboardEvent) => {
    const n = APPROVAL_MODES.length
    if (e.key === 'ArrowDown') setActive((i) => (i + 1) % n)
    else if (e.key === 'ArrowUp') setActive((i) => (i - 1 + n) % n)
    else if (e.key === 'Home') setActive(0)
    else if (e.key === 'End') setActive(n - 1)
    else if (e.key === 'Escape' || e.key === 'Tab') {
      setOpen(false)
      if (e.key === 'Escape') trigger.current?.focus()
      return
    } else if (/^[1-9]$/.test(e.key) && Number(e.key) <= n) pick(APPROVAL_MODES[Number(e.key) - 1]!.id)
    else return
    e.preventDefault()
  }

  return (
    <div ref={root} className="mode">
      <button
        ref={trigger}
        type="button"
        className="mode__trigger"
        data-mode={mode}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Approvals: ${current.name}. Change`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            show()
          }
        }}
      >
        <ModeIcon mode={mode} />
        <span>{current.name}</span>
        <ChevronIcon />
      </button>

      {open && (
        <div className="mode__menu" role="menu" aria-label="Approvals" onKeyDown={onMenuKey}>
          <p className="mode__heading" aria-hidden="true">
            Approvals
          </p>
          {APPROVAL_MODES.map((m, i) => (
            <button
              key={m.id}
              ref={(el) => {
                items.current[i] = el
              }}
              type="button"
              role="menuitemradio"
              aria-checked={m.id === mode}
              tabIndex={i === active ? 0 : -1}
              className="mode__item"
              data-mode={m.id}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(m.id)}
            >
              <span className="mode__icon">
                <ModeIcon mode={m.id} />
              </span>
              <span className="mode__text">
                <span className="mode__name">{m.name}</span>
                <span className="mode__help">{m.help}</span>
              </span>
              <span className="mode__end">{m.id === mode ? <CheckIcon /> : <kbd className="mode__key">{i + 1}</kbd>}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
