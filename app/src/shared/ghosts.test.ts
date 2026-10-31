import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { HALLOWEEN_NAMES, LOOKS, MAX_GHOSTS, pickIdentity, type LookId } from './ghosts'

describe('ghost identity properties', () => {
  it('names and looks stay unique, and there are never more than five ghosts', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), { maxLength: 12 }), (rolls) => {
        const ghosts: { name: string; look: LookId }[] = []
        for (const r of rolls) {
          const next = pickIdentity(ghosts, () => r)
          if (ghosts.length >= MAX_GHOSTS) expect(next).toBeNull()
          else {
            expect(next).not.toBeNull()
            ghosts.push(next!)
          }
        }
        expect(ghosts.length).toBeLessThanOrEqual(MAX_GHOSTS)
        expect(new Set(ghosts.map((g) => g.name)).size).toBe(ghosts.length)
        expect(new Set(ghosts.map((g) => g.look)).size).toBe(ghosts.length)
        for (const g of ghosts) expect(HALLOWEEN_NAMES).toContain(g.name)
      }),
    )
  })

  it('has enough looks for the limit', () => {
    expect(LOOKS.length).toBeGreaterThanOrEqual(MAX_GHOSTS)
  })
})
