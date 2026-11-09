import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { EVENT_CHANNELS, IPC_ARGS, argsFit, type Arg } from '@shared/ipc-schema'
import { CH } from './channels'

const sample = (a: Arg): unknown => {
  switch (a.kind) {
    case 'id':
      return 'abc-123'
    case 'text':
      return 'hello'
    case 'bool':
      return true
    case 'num':
      return 3
    case 'obj':
      return { a: 1 }
    case 'ids':
      return ['a', 'b']
  }
}

describe('IPC argument schemas (security hygiene, requirement 3)', () => {
  it('every channel says what it takes, and nothing extra is listed', () => {
    const calls = Object.keys(CH).filter((k) => !(EVENT_CHANNELS as readonly string[]).includes(k))
    expect(Object.keys(IPC_ARGS).sort()).toEqual(calls.sort())
  })

  it('a well-formed call fits, with and without its optional arguments', () => {
    for (const [name, spec] of Object.entries(IPC_ARGS)) {
      const full = spec.map(sample)
      expect(argsFit(name, full), name).toBe(true)
      const required = spec.filter((a) => !a.optional).length
      expect(argsFit(name, full.slice(0, required)), `${name} without optionals`).toBe(true)
      if (required > 0) expect(argsFit(name, full.slice(0, required - 1)), `${name} missing a required argument`).toBe(false)
    }
  })

  it('an extra argument never fits', () => {
    for (const [name, spec] of Object.entries(IPC_ARGS)) expect(argsFit(name, [...spec.map(sample), 'extra']), name).toBe(false)
  })

  it('a wrong type, a non-finite number or an oversized string is dropped', () => {
    expect(argsFit('dockGhosts', [Number.NaN, 1])).toBe(false)
    expect(argsFit('dockGhosts', [Infinity, 1])).toBe(false)
    expect(argsFit('dockGhosts', ['10', 1])).toBe(false)
    expect(argsFit('dockGhosts', [10, 20])).toBe(true)
    expect(argsFit('resizeQuickBar', [Number.NaN])).toBe(false)
    expect(argsFit('overlayInteractive', ['yes'])).toBe(false)
    expect(argsFit('sendPrompt', ['id', 'x'.repeat(20_001)])).toBe(false)
    expect(argsFit('sendPrompt', ['id', 'ok', []])).toBe(false)
    expect(argsFit('stop', [''])).toBe(false)
    expect(argsFit('stop', ['x'.repeat(129)])).toBe(false)
    expect(argsFit('reorderGhosts', [Array.from({ length: 17 }, (_, i) => `g${i}`)])).toBe(false)
    expect(argsFit('reorderGhosts', [['a', 5]])).toBe(false)
    expect(argsFit('setProactive', [null])).toBe(false)
  })

  it('nullable and optional arguments accept null and undefined only where allowed', () => {
    expect(argsFit('equipCostume', ['s', null])).toBe(true)
    expect(argsFit('stop', [null])).toBe(false)
    expect(argsFit('openPanel', [])).toBe(true)
    expect(argsFit('openPanel', [null])).toBe(true)
    expect(argsFit('forgetReactions', [undefined])).toBe(true)
  })

  it('an unknown channel never fits, and nothing throws on any input', () => {
    expect(argsFit('notAChannel', [])).toBe(false)
    expect(argsFit('__proto__', [])).toBe(false)
    expect(argsFit('constructor', [])).toBe(false)
    fc.assert(
      fc.property(fc.constantFrom(...Object.keys(IPC_ARGS)), fc.array(fc.anything(), { maxLength: 6 }), (name, args) => {
        expect(typeof argsFit(name, args)).toBe('boolean')
      }),
    )
  })
})
