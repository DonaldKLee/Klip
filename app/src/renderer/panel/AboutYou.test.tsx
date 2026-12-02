// @vitest-environment happy-dom
/**
 * About you (Gap A): the Settings page that stores a few local facts for form-fill. The page
 * composes labelled inputs, refuses secret-shaped values inline, and saves through setAboutMe.
 */
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { EMPTY_ABOUT } from '@shared/about-me'
import { click, installKirogo, render, type Mounted } from '../test/harness'
import { AboutYou } from './AboutYou'

let mounted: Mounted | null = null
afterEach(async () => {
  await mounted?.unmount()
  mounted = null
})

const setInput = async (el: HTMLInputElement, value: string) => {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setter.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('About you page', () => {
  it('shows the help line and loads saved values', async () => {
    installKirogo({ getAboutMe: EMPTY_ABOUT })
    mounted = await render(<AboutYou />)
    expect(mounted.container.textContent).toContain('Klip sends these to your AI app only when you ask it to fill a form.')
    // A field per About-you entry, plus the links add control.
    expect(mounted.container.querySelectorAll('.field__input').length).toBeGreaterThanOrEqual(9)
  })

  it('refuses a secret-shaped value with an inline error and does not report saved', async () => {
    const { called } = installKirogo({ getAboutMe: EMPTY_ABOUT, setAboutMe: { ok: false, field: 'phone', error: 'Klip doesn’t keep this kind of detail.' } })
    mounted = await render(<AboutYou />)
    const inputs = [...mounted.container.querySelectorAll('.field__input')] as HTMLInputElement[]
    // Phone is the 4th field (fullName, preferredName, email, phone).
    await setInput(inputs[3]!, '4111 1111 1111 1111')
    const save = [...mounted.container.querySelectorAll('button')].find((b) => b.textContent === 'Save') as HTMLElement
    await click(save)
    expect(called('setAboutMe')).toHaveLength(1)
    expect(mounted.container.textContent).toContain('Klip doesn’t keep this kind of detail.')
    expect(mounted.container.textContent).not.toContain('Saved')
  })

  it('saves a clean value through setAboutMe', async () => {
    const { called } = installKirogo({ getAboutMe: EMPTY_ABOUT, setAboutMe: { ok: true } })
    mounted = await render(<AboutYou />)
    const inputs = [...mounted.container.querySelectorAll('.field__input')] as HTMLInputElement[]
    await setInput(inputs[2]!, 'ashley@example.com')
    const save = [...mounted.container.querySelectorAll('button')].find((b) => b.textContent === 'Save') as HTMLElement
    await click(save)
    expect(called('setAboutMe')).toHaveLength(1)
    const sent = called('setAboutMe')[0]![0] as { fields: Record<string, string> }
    expect(sent.fields.email).toBe('ashley@example.com')
  })
})
