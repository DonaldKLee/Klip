import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// A renderer that starts reading something a projection removed must fail here, not on a user's screen.
// (shared/project.ts removes these for the overlay and the quick bar.)
describe('what the overlay and quick bar actually read', () => {
  const REMOVED_FROM_PROACTIVE = ['offRecord', 'recipes', 'recent', 'learned', 'cards']
  const REMOVED_FROM_SNAPSHOT = ['crew', 'models']
  const here = join(__dirname, '../renderer')
  const sources = (dir: string) =>
    readdirSync(dir)
      .filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.test.ts'))
      .map((f) => [f, readFileSync(join(dir, f), 'utf8')] as const)

  it('never touch a field the projection removes', () => {
    for (const dir of [join(here, 'overlay'), join(here, 'quickbar')]) {
      for (const [file, text] of sources(dir)) {
        for (const f of REMOVED_FROM_PROACTIVE) expect(text, `${file} reads proactive.${f}`).not.toMatch(new RegExp(`proactive\\.${f}\\b`))
        for (const f of REMOVED_FROM_SNAPSHOT) expect(text, `${file} reads snap.${f}`).not.toMatch(new RegExp(`snap\\??\\.${f}\\b`))
      }
    }
  })

  it('the overlay never reads the skill list, which its projection empties', () => {
    for (const [file, text] of sources(join(here, 'overlay'))) expect(text, `${file} reads skills`).not.toMatch(/skills|SkillMenu/)
    for (const name of ['ApprovalPreview.tsx', 'describe.ts', 'icons.tsx', 'useMood.ts', 'useSnapshot.ts']) {
      expect(readFileSync(join(here, 'shared', name), 'utf8'), `${name} reads skills`).not.toMatch(/skills|SkillMenu/)
    }
  })

  it('and the shared helpers they use read nothing the projection removed', () => {
    for (const [file, text] of sources(join(here, 'shared'))) {
      if (!/useMood|setup|RemoteToggle/.test(file)) continue
      for (const f of REMOVED_FROM_SNAPSHOT) expect(text, `${file} reads snap.${f}`).not.toMatch(new RegExp(`snap\\??\\.${f}\\b`))
    }
  })
})
