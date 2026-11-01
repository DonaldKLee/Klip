import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { MAX_CREW_JOBS, MAX_DELEGATIONS_PER_TASK, delegationRefusal, jobResult, pickHelper, type CrewMember } from './crew'
import { parseCrewRequest } from './protocol'

const memberArb = fc.record({ id: fc.uuid(), name: fc.constantFrom('Pumpkin', 'Wisp', 'Bramble', 'Hex', 'Moth'), busy: fc.boolean() })
const crewArb = fc.uniqueArray(memberArb, { minLength: 1, maxLength: 5, selector: (m) => m.name })

describe('crew properties', () => {
  it('never hands a job to the lead or to a busy ghost', () => {
    fc.assert(
      fc.property(crewArb, fc.option(fc.constantFrom('Pumpkin', 'Wisp', 'Bramble', 'Hex', 'Moth', 'Nobody')), fc.boolean(), (crew, requested, canCreate) => {
        const lead = crew[0]!
        const pick = pickHelper(lead.id, crew, requested, canCreate)
        if (pick.kind === 'existing') {
          const m = crew.find((c) => c.id === pick.id)!
          expect(m.id).not.toBe(lead.id)
          expect(m.busy).toBe(false)
        }
        if (pick.kind === 'new') expect(canCreate).toBe(true)
        if (pick.kind === 'error') expect(pick.message.length).toBeGreaterThan(0)
      }),
    )
  })

  it('prefers an idle ghost over opening a new one', () => {
    fc.assert(
      fc.property(crewArb, (crew) => {
        const lead = crew[0]!
        const idle = crew.slice(1).some((m) => !m.busy)
        const pick = pickHelper(lead.id, crew, null, true)
        expect(pick.kind).toBe(idle ? 'existing' : 'new')
      }),
    )
  })

  it('refuses delegation outside crew mode, from helpers, and past the limits', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.integer({ min: 0, max: 10 }), fc.integer({ min: 0, max: 20 }), (crewMode, isHelper, running, delegated) => {
        const refusal = delegationRefusal({ crewMode, isHelper, running, delegated })
        const ok = crewMode && !isHelper && running < MAX_CREW_JOBS && delegated < MAX_DELEGATIONS_PER_TASK
        expect(refusal === null).toBe(ok)
      }),
    )
  })

  it('rejects any malformed crew request whole', () => {
    fc.assert(
      fc.property(fc.anything(), (v) => {
        try {
          const r = parseCrewRequest(v)
          expect(['delegate', 'wait']).toContain(r.op)
        } catch (err) {
          expect(err).toBeInstanceOf(Error)
        }
      }),
    )
  })
})

describe('crew examples', () => {
  const crew: CrewMember[] = [
    { id: 'a', name: 'Pumpkin', busy: true },
    { id: 'b', name: 'Wisp', busy: true },
    { id: 'c', name: 'Bramble', busy: false },
  ]

  it('honours a named helper, case-insensitively', () => {
    expect(pickHelper('a', crew, 'bramble', true)).toEqual({ kind: 'existing', id: 'c' })
    expect(pickHelper('a', crew, 'Wisp', true).kind).toBe('error')
    expect(pickHelper('a', crew, 'Pumpkin', true).kind).toBe('error')
  })

  it('parses delegate and wait requests', () => {
    expect(parseCrewRequest({ op: 'delegate', task: 'Find the invoice total', helper: null })).toEqual({ op: 'delegate', task: 'Find the invoice total', helper: null })
    expect(parseCrewRequest({ op: 'wait', jobs: ['j1'], timeoutS: 30 })).toEqual({ op: 'wait', jobs: ['j1'], timeoutS: 30 })
    expect(() => parseCrewRequest({ op: 'wait', jobs: ['../x'], timeoutS: 30 })).toThrow()
    expect(() => parseCrewRequest({ op: 'delegate', task: '' })).toThrow()
  })

  it('reads back the last reply, trimmed', () => {
    expect(jobResult([])).toBe('(no reply)')
    expect(jobResult(['first', ' total is $84.20 '])).toBe('total is $84.20')
    expect(jobResult(['x'.repeat(2000)], 10)).toHaveLength(10)
  })
})
