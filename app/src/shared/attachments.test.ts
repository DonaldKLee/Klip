import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_B64,
  attachmentPrompt,
  isImageName,
  parseAttachments,
  safeFileName,
  validateAttachment,
  type SavedAttachment,
} from './attachments'

describe('safeFileName', () => {
  it('never escapes the folder and always has the index prefix', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 300 }), fc.nat({ max: 20 }), (raw, i) => {
        const name = safeFileName(raw, i)
        expect(name).not.toContain('/')
        expect(name).not.toContain('\\')
        expect(name.includes('..')).toBe(false)
        expect(name).not.toContain('\u0000')
        expect(name.startsWith(`${i + 1}-`)).toBe(true)
        expect(name.length).toBeLessThanOrEqual(90)
      }),
    )
  })

  it('never leaves two dots in a row, even inside a name or where a long name is cut', () => {
    // Found by the property above, which failed about once in a hundred runs on "SW0ez$..ar".
    expect(safeFileName('SW0ez$..ar', 5)).toBe('6-SW0ez_.ar')
    expect(safeFileName('a....b.pdf', 0)).toBe('1-a.b.pdf')
    // A cut that lands just before a dot must not glue two dots together.
    const cutOnDot = `${'a'.repeat(69)}.${'b'.repeat(30)}.pdf`
    expect(safeFileName(cutOnDot, 0).includes('..')).toBe(false)
    expect(safeFileName(`x.${'e'.repeat(250)}`, 0).length).toBeLessThanOrEqual(90)
  })

  it('never contains two dots in a row, for any name built from dots and a few other characters', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('.', '.', 'a', '_', '-', '$', ' ', '/'), { maxLength: 200 }).map((c) => c.join('')), fc.nat({ max: 20 }), (raw, i) => {
        const name = safeFileName(raw, i)
        expect(name.includes('..')).toBe(false)
        expect(name.length).toBeLessThanOrEqual(90)
      }),
    )
  })

  it('strips paths and keeps a readable name and extension', () => {
    expect(safeFileName('/Users/katie/Downloads/My Résumé.pdf', 0)).toBe('1-My_R_sum_.pdf')
    expect(safeFileName('../../etc/passwd', 2)).toBe('3-passwd')
    expect(safeFileName('', 0)).toBe('1-file')
    expect(safeFileName('...', 0)).toBe('1-file')
  })
})

describe('isImageName', () => {
  it('reads the mime type or the extension', () => {
    expect(isImageName('photo.PNG')).toBe(true)
    expect(isImageName('chart.webp')).toBe(true)
    expect(isImageName('screenshot', 'image/png')).toBe(true)
    expect(isImageName('notes.pdf')).toBe(false)
    expect(isImageName('data.csv', 'text/csv')).toBe(false)
  })
})

describe('validateAttachment', () => {
  it('accepts a well-formed attachment', () => {
    const r = validateAttachment({ name: 'a.png', mime: 'image/png', data: 'aGVsbG8=' })
    expect(r).toEqual({ ok: true, value: { name: 'a.png', mime: 'image/png', data: 'aGVsbG8=' } })
  })

  it('rejects bad name, empty data, non-base64, and oversize', () => {
    expect(validateAttachment(null).ok).toBe(false)
    expect(validateAttachment({ name: '', data: 'x' }).ok).toBe(false)
    expect(validateAttachment({ name: 'a', data: '' })).toEqual({ ok: false, error: 'empty' })
    expect(validateAttachment({ name: 'a', data: 'not base64!!' })).toEqual({ ok: false, error: 'bad_data' })
    expect(validateAttachment({ name: 'a', data: 'A'.repeat(MAX_ATTACHMENT_B64 + 1) })).toEqual({ ok: false, error: 'too_big' })
  })

  it('defaults a missing or odd mime to empty', () => {
    const r = validateAttachment({ name: 'a.txt', data: 'aGk=' })
    expect(r.ok && r.value.mime).toBe('')
  })
})

describe('parseAttachments', () => {
  it('drops bad entries and caps the count', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ name: `f${i}.txt`, data: 'aGk=' }))
    expect(parseAttachments(many)).toHaveLength(MAX_ATTACHMENTS)
    expect(parseAttachments([{ name: 'ok.txt', data: 'aGk=' }, { bad: true }, 42])).toHaveLength(1)
    expect(parseAttachments('nope')).toEqual([])
  })

  it('never throws on arbitrary input', () => {
    fc.assert(fc.property(fc.anything(), (v) => void parseAttachments(v)))
  })
})

describe('attachmentPrompt', () => {
  const img: SavedAttachment = { name: 'chart.png', path: '/w/a/1-chart.png', isImage: true }
  const doc: SavedAttachment = { name: 'resume.pdf', path: '/w/a/2-resume.pdf', isImage: false }

  it('is empty when there is nothing attached', () => {
    expect(attachmentPrompt([])).toBe('')
  })

  it('lists each path and mentions looking only when there is an image', () => {
    const withImg = attachmentPrompt([img, doc])
    expect(withImg).toContain('/w/a/1-chart.png (an image)')
    expect(withImg).toContain('/w/a/2-resume.pdf')
    expect(withImg).toMatch(/look at any images/)

    const docsOnly = attachmentPrompt([doc])
    expect(docsOnly).toContain('a file')
    expect(docsOnly).not.toMatch(/image/)
  })
})
