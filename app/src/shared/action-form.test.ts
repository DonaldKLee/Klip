import { describe, expect, it } from 'vitest'
import { actionInputs, actionStarterText, parseActionFile, starterAction } from './action-file'
import { fileFromForm, formFromFile, formProblem, formText, hasMore, inputName, type ActionForm } from './action-form'

const blank: ActionForm = { name: 'Weekly report', about: '', goal: 'Send the weekly report.', steps: 'Open Sheets\nCopy the totals', questions: [], sources: '', context: '', checks: '', output: '', messages: '', stopIf: '', never: '', canAct: true }

describe('action form', () => {
  it('round-trips every starter through the form without changing the file', () => {
    for (const kind of ['task', 'form', 'message'] as const) {
      const f = starterAction('x', kind)
      const parsed = parseActionFile('x', formText('x', formFromFile(f)))
      expect(parsed.ok).toBe(true)
      if (parsed.ok) expect(formFromFile(parsed.file)).toEqual(formFromFile(f))
    }
  })

  it('reads a starter file with comments and hints', () => {
    const r = parseActionFile('x', actionStarterText('x', 'task'))
    expect(r.ok).toBe(true)
    if (r.ok) expect(formFromFile(r.file).steps.split('\n')[0]).toBe('The first thing to do.')
  })

  it('numbers steps and bullets lists', () => {
    const text = formText('x', { ...blank, sources: 'Google Sheets\nhttps://example.com', context: 'My name is Katie' })
    expect(text).toContain('## Steps\n1. Open Sheets\n2. Copy the totals')
    expect(text).toContain('## Sources\n- Google Sheets\n- https://example.com')
    expect(text).toContain('## Context\n- My name is Katie')
    expect(text).toContain('desktop: act')
    expect(text).not.toContain('## Checks')
  })

  it('writes questions as inputs the parser reads back', () => {
    const f = fileFromForm('x', { ...blank, questions: [{ name: '', question: 'Which week?', default: 'this week' }, { name: '', question: 'Which week [again]?', default: '' }] })
    const r = parseActionFile('x', formText('x', { ...blank, questions: [{ name: '', question: 'Which week?', default: 'this week' }, { name: '', question: 'Which week [again]?', default: '' }] }))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const inputs = actionInputs(r.file)
    expect(inputs.map((x) => x.name)).toEqual(['week', 'week_again'])
    expect(inputs[0]).toMatchObject({ question: 'Which week?', default: 'this week' })
    expect(f.desktop).toBe('act')
  })

  it('keeps an existing input name and drops empty questions', () => {
    const f = fileFromForm('x', { ...blank, questions: [{ name: 'when', question: 'When?', default: '' }, { name: '', question: '  ', default: '' }] })
    expect(f.sections.Inputs).toBe('- when: When?')
  })

  it('makes valid unique input names', () => {
    expect(inputName('What is the 2nd date?', [])).toBe('q_2nd_date')
    expect(inputName('???', [])).toBe('answer')
    expect(inputName('Who?', ['answer'])).toBe('answer_2')
  })

  it('says a missing goal or step in form words', () => {
    const noGoal = parseActionFile('x', formText('x', { ...blank, goal: '' }))
    expect(noGoal.ok).toBe(false)
    if (!noGoal.ok) expect(formProblem(noGoal.error)).toBe('Say what it should do.')
    const noSteps = parseActionFile('x', formText('x', { ...blank, steps: '' }))
    if (!noSteps.ok) expect(formProblem(noSteps.error)).toBe('Add at least one step.')
    const noName = parseActionFile('x', formText('x', { ...blank, name: '' }))
    if (!noName.ok) expect(formProblem(noName.error)).toBe('Give it a name (up to 60 characters).')
  })

  it('a look-only form makes a look file', () => {
    expect(fileFromForm('x', { ...blank, canAct: false }).desktop).toBe('look')
  })

  it('opens More options only when something is in it', () => {
    expect(hasMore(blank)).toBe(false)
    expect(hasMore({ ...blank, never: 'Pay anything' })).toBe(true)
  })
})
