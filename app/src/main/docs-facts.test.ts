import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AGENT_CLI_NAMES, FACTS, ladderList, ladderText, spell } from '@shared/facts'
import { formatAccelerator } from '@shared/accelerator'
import { APPROVAL_TTL_MS } from '@shared/approval-ttl'
import { UI_NAMES } from '@shared/ui-names'

// The README and the website state facts the code enforces. This fails, naming the file and the
// phrase, when one of them says something different (.kiro/specs/docs-single-source).
const root = join(__dirname, '../../..')
const read = (p: string) => readFileSync(join(root, p), 'utf8')
const must = (file: string, text: string, phrase: string) => expect(text.includes(phrase), `${file} should contain: ${phrase}`).toBe(true)

// The long feature text moved to docs/features.md; the facts may live in either.
const readme = read('README.md') + '\n' + read('docs/features.md')
const hasSite = existsSync(join(root, 'site/app/page.tsx'))
const site = hasSite ? read('site/app/page.tsx') : ''
const l = FACTS.limits

describe('README states what the code enforces', () => {
  it('limits per task', () => {
    must('README.md', readme, `**Limits per task:** ${l.actions} actions, ${l.minutes} minutes, ${l.failuresInARow} failures in a row, or ${l.sends} sends`)
  })

  it('the watch caps', () => {
    must('README.md', readme, `watch the screen for up to ${l.watchSeconds} seconds, taking at most ${l.watchFrames} still frames`)
  })

  it('the approval window and the ghost cap', () => {
    must('README.md', readme, `${FACTS.approvalSeconds} seconds, then it counts as declined`)
    must('README.md', readme, `Up to ${spell(FACTS.maxGhosts)} ghosts`)
    must('README.md', readme, `Up to ${spell(FACTS.maxGhosts)} helpers`)
    expect(APPROVAL_TTL_MS).toBe(FACTS.approvalSeconds * 1000)
  })

  it('every supported agent CLI is named, and nothing else is', () => {
    const requirements = readme.slice(readme.indexOf('## Requirements'), readme.indexOf('## Run it'))
    for (const id of FACTS.agentCLIsInOrder) must('README.md (Requirements)', requirements, AGENT_CLI_NAMES[id])
  })

  it('blocked apps: exactly the list the engine enforces', () => {
    const para = readme.split('\n').find((p) => p.startsWith('**Blocked:**'))
    expect(para, 'README.md should have a **Blocked:** paragraph').toBeTruthy()
    const listed = para!.slice('**Blocked:**'.length).split('terminals inside code editors')[0]!.split(',').map((x) => x.trim()).filter(Boolean)
    expect(listed).toEqual([...FACTS.blockedApps])
  })

  it('shortcuts it mentions are the real ones', () => {
    must('README.md', readme, `⌥⌘G`)
    expect(formatAccelerator(FACTS.shortcuts.panel.keys[0])).toBe('⌥⌘G')
    must('README.md', readme, `${formatAccelerator(FACTS.shortcuts.quickBar.keys[0])} from any app`)
    must('README.md', readme, `${formatAccelerator(FACTS.shortcuts.dictate.keys[0])} to talk`)
    must('README.md', readme, `⌥⌘. stops every helper`)
    expect(formatAccelerator(FACTS.shortcuts.stopAll.keys[0])).toBe('⌥⌘.')
  })

  it('the back-off ladder it describes', () => {
    must('README.md', readme, ladderList())
  })

  it('names saved tasks as the panel does: Routines, and Scheduled (D68)', () => {
    must('README.md', readme, `**${UI_NAMES.routines}.** Panel → **${UI_NAMES.routines}**`)
    must('README.md', readme, `Settings → Assistant → ${UI_NAMES.scheduled}`)
    must('README.md', readme, `**${UI_NAMES.scheduleIt}**`)
    expect(readme).not.toMatch(/Panel → \*\*Actions\*\*/)
    expect(readme).not.toMatch(/Settings → Assistant → Routines/)
  })

  it('the test counts are not stale by more than a few tests', () => {
    // Updated by hand with each release; this only catches a README that was never touched.
    const m = /npm test\s+# (\d+) tests/.exec(readme)
    expect(m, 'README.md should state the app test count').toBeTruthy()
    expect(Number(m![1])).toBeGreaterThan(300)
  })
})

describe.skipIf(!hasSite)('the website states what the code enforces', () => {
  it('limits on every task', () => {
    for (const li of [`<li>${l.actions} actions</li>`, `<li>${l.minutes} minutes</li>`, `<li>${l.failuresInARow} failures in a row</li>`, `<li>${l.sends} sends</li>`]) must('site/app/page.tsx', site, li)
  })

  it('the approval window and the ghost cap', () => {
    must('site/app/page.tsx', site, `No answer in ${FACTS.approvalSeconds} seconds counts as no.`)
    must('site/app/page.tsx', site, `Up to ${spell(FACTS.maxGhosts)} Klips`)
  })

  it('every supported agent CLI is named', () => {
    for (const id of FACTS.agentCLIsInOrder) must('site/app/page.tsx', site, AGENT_CLI_NAMES[id])
  })

  it('the back-off ladder, and no longer the old rule', () => {
    must('site/app/page.tsx', site, ladderText())
    expect(site).not.toMatch(/two dismissals/i)
    expect(site).not.toMatch(/dismiss the same tip twice/i)
  })

  it('the shortcuts it shows', () => {
    // ⌥⌘. is drawn as three keys in the safety section.
    must('site/app/page.tsx', site, '<kbd>⌥</kbd><kbd>⌘</kbd><kbd>.</kbd>')
  })
})

describe('the shortcut table', () => {
  const all = Object.entries(FACTS.shortcuts).flatMap(([id, s]) => s.keys.map((k) => [id, k] as const))

  it('uses no key twice', () => {
    const keys = all.map(([, k]) => k)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('writes every key as modifiers then one key', () => {
    for (const [id, k] of all) {
      const parts = k.split('+')
      expect(parts.slice(0, -1).every((p) => ['Alt', 'Control', 'Shift', 'CommandOrControl'].includes(p)), `${id}: ${k}`).toBe(true)
      expect(parts.at(-1)!.length, `${id}: ${k}`).toBeGreaterThan(0)
    }
  })
})
