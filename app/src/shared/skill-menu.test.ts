import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { applySkillPick, moveActive, rankSkills, skillMenu } from './skill-menu'
import type { SkillInfo } from './skills'

const skills: SkillInfo[] = [
  { name: 'impeccable', description: 'Polish a frontend interface.' },
  { name: 'pdf', description: 'Read, merge and split PDF files.' },
  { name: 'deep-research', description: 'Research a topic across sources.' },
  { name: 'docs', description: 'Editable documents people share.' },
  { name: 'import-memory', description: 'Import a memory export.' },
]
const names = (list: SkillInfo[]) => list.map((s) => s.name)

const nameArb = fc.stringMatching(/^[a-z0-9](?:[a-z0-9-]{0,20}[a-z0-9])?$/)
const skillArb = fc.record({ name: nameArb, description: fc.string({ minLength: 1, maxLength: 60 }) })
const skillsArb = fc.array(skillArb, { maxLength: 20 })

describe('skillMenu', () => {
  it('opens on a "/" that starts the message, with every skill for an empty query', () => {
    const m = skillMenu('/', 1, skills)
    expect(m.open).toBe(true)
    expect(m.query).toBe('')
    expect(names(m.matches)).toEqual(names(skills))
  })

  it('allows whitespace before the "/"', () => {
    const m = skillMenu('  /pd', 5, skills)
    expect(m).toMatchObject({ open: true, query: 'pd', start: 2, end: 5 })
    expect(names(m.matches)).toEqual(['pdf'])
  })

  it('stays closed when "/" is not first, or the caret is outside the first word', () => {
    expect(skillMenu('hi /pdf', 7, skills).open).toBe(false)
    expect(skillMenu('/pdf now', 8, skills).open).toBe(false)
    expect(skillMenu('/pdf', 0, skills).open).toBe(false)
    expect(skillMenu('', 0, skills).open).toBe(false)
  })

  it('stays closed for a path or anything a skill name can’t hold', () => {
    expect(skillMenu('/Users/me', 3, skills).open).toBe(false)
    expect(skillMenu('/a.b', 2, skills).open).toBe(false)
  })

  it('takes the query up to the caret, and the token to the next whitespace', () => {
    const m = skillMenu('/docs fix this', 3, skills)
    expect(m).toMatchObject({ open: true, query: 'do', start: 0, end: 5 })
  })

  it('ignores case', () => {
    expect(names(skillMenu('/PDF', 4, skills).matches)).toEqual(['pdf'])
  })

  it('shows nothing for a query that matches nothing, but stays open', () => {
    const m = skillMenu('/zzz', 4, skills)
    expect(m.open).toBe(true)
    expect(m.matches).toEqual([])
  })
})

describe('rankSkills', () => {
  it('puts name prefixes first, then names containing it, then descriptions', () => {
    // "im": impeccable and import-memory start with it; none contain it later; no description adds one.
    expect(names(rankSkills('im', skills))).toEqual(['impeccable', 'import-memory'])
    // "re": in deep-research's name, then in pdf's ("Read") and docs' ("share") descriptions.
    expect(names(rankSkills('re', skills))).toEqual(['deep-research', 'pdf', 'docs'])
    // "d": pdf and docs and deep-research by name; docs and deep-research start with it.
    expect(names(rankSkills('d', skills))).toEqual(['deep-research', 'docs', 'pdf', 'impeccable'])
  })

  it('lists a name seen twice only once, the first one', () => {
    const twice = [...skills, { name: 'pdf', description: 'another copy' }]
    expect(rankSkills('pdf', twice)).toEqual([skills[1]])
  })

  it('returns only skills from the input, each once, all of them for an empty query', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 6 }), skillsArb, (q, list) => {
        const r = rankSkills(q, list)
        expect(new Set(names(r)).size).toBe(r.length)
        for (const s of r) expect(list).toContain(s)
        if (q === '') expect(names(r)).toEqual([...new Set(names(list))])
      }),
    )
  })

  it('is stable: every result is in a tier no worse than the next one, and input order is kept within a tier', () => {
    const tierOf = (q: string, s: SkillInfo) => {
      const n = s.name.toLowerCase()
      const ql = q.toLowerCase()
      return n.startsWith(ql) ? 0 : n.includes(ql) ? 1 : 2
    }
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z0-9-]{0,4}$/), skillsArb, (q, list) => {
        const r = rankSkills(q, list)
        for (let i = 1; i < r.length; i++) {
          const a = tierOf(q, r[i - 1]!)
          const b = tierOf(q, r[i]!)
          expect(a).toBeLessThanOrEqual(b)
          if (a === b) expect(list.indexOf(r[i - 1]!)).toBeLessThan(list.indexOf(r[i]!))
        }
        // The same input always ranks the same way.
        expect(rankSkills(q, list)).toEqual(r)
      }),
    )
  })
})

describe('applySkillPick', () => {
  it('replaces the "/word" with "/name " and puts the caret after it', () => {
    const text = '/do'
    expect(applySkillPick(text, skillMenu(text, 3, skills), 'docs')).toEqual({ text: '/docs ', caret: 6 })
  })

  it('keeps what follows the word, and drops whitespace before the "/"', () => {
    const text = '  /im  polish the form'
    const m = skillMenu(text, 5, skills)
    expect(applySkillPick(text, m, 'impeccable')).toEqual({ text: '/impeccable polish the form', caret: 12 })
  })

  it('always yields text that starts with "/<name> ", with the caret right after it', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 8 }).map((s) => s.replace(/\S/g, ' ')), fc.stringMatching(/^[a-zA-Z0-9-]{0,8}$/), fc.string({ maxLength: 30 }), nameArb, fc.nat(), (lead, word, after, name, c) => {
        const rest = after === '' || /^\s/.test(after) ? after : ` ${after}`
        const text = `${lead}/${word}${rest}`
        const start = lead.length
        const caret = start + 1 + (c % (word.length + 1))
        const m = skillMenu(text, caret, [{ name, description: 'x' }])
        expect(m.open).toBe(true)
        const r = applySkillPick(text, m, name)
        expect(r.text.startsWith(`/${name} `)).toBe(true)
        expect(r.caret).toBe(name.length + 2)
      }),
    )
  })
})

describe('the query never matches across whitespace', () => {
  it('holds for any draft and caret', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 30 }), fc.nat(), (text, c) => {
        const m = skillMenu(text, c % (text.length + 1), skills)
        if (!m.open) return
        expect(/\s/.test(m.query)).toBe(false)
        expect(/\s/.test(text.slice(m.start, m.end))).toBe(false)
        expect(text[m.start]).toBe('/')
        expect(text.slice(0, m.start).trim()).toBe('')
      }),
    )
  })

  it('closes once a space follows the word and the caret is past it', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z0-9-]{0,8}$/), fc.constantFrom(' ', '\n', '\t'), fc.stringMatching(/^[a-z]{0,5}$/), (word, ws, tail) => {
        const text = `/${word}${ws}${tail}`
        for (let c = word.length + 2; c <= text.length; c++) expect(skillMenu(text, c, skills).open).toBe(false)
      }),
    )
  })
})

describe('moveActive', () => {
  it('wraps both ways, and starts at the top or bottom from nothing', () => {
    expect(moveActive(0, 1, 3)).toBe(1)
    expect(moveActive(2, 1, 3)).toBe(0)
    expect(moveActive(0, -1, 3)).toBe(2)
    expect(moveActive(-1, 1, 3)).toBe(0)
    expect(moveActive(-1, -1, 3)).toBe(2)
    expect(moveActive(5, 1, 3)).toBe(0)
    expect(moveActive(0, 1, 0)).toBe(-1)
  })

  it('always lands on a row', () => {
    fc.assert(
      fc.property(fc.integer({ min: -3, max: 10 }), fc.constantFrom(-1, 1), fc.integer({ min: 1, max: 10 }), (a, d, n) => {
        const r = moveActive(a, d, n)
        expect(r).toBeGreaterThanOrEqual(0)
        expect(r).toBeLessThan(n)
      }),
    )
  })
})
