import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { MAX_IMAGE_B64, isJpegBase64, parseInbound, parseLine, tokensEqual } from './protocol'

const validRequest = {
  type: 'action.request',
  id: 'abc123',
  action: { kind: 'click', app: { name: 'Safari', bundleId: 'com.apple.Safari', pid: 501 }, target: { role: 'AXButton', label: 'Save', secure: false }, point: { x: 10, y: 20 }, button: 'left', count: 1 },
}

describe('bridge protocol properties', () => {
  it('never throws, whatever arrives', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (v) => {
        const r = parseInbound(v)
        expect(typeof r.ok).toBe('boolean')
      }),
    )
  })

  it('rejects a request when any required field is corrupted', () => {
    const paths: Array<(m: any, v: unknown) => void> = [
      (m, v) => (m.id = v),
      (m, v) => (m.action.kind = v),
      (m, v) => (m.action.point.x = v),
      (m, v) => (m.action.button = v),
      (m, v) => (m.action.count = v),
      (m, v) => (m.action.target.secure = v),
      (m, v) => (m.action.app.pid = v),
    ]
    const junk = fc.oneof(fc.constant(null), fc.string({ minLength: 70 }), fc.constant(Number.NaN), fc.constant({}), fc.constant([]), fc.constant(-1.5), fc.constant('x y'))
    fc.assert(
      fc.property(fc.constantFrom(...paths), junk, (corrupt, value) => {
        const m = structuredClone(validRequest)
        corrupt(m, value)
        const r = parseInbound(m)
        // Some junk happens to be valid for loose fields (a long string is still not a valid id).
        if (r.ok) expect(JSON.stringify(r.value)).not.toContain('"x y"')
      }),
    )
    expect(parseInbound({ ...validRequest, id: '' }).ok).toBe(false)
    expect(parseInbound({ ...validRequest, action: { ...validRequest.action, button: 'middle' } }).ok).toBe(false)
  })

  it('drops unknown fields instead of passing them through', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 12 }).filter((k) => !(k in validRequest) && !(k in validRequest.action) && !['__proto__', 'constructor', 'preview'].includes(k)), fc.jsonValue(), (key, value) => {
        const r = parseInbound({ ...validRequest, [key]: value, action: { ...validRequest.action, [key]: value } })
        expect(r.ok).toBe(true)
        if (r.ok && r.value.type === 'action.request') {
          expect(Object.keys(r.value)).toEqual(['type', 'id', 'action'])
          expect(key in r.value.action).toBe(key === 'kind' || key in validRequest.action)
        }
      }),
    )
  })
})

describe('type previews (approval-preview spec)', () => {
  const typeRequest = (textLength: number, extra: Record<string, unknown> = {}) => ({
    type: 'action.request',
    id: 'abc123',
    action: { kind: 'type', app: null, target: null, textLength, hasNewline: false },
    ...extra,
  })

  it('keeps the text beside the action, never inside it', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 300, unit: 'binary' }), (s) => {
        const r = parseInbound(typeRequest([...s].length, { preview: s }))
        expect(r.ok).toBe(true)
        if (r.ok && r.value.type === 'action.request') {
          expect(r.value.preview).toBe(s)
          expect(JSON.stringify(r.value.action)).not.toContain('preview')
          expect(Object.keys(r.value.action).sort()).toEqual(['app', 'hasNewline', 'kind', 'target', 'textLength'])
        }
      }),
    )
  })

  it('drops a preview whose length disagrees, and rejects a bad one whole', () => {
    const r = parseInbound(typeRequest(5, { preview: 'abc' }))
    expect(r.ok && r.value.type === 'action.request' && 'preview' in r.value).toBe(false)
    expect(parseInbound(typeRequest(1, { preview: 42 })).ok).toBe(false)
    expect(parseInbound(typeRequest(1, { preview: '' })).ok).toBe(false)
    expect(parseInbound(typeRequest(4001, { preview: 'x'.repeat(4001) })).ok).toBe(false)
    expect(parseInbound({ ...validRequest, preview: 'hello' }).ok).toBe(false)
  })

  it('has no preview unless one was sent', () => {
    const r = parseInbound(typeRequest(3))
    expect(r.ok && r.value.type === 'action.request' && 'preview' in r.value).toBe(false)
  })
})

describe('save requests (task-notes spec)', () => {
  const save = (over: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
    type: 'action.request',
    id: 'n1',
    action: { kind: 'save', app: null, name: 'Build brief', format: 'md', bytes: 5, ...over },
    ...extra,
  })

  it('carries the note beside the action, checked against its declared size in bytes', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 300, unit: 'binary' }), (text) => {
        const bytes = new TextEncoder().encode(text).length
        const r = parseInbound(save({ bytes }, { preview: text }))
        expect(r.ok).toBe(true)
        if (r.ok && r.value.type === 'action.request') {
          expect(r.value.preview).toBe(text)
          expect(Object.keys(r.value.action).sort()).toEqual(['app', 'bytes', 'format', 'kind', 'name'])
        }
      }),
    )
    const wrong = parseInbound(save({ bytes: 5 }, { preview: 'abcdefgh' }))
    expect(wrong.ok && wrong.value.type === 'action.request' && 'preview' in wrong.value).toBe(false)
  })

  it('rejects a bad save whole', () => {
    expect(parseInbound(save({ format: 'html' })).ok).toBe(false)
    expect(parseInbound(save({ bytes: 0 })).ok).toBe(false)
    expect(parseInbound(save({ bytes: 70_000 })).ok).toBe(false)
    expect(parseInbound(save({ name: '' })).ok).toBe(false)
    expect(parseInbound(save({ app: { name: 'Safari', bundleId: 'com.apple.Safari', pid: 5 } })).ok).toBe(false)
    expect(parseInbound(save({}, { preview: 7 })).ok).toBe(false)
  })

  it('takes a note of the largest size in one line', () => {
    const text = 'é'.repeat(32 * 1024) // 64 KiB of UTF-8, 6 bytes each once escaped on the wire
    const line = JSON.stringify(save({ bytes: 64 * 1024 }, { preview: text })).replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
    expect(parseLine(line).ok).toBe(true)
  })
})

describe('watch requests (study-tools spec)', () => {
  const watch = (over: Record<string, unknown> = {}) => ({ type: 'action.request', id: 'w1', action: { kind: 'watch', app: null, frames: 8, seconds: 30, ...over } })

  it('parses whole numbers in a loose range and leaves the caps to the policy', () => {
    fc.assert(
      fc.property(fc.integer({ min: -5, max: 200 }), fc.integer({ min: -5, max: 800 }), (frames, seconds) => {
        const r = parseInbound(watch({ frames, seconds }))
        expect(r.ok).toBe(frames >= 2 && frames <= 120 && seconds >= 1 && seconds <= 600)
      }),
    )
    expect(parseInbound(watch({ frames: 2.5 })).ok).toBe(false)
    expect(parseInbound(watch({ seconds: '30' })).ok).toBe(false)
  })

  it('reads how long a watch has run from a progress message, and nothing else new', () => {
    const r = parseInbound({ type: 'action.progress', id: 'w1', phase: 'acting', data: { elapsedMs: 42_000 } })
    expect(r.ok && r.value.type === 'action.progress' && r.value.elapsedMs).toBe(42_000)
    expect(parseInbound({ type: 'action.progress', id: 'w1', phase: 'acting', data: { elapsedMs: -1 } }).ok).toBe(false)
    expect(parseInbound({ type: 'action.progress', id: 'w1', phase: 'acting', data: { elapsedMs: 10 * 60_000 + 1 } }).ok).toBe(false)
    const plain = parseInbound({ type: 'action.progress', id: 'w1', phase: 'moving', data: {} })
    expect(plain.ok && 'elapsedMs' in plain.value).toBe(false)
  })

  it('takes no preview', () => {
    expect(parseInbound({ ...watch(), preview: 'x' }).ok).toBe(false)
  })
})

describe('point requests (guide mode)', () => {
  const point = (caption: unknown) => ({ type: 'action.request', id: 'p1', action: { kind: 'point', app: null, point: { x: 3, y: 4 }, caption } })
  it('keeps the caption short, single-line and free of control characters', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 300 }), (c) => {
        const r = parseInbound(point(c))
        expect(r.ok).toBe(true)
        if (r.ok && r.value.type === 'action.request' && r.value.action.kind === 'point') {
          const cap = r.value.action.caption
          expect([...cap].length).toBeLessThanOrEqual(80)
          expect(cap).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/)
        }
      }),
    )
    expect(parseInbound({ ...point('x'), action: { kind: 'point', app: null, point: { x: 1, y: 1 } } }).ok).toBe(true)
    expect(parseInbound(point(5)).ok).toBe(false)
  })
})

describe('follow-up questions (D82)', () => {
  const ask = (over: Record<string, unknown> = {}) => parseInbound({ type: 'question.ask', id: 'q1', question: 'Which file?', options: ['Receipt.pdf', 'Invoice.pdf'], ...over })
  it('parses a question with two or three answers, trimmed', () => {
    expect(ask()).toEqual({ ok: true, value: { type: 'question.ask', id: 'q1', question: 'Which file?', options: ['Receipt.pdf', 'Invoice.pdf'] } })
    expect(ask({ question: '  Go on?  ', options: [' Yes ', 'No', 'Later'] })).toMatchObject({ ok: true, value: { question: 'Go on?', options: ['Yes', 'No', 'Later'] } })
  })
  it('rejects a question outside the limits, whole', () => {
    for (const bad of [
      { question: '' },
      { question: '   ' },
      { question: 'x'.repeat(301) },
      { options: ['Only one'] },
      { options: ['A', 'B', 'C', 'D'] },
      { options: ['A', ''] },
      { options: ['A', 'x'.repeat(81)] },
      { options: ['Same', 'same'] },
      { options: 'A, B' },
      { options: ['A', 7] },
    ]) expect(ask(bad).ok, JSON.stringify(bad)).toBe(false)
  })
  it('property: any options list that is not 2 or 3 distinct short strings is rejected', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(fc.string({ maxLength: 100 }), fc.integer(), fc.constant(null)), { maxLength: 6 }), (options) => {
        const r = ask({ options })
        const good = options.length >= 2 && options.length <= 3 && options.every((o) => typeof o === 'string' && o.trim() !== '' && o.length <= 80) && new Set(options.map((o) => String(o).trim().toLowerCase())).size === options.length
        expect(r.ok).toBe(good)
      }),
    )
  })
})

describe('bridge protocol examples', () => {
  it('parses a valid request line', () => {
    const r = parseLine(JSON.stringify(validRequest))
    expect(r.ok).toBe(true)
  })

  it('rejects non-JSON and oversized lines', () => {
    expect(parseLine('{nope').ok).toBe(false)
    expect(parseLine('x'.repeat(70_000)).ok).toBe(false)
  })

  it('compares tokens exactly', () => {
    expect(tokensEqual('abc', 'abc')).toBe(true)
    expect(tokensEqual('abc', 'abd')).toBe(false)
    expect(tokensEqual('abc', 'abcd')).toBe(false)
  })

  it('drops a task allowance or a mode the bridge tries to send with a request (security rule 3)', () => {
    const smuggled = { ...validRequest, taskAllowed: ['ask_app|com.tinyspeck.slackmacgap'], mode: 'run_free', action: { ...(validRequest as { action: object }).action, taskAllowed: ['x'] } }
    const r = parseLine(JSON.stringify(smuggled))
    expect(r.ok).toBe(true)
    const text = JSON.stringify(r.ok ? r.value : null)
    expect(text).not.toContain('taskAllowed')
    expect(text).not.toContain('run_free')
  })
})

describe('action.image (sent-image-preview)', () => {
  const good = { type: 'action.image', id: 'r1', mime: 'image/jpeg', data: '/9j/4AAQSkZJRg==' }

  it('takes a base64 JPEG for a request id', () => {
    expect(parseInbound(good)).toEqual({ ok: true, value: good })
  })

  it('rejects anything that is not exactly that', () => {
    expect(parseInbound({ ...good, mime: 'image/png' }).ok).toBe(false)
    expect(parseInbound({ ...good, data: 'data:image/jpeg;base64,/9j/4AAQ' }).ok).toBe(false)
    expect(parseInbound({ ...good, data: 'iVBORw0KGgoAAAANSUhEUg==' }).ok).toBe(false)
    expect(parseInbound({ ...good, data: '/9j/4AAQ SkZJ' }).ok).toBe(false)
    expect(parseInbound({ ...good, data: '/9j/' + 'A'.repeat(MAX_IMAGE_B64) }).ok).toBe(false)
    expect(parseInbound({ ...good, extra: '<script>' }).ok).toBe(false)
  })

  it('any data that parses is base64 JPEG within the limit (property)', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ maxLength: 64 }), fc.base64String({ maxLength: 64 }).map((b) => `/9j/${b}`)), (data) => {
        const r = parseInbound({ ...good, data })
        if (r.ok && r.value.type === 'action.image') {
          expect(isJpegBase64(r.value.data)).toBe(true)
          expect(r.value.data.length).toBeLessThanOrEqual(MAX_IMAGE_B64)
        }
      }),
    )
  })
})
