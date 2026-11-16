// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { session, snapshot } from '../dev/fixture'
import { click, installKirogo, render, type Mounted } from '../test/harness'
import { SetupSteps } from './SetupSteps'

let mounted: Mounted | null = null
afterEach(async () => {
  await mounted?.unmount()
  mounted = null
})
const base = snapshot().setup
const mount = async (setup: Partial<typeof base>, out = false) => {
  const snap = snapshot({ sessions: [session()], setup: { ...base, ...setup } })
  mounted = await render(<SetupSteps snap={snap} out={out} onFinaleDone={() => undefined} />)
  return mounted.container
}
const noApps = base.backends.map((b) => ({ ...b, installed: false }))

describe('setup screen', () => {
  it('opens only the first step that is not done, with "Step 1 of 3"', async () => {
    installKirogo()
    const c = await mount({ backends: noApps, disclosureAccepted: false })
    expect(c.textContent).toContain('Step 1 of 3')
    expect(c.querySelectorAll('.sstep__body')).toHaveLength(1)
    expect(c.querySelector('.aibox__pill')?.textContent).toBe('Recommended')
    expect(c.textContent).toContain('Use another (Claude Code, Codex CLI)')
  })
  it('shows an installed app that needs a sign-in without its install link', async () => {
    installKirogo()
    const c = await mount({ backends: base.backends.map((b) => (b.id === 'kiro' ? { ...b, problem: 'Kiro CLI needs you to sign in.' } : b)), disclosureAccepted: false })
    expect(c.textContent).toContain('Kiro CLI needs you to sign in.')
    const first = c.querySelector('.aibox')!
    expect(first.textContent).not.toContain('Open the install page')
    expect(first.textContent).toContain('kiro-cli login')
  })
  it('collapses a done step to one line and opens the next', async () => {
    installKirogo()
    const c = await mount({ ghostHandsProgress: { phase: 'install', done: 14, total: 31, startedAt: Date.now() }, disclosureAccepted: false })
    expect(c.querySelector('.sstep[data-step="ai"] .sstep__title')?.textContent).toContain('Kiro CLI is ready')
    expect(c.textContent).toContain('Step 2 of 3')
    const bar = c.querySelector('[role="progressbar"]')!
    expect(bar.getAttribute('aria-valuenow')).toBe('14')
    expect(c.textContent).toContain('14 of 31')
    // The data step can be read while the tools build.
    expect(c.textContent).toContain('Where your data goes')
    expect(c.querySelector('.sstep[data-step="data"] .sstep__body')).not.toBeNull()
  })
  it('shows a failure in plain words with Try again and details on request', async () => {
    const k = installKirogo({ getSetupLog: 'error: Failed to fetch' })
    const c = await mount({ ghostHandsProblem: 'Klip couldn’t download its desktop tools. Check your internet connection.', ghostHandsCause: 'network', disclosureAccepted: false })
    expect(c.querySelector('[role="alert"]')?.textContent).toContain('internet connection')
    await click([...c.querySelectorAll('button')].find((b) => b.textContent === 'Show details')!)
    expect(c.querySelector('.sstep__log')?.textContent).toContain('Failed to fetch')
    expect(k.called('getSetupLog')).toHaveLength(1)
  })
  it('states what leaves the Mac, names the app, and accepts with "I understand"', async () => {
    const k = installKirogo()
    const c = await mount({ disclosureAccepted: false })
    expect(c.textContent).toContain('It goes to Kiro CLI')
    expect(c.textContent).toContain('A picture of your screen, only after you say yes')
    await click([...c.querySelectorAll('button')].find((b) => b.textContent === 'I understand')!)
    expect(k.called('acceptDisclosure')).toHaveLength(1)
  })
  it('ends at the finale, and Try a practice task starts it', async () => {
    const k = installKirogo()
    const c = await mount({ practice: 'offered' })
    expect(c.textContent).toContain('You’re set.')
    await click([...c.querySelectorAll('button')].find((b) => b.textContent === 'Try a practice task')!)
    expect(k.called('startPractice')).toHaveLength(1)
  })
  it('does not offer the practice task when the agent is out of its limit', async () => {
    installKirogo()
    const c = await mount({ practice: 'offered' }, true)
    expect(c.textContent).toContain('can’t run right now')
    expect(c.textContent).not.toContain('Try a practice task')
  })
})
