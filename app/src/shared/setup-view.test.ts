import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { AppSnapshot, BackendInfo, Setup } from './ipc'
import { causeOf, foldSyncLine, recommended, setupView, showsSetup, type PrepareProgress } from './setup-view'

const kiro = (over: Partial<BackendInfo> = {}): BackendInfo => ({ id: 'kiro', name: 'Kiro CLI', installed: true, problem: null, ...over })
const snapOf = (setup: Partial<Setup>): AppSnapshot =>
  ({
    setup: { checking: false, backends: [kiro()], selected: 'kiro', permissions: { accessibility: false, screenRecording: false }, ghostHandsProblem: null, ghostHandsProgress: null, ghostHandsCause: null, disclosureAccepted: true, practice: null, ...setup },
  }) as unknown as AppSnapshot

describe('setupView', () => {
  it('opens the first step that is not done, and names its position', () => {
    const v = setupView(snapOf({ backends: [kiro({ installed: false })], disclosureAccepted: false }))
    expect(v.open).toBe('ai')
    expect(v.position).toBe(1)
    const v2 = setupView(snapOf({ ghostHandsProgress: { phase: 'install', done: 1, total: 3, startedAt: 0 }, disclosureAccepted: false }))
    expect([v2.open, v2.position, v2.steps[0]!.summary]).toEqual(['tools', 2, 'Kiro CLI is ready'])
    expect(setupView(snapOf({ disclosureAccepted: false })).open).toBe('data')
  })
  it('marks an installed app with a problem as failed, not todo', () => {
    expect(setupView(snapOf({ backends: [kiro({ problem: 'Not signed in.' })] })).steps[0]!.state).toBe('failed')
  })
  it('shows the finale only when everything is done and the practice is on offer', () => {
    expect(setupView(snapOf({ practice: 'offered' })).finale).toBe('practice')
    expect(setupView(snapOf({ practice: 'offered' }), true).finale).toBe('out_of_limit')
    expect(setupView(snapOf({ practice: 'skipped' })).finale).toBeNull()
    expect(setupView(snapOf({ practice: 'offered', disclosureAccepted: false })).finale).toBeNull()
  })
  it('shows the finale only in the run that went through setup, until it has been seen', () => {
    const done = snapOf({ practice: 'offered' })
    expect(showsSetup(done, { sawSetup: true, finaleSeen: false })).toBe(true)
    expect(showsSetup(done, { sawSetup: true, finaleSeen: true })).toBe(false)
    expect(showsSetup(done, { sawSetup: false, finaleSeen: false })).toBe(false)
    expect(showsSetup(snapOf({ disclosureAccepted: false }), { sawSetup: false, finaleSeen: true })).toBe(true)
  })
  it('property: open is the first step not done, the finale needs every step done, position is 1 to 3', () => {
    const arb = fc.record({
      installed: fc.boolean(),
      problem: fc.option(fc.constant('x'), { nil: null }),
      toolsProblem: fc.option(fc.constant('y'), { nil: null }),
      building: fc.boolean(),
      accepted: fc.boolean(),
      practice: fc.constantFrom('offered', 'skipped', 'done', null),
      out: fc.boolean(),
    })
    fc.assert(fc.property(arb, (a) => {
      const v = setupView(snapOf({ backends: [kiro({ installed: a.installed, problem: a.problem })], ghostHandsProblem: a.toolsProblem, ghostHandsProgress: a.building ? { phase: 'start', done: null, total: null, startedAt: 0 } : null, disclosureAccepted: a.accepted, practice: a.practice }), a.out)
      const firstNotDone = v.steps.find((s) => s.state !== 'done')
      expect(v.open).toBe(firstNotDone?.id ?? null)
      if (v.finale !== null) expect(v.steps.every((s) => s.state === 'done')).toBe(true)
      expect(v.position).toBeGreaterThanOrEqual(1)
      expect(v.position).toBeLessThanOrEqual(3)
    }))
  })
})

describe('causeOf', () => {
  it('sorts recorded failures by cause', () => {
    expect(causeOf('error: failed to write `/x`\n  Caused by: No space left on device (os error 28)')).toBe('disk')
    expect(causeOf('error: Failed to fetch: `https://pypi.org/simple/mcp/`\n  Caused by: error sending request for url')).toBe('network')
    expect(causeOf('getaddrinfo ENOTFOUND pypi.org')).toBe('network')
    expect(causeOf('Operation not permitted (os error 1)')).toBe('blocked')
    expect(causeOf('"uv" cannot be opened because the developer cannot be verified. Gatekeeper')).toBe('blocked')
    expect(causeOf('something odd')).toBe('other')
  })
  it('checks disk before network, so a full disk is not blamed on the connection', () => {
    expect(causeOf('network error: No space left on device')).toBe('disk')
  })
  it('property: never throws and always gives a cause', () => {
    fc.assert(fc.property(fc.string(), (s) => {
      expect(['network', 'disk', 'blocked', 'other']).toContain(causeOf(s))
    }))
  })
})

describe('foldSyncLine', () => {
  it('shows nothing for an environment that is already up to date', () => {
    let p: PrepareProgress | null = null
    for (const l of ['Resolved 67 packages in 3ms', 'Audited 49 packages in 0.1ms']) p = foldSyncLine(p, l)
    expect(p).toBeNull()
  })
  it('property: done never exceeds total, and an unknown line changes nothing', () => {
    fc.assert(fc.property(fc.array(fc.oneof(fc.constantFrom('Downloading a (1MiB)', ' Downloaded a', 'Using CPython 3.12', 'Prepared 3 packages in 1s', 'Building x', 'noise'), fc.string()), { maxLength: 40 }), (lines) => {
      let p: PrepareProgress | null = null
      for (const l of lines) {
        const next = foldSyncLine(p, l)
        if (next && next.total !== null) expect(next.done ?? 0).toBeLessThanOrEqual(next.total)
        p = next
      }
    }))
    const base: PrepareProgress = { phase: 'install', done: 1, total: 2 }
    expect(foldSyncLine(base, 'Resolved 4 packages')).toEqual(base)
  })
})

describe('recommended', () => {
  it('is Kiro unless another is installed and Kiro is not', () => {
    const b = (id: BackendInfo['id'], installed: boolean): BackendInfo => ({ id, name: id, installed, problem: null })
    expect(recommended([b('kiro', false), b('claude', false), b('codex', false)])).toBe('kiro')
    expect(recommended([b('kiro', false), b('claude', true), b('codex', false)])).toBe('claude')
    expect(recommended([b('kiro', true), b('claude', true), b('codex', false)])).toBe('kiro')
  })
})
