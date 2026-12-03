import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { permissionsLostOnUpdate, type RecoveryInput } from './permission-recovery'

const on = { accessibility: true, screenRecording: true }
const noScreen = { accessibility: true, screenRecording: false }

describe('permissionsLostOnUpdate', () => {
  it('fires when the version changed and a granted permission is now off', () => {
    expect(permissionsLostOnUpdate({ version: '0.1.34', lastVersion: '0.1.33', now: noScreen, last: on })).toBe(true)
  })

  it('does not fire on a first run', () => {
    expect(permissionsLostOnUpdate({ version: '0.1.34', lastVersion: null, now: noScreen, last: null })).toBe(false)
  })

  it('does not fire on a plain restart (same version)', () => {
    expect(permissionsLostOnUpdate({ version: '0.1.33', lastVersion: '0.1.33', now: noScreen, last: on })).toBe(false)
  })

  it('does not fire when the user turned a permission off themselves within the same version', () => {
    expect(permissionsLostOnUpdate({ version: '0.1.33', lastVersion: '0.1.33', now: { accessibility: false, screenRecording: true }, last: on })).toBe(false)
  })

  it('does not fire after an update when permissions are still on', () => {
    expect(permissionsLostOnUpdate({ version: '0.1.34', lastVersion: '0.1.33', now: on, last: on })).toBe(false)
  })

  it('does not fire for a permission that was never granted', () => {
    expect(permissionsLostOnUpdate({ version: '0.1.34', lastVersion: '0.1.33', now: { accessibility: false, screenRecording: false }, last: { accessibility: false, screenRecording: false } })).toBe(false)
  })

  it('property: only ever fires on a version change', () => {
    fc.assert(
      fc.property(
        fc.record({ accessibility: fc.boolean(), screenRecording: fc.boolean() }),
        fc.record({ accessibility: fc.boolean(), screenRecording: fc.boolean() }),
        (now, last) => {
          const same: RecoveryInput = { version: 'v', lastVersion: 'v', now, last }
          expect(permissionsLostOnUpdate(same)).toBe(false)
        },
      ),
    )
  })
})
