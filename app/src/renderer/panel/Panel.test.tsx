// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { session, snapshot } from '../dev/fixture'
import { click, installKirogo, press, render, type Mounted } from '../test/harness'
import { Panel } from './Panel'

let mounted: Mounted | null = null
afterEach(async () => {
  await mounted?.unmount()
  mounted = null
})

const ready = () => snapshot({ selectedId: 'g2', sessions: [session(), session({ id: 'g2', name: 'Wisp', look: 'frost', primary: false, chatId: 'c2' })] })
const mount = async () => {
  const snap = ready()
  const k = installKirogo({ getSnapshot: snap })
  mounted = await render(<Panel />)
  await act(async () => undefined)
  return { c: mounted.container, k }
}

describe('panel shell', () => {
  it('⌘1 to ⌘5 pick an agent', async () => {
    const { k } = await mount()
    await press(window as unknown as Element, '2', { meta: true })
    expect(k.called('selectGhost')).toContainEqual(['g2'])
  })
  it('lists Chat first among the places, and keeps "Hide from desktop" out of them', async () => {
    const { c } = await mount()
    const labels = [...c.querySelectorAll('.sidenav__item')].map((b) => b.textContent)
    expect(labels).toEqual(['Chat', 'Routines', 'History', 'Style', 'Settings'])
    expect(c.querySelector('.sidenav__item[aria-current="page"]')?.textContent).toBe('Chat')
  })
  it('opens a view from the sidebar and Esc goes back to the chat', async () => {
    const { c } = await mount()
    const history = [...c.querySelectorAll('.sidenav__item')].find((b) => b.textContent?.includes('History'))!
    await click(history)
    expect(c.querySelector('.history')).not.toBeNull()
    await press(window as unknown as Element, 'Escape')
    expect(c.querySelector('.history')).toBeNull()
  })
  it('asks before closing an agent, keeps asking until answered, and Esc cancels without hiding the panel', async () => {
    const { c, k } = await mount()
    await click(c.querySelector('.ghosttab__close')!)
    expect(c.querySelector('.switcher__confirm')?.textContent).toContain('Close agent')
    await press(c.querySelector('.switcher__confirm')!, 'Escape')
    expect(c.querySelector('.switcher__confirm')).toBeNull()
    expect(k.called('closeGhost')).toEqual([])
    expect(k.called('hidePanel')).toEqual([])
  })
})
