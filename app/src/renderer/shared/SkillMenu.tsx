/**
 * The "/" skills menu, for the chat composer and the quick bar (shared/skill-menu.ts).
 * "/" at the start of a message lists the agent's skills; typing filters them. Up and Down
 * move, Return or Tab picks, Esc closes just the menu, and the mouse works too. Focus stays
 * in the text box the whole time: the rows are a listbox it points at with
 * aria-activedescendant.
 */

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject, type SyntheticEvent } from 'react'
import type { AppSnapshot, SessionView } from '@shared/ipc'
import { UI_NAMES } from '@shared/ui-names'
import { applySkillPick, moveActive, skillMenu } from '@shared/skill-menu'
import type { SkillInfo } from '@shared/skills'
import { agentOf } from './agent'

/** The skills "/" can call for this helper: its agent CLI's, and none while Use my skills is off. */
export function skillsFor(snap: AppSnapshot, session: SessionView | null): { on: boolean; skills: SkillInfo[] } {
  const agent = session ? agentOf(snap, session) : null
  return { on: snap.skills.on, skills: snap.skills.on && agent ? (snap.skills.byAgent[agent] ?? []) : [] }
}

interface Options {
  /** Unique per window; the listbox and option ids hang off it. */
  id: string
  text: string
  setText: (text: string) => void
  inputRef: RefObject<HTMLTextAreaElement | null>
  skills: readonly SkillInfo[]
  /** Skills are on in Settings → Agent. */
  on: boolean
  /** Off while dictating, or in a mode that doesn't use skills. */
  enabled: boolean
  /** Saved actions to list after the skills: picking one runs it instead of putting text in the box. */
  actions?: readonly { id: string; name: string; line: string }[]
  onAction?: (id: string) => void
}

/** A row in the menu: one of the agent's skills, or one of the user's saved actions. */
type Row = { kind: 'skill'; skill: SkillInfo } | { kind: 'action'; id: string; name: string; line: string }

/** Actions whose name or line has the query in it, names that start with it first. */
function rankActions(query: string, actions: readonly { id: string; name: string; line: string }[]) {
  const q = query.toLowerCase()
  const starts = actions.filter((a) => a.name.toLowerCase().startsWith(q))
  const rest = actions.filter((a) => !starts.includes(a) && (a.name.toLowerCase().includes(q) || a.line.toLowerCase().includes(q)))
  return [...starts, ...rest]
}

export interface SkillMenuHook {
  /** The menu is showing. */
  open: boolean
  /** Spread onto the textarea. */
  inputProps: {
    'aria-autocomplete': 'list'
    'aria-haspopup': 'listbox'
    'aria-controls': string | undefined
    'aria-activedescendant': string | undefined
    onSelect: (e: SyntheticEvent<HTMLTextAreaElement>) => void
    onFocus: () => void
    onBlur: () => void
  }
  /** Call first in the textarea's onKeyDown. True: the menu used the key; do nothing else with it. */
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => boolean
  /** The menu itself, or null. */
  menu: ReactNode
}

export function useSkillMenu({ id, text, setText, inputRef, skills, on, enabled, actions = [], onAction }: Options): SkillMenuHook {
  const [caret, setCaret] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const [blurred, setBlurred] = useState(false)
  const [active, setActive] = useState(0)
  const checked = useRef(false)

  // While the box shows what was typed, its own caret is the truth; after a pick, the state is.
  const el = inputRef.current
  const at = el && el.value === text ? (el.selectionStart ?? text.length) : Math.min(caret, text.length)
  const state = skillMenu(text, at, skills)
  const open = enabled && state.open && !dismissed && !blurred
  const rows: Row[] = [...state.matches.map((skill) => ({ kind: 'skill' as const, skill })), ...(onAction ? rankActions(state.query, actions).map((a) => ({ kind: 'action' as const, ...a })) : [])]
  const count = rows.length
  const current = count > 0 ? Math.min(Math.max(active, 0), count - 1) : -1
  const listId = `${id}-list`
  const optionId = (i: number) => `${id}-opt-${i}`

  // Esc holds until the "/word" is gone; a new one opens again.
  useEffect(() => {
    if (!state.open && dismissed) setDismissed(false)
  }, [state.open, dismissed])
  // A new query starts at the best match.
  useEffect(() => setActive(0), [state.query, open])
  // The list shows what is on disk now, not what was there at launch.
  useEffect(() => {
    if (!open || checked.current) return
    checked.current = true
    void window.kirogo.checkSkills()
  }, [open])
  useEffect(() => {
    if (open && current >= 0) document.getElementById(optionId(current))?.scrollIntoView({ block: 'nearest' })
    // optionId only joins the stable id with the index.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, current])

  const pick = (skill: SkillInfo) => {
    const r = applySkillPick(text, state, skill.name)
    setText(r.text)
    setCaret(r.caret)
    requestAnimationFrame(() => {
      const box = inputRef.current
      if (!box) return
      box.focus()
      box.setSelectionRange(r.caret, r.caret)
    })
  }

  const choose = (row: Row) => {
    if (row.kind === 'skill') return pick(row.skill)
    // An action runs on its own: clear the "/word" so it isn't sent as a message too.
    setText(text.slice(state.end).replace(/^[ \t]+/, ''))
    setDismissed(true)
    onAction?.(row.id)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    setBlurred(false)
    if (!open || e.nativeEvent.isComposing) return false
    const used = () => {
      e.preventDefault()
      e.stopPropagation()
      return true
    }
    if (e.key === 'Escape') {
      setDismissed(true)
      return used()
    }
    if (count === 0 || e.metaKey || e.ctrlKey || e.altKey) return false
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      setActive(moveActive(current, e.key === 'ArrowDown' ? 1 : -1, count))
      return used()
    }
    if ((e.key === 'Enter' && !e.shiftKey) || (e.key === 'Tab' && !e.shiftKey)) {
      choose(rows[current]!)
      return used()
    }
    return false
  }

  const menu = open ? (
    <div className="skillmenu">
      {count === 0 ? (
        <p className="skillmenu__empty" role="status">
          {!onAction ? (!on || skills.length === 0 ? 'No skills yet. Turn them on in Settings → General.' : 'No skills match.') : (!on || skills.length === 0) && actions.length === 0 ? `No skills or ${UI_NAMES.routines.toLowerCase()} yet. Make one in ${UI_NAMES.routines}.` : 'Nothing matches.'}
        </p>
      ) : (
        // The text box keeps focus: a press on a row must not move it there.
        <ul id={listId} className="skillmenu__list" role="listbox" aria-label={`Skills and ${UI_NAMES.routines.toLowerCase()}`} onMouseDown={(e) => e.preventDefault()}>
          {rows.map((r, i) => (
            <li
              key={r.kind === 'skill' ? `s:${r.skill.name}` : `a:${r.id}`}
              id={optionId(i)}
              className="skillmenu__opt"
              data-kind={r.kind}
              data-first-action={(r.kind === 'action' && rows[i - 1]?.kind !== 'action') || undefined}
              role="option"
              aria-selected={i === current}
              title={r.kind === 'skill' ? r.skill.description : r.line}
              onMouseMove={() => i !== current && setActive(i)}
              onClick={() => choose(r)}
            >
              {r.kind === 'skill' ? (
                <>
                  <span className="skillmenu__name">/{r.skill.name}</span>
                  <span className="skillmenu__desc">{r.skill.description}</span>
                </>
              ) : (
                <>
                  <span className="skillmenu__name">
                    <span className="skillmenu__tag">{UI_NAMES.runRoutine}</span> {r.name}
                  </span>
                  <span className="skillmenu__desc">{r.line}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  ) : null

  return {
    open,
    inputProps: {
      'aria-autocomplete': 'list',
      'aria-haspopup': 'listbox',
      'aria-controls': open && count > 0 ? listId : undefined,
      'aria-activedescendant': open && current >= 0 ? optionId(current) : undefined,
      onSelect: (e) => setCaret(e.currentTarget.selectionStart ?? 0),
      onFocus: () => setBlurred(false),
      onBlur: () => setBlurred(true),
    },
    onKeyDown,
    menu,
  }
}
