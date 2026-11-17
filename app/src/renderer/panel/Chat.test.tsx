// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ActionFileView, ApprovalRequest } from '@shared/ipc'
import { message, session, snapshot } from '../dev/fixture'
import { click, installKirogo, press, render, type Mounted } from '../test/harness'
import { Chat, sameRow, type MessageRowProps } from './Chat'

const seen = { sawSetup: false, finaleSeen: true }
const ask = (over: Partial<ApprovalRequest> = {}): ApprovalRequest => ({ id: 'a1', action: { kind: 'click', app: { bundleId: 'y', name: 'Safari' }, target: { label: 'Submit', role: 'AXButton', secure: false }, point: { x: 1, y: 1 }, button: 'left', count: 1 } as never, reason: 'Sounds risky.', expiresAt: Date.now() + 42_000, ...over })

let mounted: Mounted | null = null
let k: ReturnType<typeof installKirogo>
beforeEach(() => {
  k = installKirogo()
})
afterEach(async () => {
  await mounted?.unmount()
  mounted = null
})

const mount = async (over: Parameters<typeof session>[0] = {}, snapOver: Parameters<typeof snapshot>[0] = {}) => {
  const s = session(over)
  const snap = snapshot({ sessions: [s], ...snapOver })
  mounted = await render(<Chat snap={snap} session={s} seen={seen} onFinaleDone={() => undefined} onOpenHistory={() => undefined} />)
  return mounted.container
}

describe('approval card', () => {
  it('takes focus only when the composer is empty', async () => {
    const c = await mount({ taskRunning: true, approval: ask() })
    expect(document.activeElement).toBe(c.querySelector('.approval'))
  })

  it('⌘Return approves only with focus on the card, and both buttons disable after one answer', async () => {
    const c = await mount({ taskRunning: true, approval: ask() })
    const card = c.querySelector('.approval') as HTMLElement
    await press(card, 'Enter', { meta: true })
    expect(k.called('resolveApproval')).toEqual([['a1', true, undefined]])
    const buttons = [...card.querySelectorAll('button')]
    expect(buttons.every((b) => (b as HTMLButtonElement).disabled)).toBe(true)
  })

  it('⌘J focuses the card and answers nothing; Esc goes back to the message box and keeps the card', async () => {
    const c = await mount({ taskRunning: true, approval: ask() })
    ;(c.querySelector('#task-input') as HTMLElement).focus()
    await press(window as unknown as Element, 'j', { meta: true })
    expect(document.activeElement).toBe(c.querySelector('.approval'))
    expect(k.called('resolveApproval')).toEqual([])
    await press(c.querySelector('.approval')!, 'Escape')
    expect(document.activeElement).toBe(c.querySelector('#task-input'))
    expect(c.querySelector('.approval')).not.toBeNull()
  })

  it('shows the seconds left as text and names the key while focus is elsewhere', async () => {
    const c = await mount({ taskRunning: true, approval: ask() })
    expect(c.querySelector('.approval__timer')?.textContent).toMatch(/Declines in \d+ s/)
    ;(c.querySelector('#task-input') as HTMLElement).focus()
    await press(window as unknown as Element, 'j', { meta: true })
    // Focus is on the card now: the approve key is named.
    expect(c.querySelector('.approval__timer')?.textContent).toContain('⌘Return')
  })
})

describe('allow for this task', () => {
  it('shows the box only when the card offers it, and sends the answer with it ticked', async () => {
    const c = await mount({ taskRunning: true, approval: ask({ allowLabel: 'Don’t ask again in Slack during this task.' }) })
    const box = c.querySelector('.approval__allow input') as HTMLInputElement
    expect(box.checked).toBe(false)
    await click(box)
    const approve = [...c.querySelectorAll('.approval button')].find((b) => /Approve/.test(b.textContent ?? ''))!
    expect(approve.textContent).toContain('don’t ask again')
    await click(approve)
    expect(k.called('resolveApproval')).toEqual([['a1', true, true]])
  })
  it('has no box on a card that does not offer it', async () => {
    const c = await mount({ taskRunning: true, approval: ask() })
    expect(c.querySelector('.approval__allow')).toBeNull()
  })
  it('lists what is switched off, and Ask again removes it', async () => {
    const c = await mount({ taskRunning: true, taskAllowed: [{ key: 'ask_app|slack', label: 'Not asking in Slack' }] })
    expect(c.querySelector('.allowed')?.textContent).toContain('Not asking in Slack')
    await click(c.querySelector('.allowed .linkbtn')!)
    expect(k.called('clearTaskAllowance')).toEqual([['g1', 'ask_app|slack']])
  })
})

describe('waiting banner', () => {
  it('names another agent that needs an answer and Show selects it', async () => {
    const other = session({ id: 'g2', name: 'Wisp', look: 'frost', primary: false, approval: ask({ id: 'a2' }) })
    const c = await mount({}, { sessions: [session(), other] })
    expect(c.querySelector('.waiting')?.getAttribute('aria-label')).toContain('Wisp needs you')
    await click(c.querySelector('.waiting button')!)
    expect(k.called('selectGhost')).toEqual([['g2']])
  })
  it('with two agents asking at once, shows this agent’s card and a banner for the other', async () => {
    const other = session({ id: 'g2', name: 'Wisp', look: 'frost', primary: false, approval: ask({ id: 'a2' }) })
    const c = await mount({ taskRunning: true, approval: ask({ id: 'a1' }) }, { sessions: [session({ taskRunning: true, approval: ask({ id: 'a1' }) }), other] })
    expect(c.querySelectorAll('.approval')).toHaveLength(1)
    expect(c.querySelector('.waiting')?.getAttribute('aria-label')).toContain('Wisp needs you')
  })
})

describe('composer and messages', () => {
  it('Edit on a sent message fills the composer without sending', async () => {
    const c = await mount({ messages: [message('user', 'Fix the totals')] })
    const edit = [...c.querySelectorAll('.message__actions--mine button')].find((b) => /Edit/.test(b.textContent ?? ''))!
    await click(edit)
    expect((c.querySelector('#task-input') as HTMLTextAreaElement).value).toBe('Fix the totals')
    expect(k.called('sendPrompt')).toEqual([])
  })
  it('Edit with a draft asks before replacing it, and Cancel keeps the draft', async () => {
    const c = await mount({ messages: [message('user', 'Fix the totals')] })
    const box = c.querySelector('#task-input') as HTMLTextAreaElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, 'half typed')
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const edit = () => [...c.querySelectorAll('.message__actions--mine button')].find((b) => /Edit/.test(b.textContent ?? ''))!
    await click(edit())
    expect(c.textContent).toContain('Replace what you’ve typed?')
    const cancel = [...c.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')!
    await click(cancel)
    expect(box.value).toBe('half typed')
    await click(edit())
    const replace = [...c.querySelectorAll('button')].find((b) => b.textContent === 'Replace')!
    await click(replace)
    expect(box.value).toBe('Fix the totals')
    expect(k.called('sendPrompt')).toEqual([])
  })
  it('asks before Edit replaces what was typed', async () => {
    const c = await mount({ messages: [message('user', 'Fix the totals')] })
    const input = c.querySelector('#task-input') as HTMLTextAreaElement
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      set.call(input, 'half typed')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click([...c.querySelectorAll('.message__actions--mine button')].find((b) => /Edit/.test(b.textContent ?? ''))!)
    expect(c.querySelector('[role="alertdialog"]')?.textContent).toContain('Replace what you’ve typed?')
    expect(input.value).toBe('half typed')
  })
  it('shows a receipt under the reply, collapsed, and opens it on click', async () => {
    const receipt = {
      taskId: 't1', outcome: 'done' as const, startedAt: 0, endedAt: 80_000,
      counts: { steps: 1, approved: 0, declined: 1, expired: 0, blocked: 0, failed: 0 },
      steps: [{ id: 's1', text: 'Declined: clicked “Go”', state: 'failed' as const, note: 'You declined' }], more: false, plan: null,
    }
    const c = await mount({ messages: [message('system', 'Done · 1 step · 1 min 20 s · 1 declined', { receipt })] })
    const head = c.querySelector('.receipt__head') as HTMLButtonElement
    expect(head.getAttribute('aria-expanded')).toBe('false')
    expect(c.querySelector('.receipt')?.hasAttribute('data-skipped')).toBe(true)
    await click(head)
    expect(c.querySelector('.receipt__steps')?.textContent).toContain('You declined')
  })
  it('shows the practice card only while the agent has room', async () => {
    const offered = { setup: { ...snapshot().setup, practice: 'offered' as const } }
    const c = await mount({}, offered)
    expect(c.textContent).toContain('Try a practice task')
  })
  it('keeps the step list on screen while the reply streams (receipt spec, requirement 1)', async () => {
    const steps = [{ id: 's1', text: 'Clicked “Amount”', state: 'done' as const }, { id: 's2', text: 'Typed 6 characters', state: 'doing' as const }]
    const c = await mount({ taskRunning: true, steps, messages: [message('user', 'go'), message('ghost', 'Working on', { streaming: true })] })
    expect(c.querySelector('.steplist')?.textContent).toContain('Typed 6 characters')
  })
})

describe('the "/" menu', () => {
  const routine = (over: Partial<ActionFileView> = {}): ActionFileView => ({ id: 'r1', fileName: 'r1.md', name: 'File receipts', line: 'Moves receipts into a folder', status: 'ready', error: null, desktop: 'look', lines: [], inputs: [], recipients: [], ...over })
  const typeSlash = async (c: HTMLElement, text: string) => {
    const box = c.querySelector('#task-input') as HTMLTextAreaElement
    box.focus()
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, text)
      box.setSelectionRange(text.length, text.length)
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
    return box
  }
  const base = snapshot()
  it('lists approved routines after the skills, and one that asks nothing runs at once', async () => {
    k = installKirogo({ runActionFile: { ok: true } })
    const snap = { actions: { ...base.actions, files: [routine(), routine({ id: 'r2', name: 'Draft', status: 'new' })] }, skills: { on: true, byAgent: { kiro: [{ name: 'pdf', description: 'Reads PDFs', source: 'user' }] } } }
    const c = await mount({}, snap as never)
    const box = await typeSlash(c, '/')
    const rows = [...c.querySelectorAll('.skillmenu__list [role="option"]')].map((r) => r.textContent ?? '')
    expect(rows.some((t) => t.includes('File receipts'))).toBe(true)
    expect(rows.some((t) => t.includes('Draft'))).toBe(false)
    const pick = [...c.querySelectorAll('.skillmenu__list [role="option"]')].find((r) => r.textContent?.includes('File receipts')) as HTMLElement
    await act(async () => {
      pick.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      pick.click()
    })
    expect(k.called('runActionFile')).toEqual([['r1', {}]])
    expect(box.value).toBe('')
    expect(k.called('sendPrompt')).toEqual([])
  })
  it('opens the run box for a routine that asks something first, and sends nothing until you run it', async () => {
    const snap = { actions: { ...base.actions, files: [routine({ inputs: [{ name: 'month', question: 'Which month?', default: null }] })] } }
    const c = await mount({}, snap as never)
    await typeSlash(c, '/file')
    await press(c.querySelector('#task-input')!, 'Enter')
    expect(c.querySelector('.chat__runbox .arun')).not.toBeNull()
    expect(c.querySelector('.chat__runbox')?.textContent).toContain('Which month?')
    expect(k.called('runActionFile')).toEqual([])
    expect(k.called('sendPrompt')).toEqual([])
  })
})

describe('the offer under a reply', () => {
  const offered = [message('user', 'What is on my screen?'), message('ghost', 'Klip needs permission to see your screen.', { offerRemote: true })]
  it('asks for the screen when Remote control is on but macOS has not allowed it', async () => {
    const c = await mount({ lookOnly: false, messages: offered }, { setup: { ...snapshot().setup, permissions: { accessibility: true, screenRecording: false } } })
    expect(c.querySelector('.message__offer')?.textContent).toContain('Let Klip see your screen and do it')
  })
  it('asks to turn on Remote control while it is off', async () => {
    const c = await mount({ lookOnly: true, messages: offered })
    expect(c.querySelector('.message__offer')?.textContent).toContain('Turn on Remote control and do it')
  })
})

describe('a follow-up question (D82)', () => {
  const q = { id: 'q1', question: 'Which file?', options: ['Receipt.pdf', 'Invoice.pdf', 'Both'], late: false }
  it('shows the options as numbered buttons, and a click answers with that option once', async () => {
    const c = await mount({ taskRunning: true, question: q, messages: [message('ghost', 'Which file?')] })
    const buttons = [...c.querySelectorAll('.question__option')] as HTMLButtonElement[]
    expect(buttons.map((b) => b.textContent)).toEqual(['1Receipt.pdf', '2Invoice.pdf', '3Both'])
    await click(buttons[1]!)
    expect(k.called('answerQuestion')).toEqual([['g1', 'q1', 1, null]])
    expect(buttons.every((b) => b.disabled)).toBe(true)
    await click(buttons[0]!)
    expect(k.called('answerQuestion')).toHaveLength(1)
  })
  it('a number key picks an option while the card has focus', async () => {
    const c = await mount({ taskRunning: true, question: q })
    await press(c.querySelector('.question')!, '3')
    expect(k.called('answerQuestion')).toEqual([['g1', 'q1', 2, null]])
  })
  it('the message box says it takes your own answer', async () => {
    const c = await mount({ taskRunning: true, question: q })
    expect((c.querySelector('#task-input') as HTMLTextAreaElement).placeholder).toContain('Answer Klip')
    expect(c.querySelector('.question__other')?.textContent).toContain('type your own answer')
  })
  it('an approval card takes the place of the question while both wait', async () => {
    const c = await mount({ taskRunning: true, question: q, approval: ask() })
    expect(c.querySelector('.question')).toBeNull()
    expect(c.querySelector('.approval')).not.toBeNull()
  })
})

describe('message rows are memoized', () => {
  const fn = () => undefined
  const props = (m: ReturnType<typeof message>): MessageRowProps => ({ m, firstOfRun: false, sessionId: 'g1', name: 'Klip', look: 'mist', taskRunning: false, canRetry: false, isOffer: false, offerText: '', isLatestUser: false, isLatestReply: false, reading: false, onEdit: fn, onRemote: fn, onOpenHistory: fn })
  it('treats a fresh copy of the same message as unchanged, and a streamed word as changed', () => {
    const m = message('ghost', 'Hello', { id: 'x', streaming: true })
    expect(sameRow(props(m), props(structuredClone(m)))).toBe(true)
    expect(sameRow(props(m), props({ ...m, text: 'Hello there' }))).toBe(false)
    expect(sameRow(props(m), props({ ...m, streaming: false }))).toBe(false)
  })
  it('re-renders a row when a prop it shows changes', () => {
    const m = message('system', 'Stopped', { id: 'y' })
    expect(sameRow(props(m), { ...props(m), canRetry: true })).toBe(false)
    expect(sameRow(props(m), { ...props(m), taskRunning: true })).toBe(false)
  })
})
