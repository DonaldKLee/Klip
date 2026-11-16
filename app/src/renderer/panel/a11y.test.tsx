// @vitest-environment happy-dom
/**
 * Spec 06, final check: in every main view, each control can be reached by keyboard and has a
 * name a screen reader can say. Checked on the real components with the fixture snapshot.
 */
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { message, session, snapshot } from '../dev/fixture'
import { click, installKirogo, render, type Mounted } from '../test/harness'
import { Panel } from './Panel'

let mounted: Mounted | null = null
afterEach(async () => {
  await mounted?.unmount()
  mounted = null
})

function nameOf(el: Element): string {
  const labelled = el.getAttribute('aria-labelledby')
  const byId = labelled ? labelled.split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ') : ''
  const label = el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent ?? '' : ''
  const wrap = el.closest('label')?.textContent ?? ''
  return [el.getAttribute('aria-label'), byId, el.textContent, el.getAttribute('title'), label, wrap, el.getAttribute('placeholder')].filter(Boolean).join(' ').trim()
}

function problems(root: HTMLElement): string[] {
  const out: string[] = []
  const all = root.querySelectorAll('button, a[href], input, select, textarea, [role="tab"], [role="radio"], [role="menuitem"]')
  // Guard: the check is only worth something if it saw the controls.
  if (all.length < 8) out.push(`only ${all.length} controls found`)
  for (const el of root.querySelectorAll('button, a[href], input, select, textarea, [role="tab"], [role="radio"], [role="menuitem"]')) {
    if ((el as HTMLElement).closest('[hidden], [aria-hidden="true"]')) continue
    if (!nameOf(el)) out.push(`no name: ${el.outerHTML.slice(0, 120)}`)
    const ti = el.getAttribute('tabindex')
    // A roving tab list keeps one tab stop; the others are reached with the arrow keys.
    if (ti === '-1' && !el.closest('[role="tablist"], [role="radiogroup"], .looks')) out.push(`not reachable: ${el.outerHTML.slice(0, 120)}`)
  }
  return out
}

const snap = () => snapshot({ sessions: [session({ messages: [message('user', 'Copy the totals'), message('ghost', 'Done.')] }), session({ id: 'g2', name: 'Wisp', look: 'frost', primary: false })] })
const nav = (c: HTMLElement, label: string) => [...c.querySelectorAll('.sidenav__item')].find((b) => b.textContent?.includes(label)) as HTMLElement

describe('every control has a name and a tab stop', () => {
  for (const view of ['Chat', 'Routines', 'History', 'Style', 'Settings']) {
    it(view, async () => {
      installKirogo({ getSnapshot: snap(), listHistory: { tasks: [], nextBefore: null } })
      mounted = await render(<Panel />)
      await act(async () => undefined)
      if (view !== 'Chat') await click(nav(mounted.container, view))
      expect(problems(mounted.container)).toEqual([])
    })
  }
  it('the tools menu', async () => {
    installKirogo({ getSnapshot: snap() })
    mounted = await render(<Panel />)
    await act(async () => undefined)
    await click(mounted.container.querySelector('.composer__plus')!)
    expect(problems(mounted.container)).toEqual([])
  })
  it('the agent profile', async () => {
    installKirogo({ getSnapshot: snap() })
    mounted = await render(<Panel />)
    await act(async () => undefined)
    await click(mounted.container.querySelector('.who')!)
    expect(problems(mounted.container)).toEqual([])
  })
  it('catches a control with no name (the check itself works)', async () => {
    const div = document.createElement('div')
    div.innerHTML = '<button></button>' + '<button>ok</button>'.repeat(8)
    document.body.appendChild(div)
    expect(problems(div).some((p) => p.startsWith('no name'))).toBe(true)
    div.remove()
  })
})
