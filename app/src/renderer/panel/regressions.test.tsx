// @vitest-environment happy-dom
/**
 * Render checks for the bugs found by eye in docs/21-panel-review-polish.md (rounds 1 and 3),
 * so they fail a test if they come back. Two fixes were changed on purpose by spec 06 and are
 * pinned in their new form: the tools menu shows Remote control's state as a switch, and a
 * locked style's "0 of 25" is in its tooltip.
 */
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import type { AppSnapshot } from '@shared/ipc'
import { session, snapshot } from '../dev/fixture'
import { click, installKirogo, render, type Mounted } from '../test/harness'
import { Panel } from './Panel'
import { QuickBar } from '../quickbar/QuickBar'

let mounted: Mounted | null = null
afterEach(async () => {
  await mounted?.unmount()
  mounted = null
})
const mountPanel = async (snap: AppSnapshot) => {
  installKirogo({ getSnapshot: snap })
  mounted = await render(<Panel />)
  await act(async () => undefined)
  return mounted.container
}
const nav = (c: HTMLElement, label: string) => [...c.querySelectorAll('.sidenav__item')].find((b) => b.textContent?.includes(label)) as HTMLElement
const out = { usage: { kiro: { agent: 'kiro' as const, windows: [{ id: 'w', label: '5-hour limit', minutes: 300, usedPercent: 100, resetsAt: Date.now() + 3_600_000, resetsText: null }], limited: true, plan: null, fetchedAt: Date.now(), error: null } } }

describe('docs/21 round 1', () => {
  it('#3 an editor has no header Back that skips its own "unsaved changes?"', async () => {
    const c = await mountPanel(snapshot())
    await click(nav(c, 'Routines'))
    await click([...c.querySelectorAll('.astart__item')][0]!)
    expect(c.querySelector('.panel__back')).toBeNull()
  })
  it('#6 the tools menu explains each tool in a line, shows Remote control as a switch, and closes on a pick', async () => {
    const c = await mountPanel(snapshot())
    await click(c.querySelector('.composer__plus')!)
    const rows = [...c.querySelectorAll('.composer__menu--pop .tool__text')]
    expect(rows.length).toBeGreaterThanOrEqual(3)
    for (const r of rows) expect(r.querySelector('.tool__help')?.textContent?.length).toBeGreaterThan(10)
    expect(c.querySelector('.composer__menu--pop .tool__switch')).not.toBeNull()
    const glance = [...c.querySelectorAll('.composer__menu--pop .composer__toggle--row')].find((b) => b.textContent?.includes('About my screen')) as HTMLElement
    await click(glance)
    expect(c.querySelector('.composer__menu--pop')).toBeNull()
  })
  it('#6 Remote control says it needs permission when macOS has not allowed it', async () => {
    const c = await mountPanel(snapshot({ sessions: [session({ lookOnly: false })], setup: { ...snapshot().setup, permissions: { accessibility: false, screenRecording: true } } }))
    await click(c.querySelector('.composer__plus')!)
    expect(c.querySelector('.composer__menu--pop')?.textContent).toContain('Needs permission')
  })
  it('#7 the practice task is offered once, not as a card and a starter', async () => {
    const c = await mountPanel(snapshot({ setup: { ...snapshot().setup, practice: 'offered' } }))
    expect(c.textContent!.match(/practice task/gi)!.length).toBe(1)
  })
  it('#11 a locked style keeps its count in its tooltip and accessible name', async () => {
    const c = await mountPanel(snapshot())
    await click(nav(c, 'Style'))
    // Style opens as the Properties inspector; "See all" reveals the full unlockable grid.
    const seeAll = [...c.querySelectorAll('button')].find((b) => b.textContent?.includes('See all')) as HTMLElement
    await click(seeAll)
    const locked = c.querySelector('.item[data-state="locked"]') as HTMLElement
    expect(locked.getAttribute('aria-label')).toMatch(/\d+ of \d+/)
  })
})

describe('docs/21 round 1 (quick bar)', () => {
  const mountBar = async (snap: AppSnapshot) => {
    installKirogo({ getSnapshot: snap })
    mounted = await render(<QuickBar />)
    await act(async () => undefined)
    return mounted.container
  }
  it('#13 a setting that stays on says "on", so × does not read as dismiss', async () => {
    const c = await mountBar(snapshot({ sessions: [session({ lookOnly: false })] }))
    expect(c.querySelector('.qb__mode--chip')?.textContent).toContain('Remote control on')
  })
  it('#14 the agent picker shows only with two or more agents', async () => {
    const one = await mountBar(snapshot())
    expect(one.querySelector('.qb__ghosts')?.hasAttribute('hidden')).toBe(true)
    await mounted!.unmount()
    const two = await mountBar(snapshot({ sessions: [session(), session({ id: 'g2', name: 'Wisp', look: 'frost', primary: false })] }))
    expect(two.querySelector('.qb__ghosts')?.hasAttribute('hidden')).toBe(false)
  })
})

describe('docs/21 round 1 (the rest)', () => {
  const settingsPage = async (c: HTMLElement, label: string) => {
    await click(nav(c, 'Settings'))
    await click([...c.querySelectorAll('.sindex__row')].find((b) => b.textContent?.includes(label)) as HTMLElement)
  }
  it('#1 and #4 a page opens at the top', async () => {
    const c = await mountPanel(snapshot())
    const body = c.querySelector('.panel__body') as HTMLElement
    expect(body).not.toBeNull()
    body.scrollTop = 400
    await click(nav(c, 'Routines'))
    expect((c.querySelector('.panel__body') as HTMLElement).scrollTop).toBe(0)
  })
  it('#10 the Assistant’s settings say they wait for the Assistant while it is off', async () => {
    const c = await mountPanel(snapshot())
    await settingsPage(c, 'Assistant')
    expect(c.textContent).toContain('These take effect once Assistant is on')
  })
  it('#12 the folder link names its folder', async () => {
    const base = snapshot()
    const c = await mountPanel(snapshot({ actions: { ...base.actions, dir: '/tmp/actions' } }))
    await click(nav(c, 'Routines'))
    expect(c.querySelector('.routines__folder')?.textContent).toBe('Open the routines folder in Finder')
  })
})

describe('docs/21 round 3 (the rest)', () => {
  it('#5 a blank new routine shows a hint, not an error, before anything is typed', async () => {
    const c = await mountPanel(snapshot())
    await click(nav(c, 'Routines'))
    await click([...c.querySelectorAll('.astart__item')][0]!)
    await act(async () => undefined)
    const status = c.querySelector('.reditor__status')
    expect(status).not.toBeNull()
    expect(status!.hasAttribute('data-bad')).toBe(false)
  })
  it('#9 Voice’s settings are marked off while Voice is off', async () => {
    const c = await mountPanel(snapshot())
    await click(nav(c, 'Settings'))
    await click([...c.querySelectorAll('.sindex__row')].find((b) => b.textContent?.includes('Voice')) as HTMLElement)
    expect(c.querySelector('.ilist[aria-disabled="true"]')).not.toBeNull()
  })
  it('#10 no shortcut text ends in a doubled full stop', async () => {
    const c = await mountPanel(snapshot())
    expect(c.textContent).not.toMatch(/\.\.(\s|$)/)
  })
})

describe('docs/21 round 3', () => {
  it('Klip, the first agent, cannot be dragged; the others can', async () => {
    const c = await mountPanel(snapshot({ sessions: [session(), session({ id: 'g2', name: 'Wisp', look: 'frost', primary: false })] }))
    const tabs = [...c.querySelectorAll('.ghosttab')] as HTMLElement[]
    expect(tabs[0]!.getAttribute('draggable')).toBe('false')
    expect(tabs[1]!.getAttribute('draggable')).toBe('true')
  })
  it('#2 the out-of-limit note never covers the setup screen', async () => {
    const c = await mountPanel(snapshot({ ...out, setup: { ...snapshot().setup, disclosureAccepted: false } }))
    expect(c.querySelector('.outnote')).toBeNull()
    expect(c.querySelector('.setup')).not.toBeNull()
  })
  it('#3 the status dot is not the ready green while out of limit', async () => {
    const c = await mountPanel(snapshot(out))
    expect(c.querySelector('.who__status')?.getAttribute('data-status')).toBe('out')
    expect(c.querySelector('.outnote')).not.toBeNull()
  })
  it('#7 "Agents" is said once in the sidebar', async () => {
    const c = await mountPanel(snapshot())
    const side = c.querySelector('.sidebar')!.textContent!
    expect(side.match(/Agents/g)!.length).toBe(1)
  })
  it('#8 Back from a profile opened in Settings goes back to Settings', async () => {
    const c = await mountPanel(snapshot())
    await click(nav(c, 'Settings'))
    await click([...c.querySelectorAll('.sindex__row')].find((b) => b.textContent?.includes('General')) as HTMLElement)
    const profile = [...c.querySelectorAll('.irow--nav')].find((b) => b.textContent?.includes('profile')) as HTMLElement
    await click(profile)
    expect(c.querySelector('.profile')).not.toBeNull()
    await click(c.querySelector('.panel__back')!)
    expect(c.querySelector('.profile')).toBeNull()
    expect(c.querySelector('.prefs, .settings, .sindex')).not.toBeNull()
  })
})
