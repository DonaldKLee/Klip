import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { MAX_DESCRIPTION, parseSkill, skillCommand, splitSkillCall } from './skills'

const md = (front: string, body = 'Do the thing.') => `---\n${front}\n---\n${body}\n`
const nameArb = fc.stringMatching(/^[a-z0-9](?:[a-z0-9-]{0,20}[a-z0-9])?$/)

describe('parseSkill', () => {
  it('reads the name and description from front matter, and nothing else', () => {
    expect(parseSkill(md('name: impeccable\ndescription: "Polish a UI."\nallowed-tools: Bash'), 'impeccable')).toEqual({ name: 'impeccable', description: 'Polish a UI.' })
  })

  it('falls back to the folder name, and rejects files that are not skills', () => {
    expect(parseSkill(md('description: Plan a morning.'), 'morning')).toEqual({ name: 'morning', description: 'Plan a morning.' })
    expect(parseSkill('# just a readme', 'x')).toBeNull()
    expect(parseSkill(md('name: Bad Name\ndescription: x'), 'x')).toBeNull()
    expect(parseSkill(md('name: ok'), 'ok')).toBeNull()
    expect(parseSkill('---\nname: open\n', 'open')).toBeNull()
  })

  it('never throws, and anything it returns fits the standard', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 3000 }), fc.string({ maxLength: 40 }), (text, folder) => {
        const r = parseSkill(text, folder)
        if (r) {
          expect(r.name).toMatch(/^[a-z0-9-]{1,64}$/)
          expect(r.description.length).toBeGreaterThan(0)
          expect(r.description.length).toBeLessThanOrEqual(MAX_DESCRIPTION)
        }
      }),
    )
  })
})

describe('splitSkillCall', () => {
  const names = new Set(['impeccable', 'morning'])

  it('splits a call to a known skill from the rest of the message', () => {
    expect(splitSkillCall('/impeccable polish the form', names)).toEqual({ name: 'impeccable', rest: 'polish the form' })
    expect(splitSkillCall('  /morning  ', names)).toEqual({ name: 'morning', rest: '' })
    expect(splitSkillCall('/impeccable\nline two', names)).toEqual({ name: 'impeccable', rest: 'line two' })
  })

  it('leaves paths, unknown words and mid-sentence mentions alone', () => {
    for (const t of ['/Users/me/file.pdf', '/unknown do it', 'use /impeccable here', '/impeccable/sub', '/impeccablex go']) expect(splitSkillCall(t, names)).toBeNull()
  })

  it('only ever names a skill the user has, and keeps every word of the rest', () => {
    fc.assert(
      fc.property(nameArb, fc.string({ maxLength: 80 }), fc.array(nameArb, { maxLength: 5 }), (name, rest, others) => {
        const known = new Set(others)
        const r = splitSkillCall(`/${name} ${rest}`, known)
        if (!known.has(name)) expect(r).toBeNull()
        else expect(r).toEqual({ name, rest: rest.trim() })
      }),
    )
  })
})

describe('skillCommand', () => {
  it('uses each CLI’s own syntax', () => {
    expect(skillCommand('claude', 'impeccable')).toBe('/impeccable')
    expect(skillCommand('kiro', 'impeccable')).toBe('/impeccable')
    expect(skillCommand('codex', 'impeccable')).toBe('$impeccable')
  })
})
