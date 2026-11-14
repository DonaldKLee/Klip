import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DIRECT_JOBS, INPUT_BUDGET, MAX_DIRECT_WINDOW, MEMORY_SHARE, MIN_WINDOW, OUTPUT_CAP, cleanReply, estimateTokens, fitsInMemory, jobOptions, trimForJob } from './local-jobs'

const job = fc.constantFrom(...DIRECT_JOBS)

describe('direct local jobs', () => {
  it('never sends more than the job’s budget, for any text', () => {
    fc.assert(
      fc.property(job, fc.string({ maxLength: 40_000 }), (j, text) => {
        expect(estimateTokens(trimForJob(text, j))).toBeLessThanOrEqual(INPUT_BUDGET[j] + 2)
      }),
    )
  })

  it('only removes: every kept line was in the input', () => {
    fc.assert(
      fc.property(job, fc.array(fc.string({ maxLength: 120 }), { maxLength: 60 }), (j, lines) => {
        const text = lines.join('\n')
        const norm = text.replace(/[\t ]+/g, ' ')
        for (const l of trimForJob(text, j).split('\n').filter(Boolean)) expect(norm).toContain(l)
      }),
    )
  })

  it('drops menus, cookie banners and repeats from a page', () => {
    const page = ['Menu', 'Home', 'Accept all cookies', 'How we cut our build time in half', 'Our builds took 20 minutes.', 'Our builds took 20 minutes.', 'We cached the dependencies and split the tests.', '© 2026 Example']
    expect(trimForJob(page.join('\n'), 'summarize')).toBe('How we cut our build time in half\nOur builds took 20 minutes.\nWe cached the dependencies and split the tests.')
  })

  it('sizes the window to the input: a power of two between 2048 and 8192 that holds it when it can', () => {
    fc.assert(
      fc.property(job, fc.string({ maxLength: 40_000 }), (j, text) => {
        const input = trimForJob(text, j)
        const o = jobOptions(j, input)
        expect(o.num_ctx).toBeGreaterThanOrEqual(MIN_WINDOW)
        expect(o.num_ctx).toBeLessThanOrEqual(MAX_DIRECT_WINDOW)
        expect(Math.log2(o.num_ctx) % 1).toBe(0)
        expect(o.num_predict).toBe(OUTPUT_CAP[j])
        // A trimmed input always fits: the budgets are set under the largest window.
        expect(estimateTokens(input) + OUTPUT_CAP[j]).toBeLessThan(o.num_ctx)
      }),
    )
  })

  it('a short job uses the smallest window', () => {
    expect(jobOptions('classify', 'Is this an article? article, feed, other').num_ctx).toBe(MIN_WINDOW)
  })

  it('a model that would take more than the share of memory does not fit; an unknown size never blocks', () => {
    const gb = 1024 ** 3
    expect(fitsInMemory(7.7 * gb, 4096, 16 * gb)).toBe(true)
    expect(fitsInMemory(7.7 * gb, 32_768, 16 * gb)).toBe(false)
    expect(fitsInMemory(7.7 * gb, 32_768, 32 * gb)).toBe(true)
    expect(fitsInMemory(null, 32_768, 8 * gb)).toBe(true)
    fc.assert(
      fc.property(fc.double({ min: 1, max: 1e11, noNaN: true }), fc.integer({ min: 0, max: 131_072 }), fc.double({ min: 1, max: 1e12, noNaN: true }), (m, w, t) => {
        if (fitsInMemory(m, w, t)) expect(m).toBeLessThanOrEqual(MEMORY_SHARE * t)
      }),
    )
  })

  it('cleans a reply: no preamble, no fences, one word for classify', () => {
    expect(cleanReply('summarize', 'Sure, here is the summary:\n- a\n- b')).toBe('- a\n- b')
    expect(cleanReply('classify', 'Article.\nBecause it has paragraphs')).toBe('article')
    expect(cleanReply('word', '```\nShort line\n```')).toBe('Short line')
  })
})
