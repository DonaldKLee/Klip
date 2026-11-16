import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// docs/21 round 1 #2, #8 and #9: these were CSS-only bugs, so the check is on the CSS.
describe('switches and radios have an on state (docs/21 round 1)', () => {
  const read = (p: string) => readFileSync(join(__dirname, '../renderer', p), 'utf8')
  it('#2 a switch that is on looks on', () => {
    expect(read('panel/styles/03-composer-and-approval.css')).toMatch(/\.switch input:checked/)
  })
  it('#8 the on colour has its own token in both appearances', () => {
    expect(read('styles/glass.css').match(/--switch-on:/g)!.length).toBeGreaterThanOrEqual(2)
  })
  it('#9 the chosen option of a segmented control is marked', () => {
    expect(read('panel/styles/03-composer-and-approval.css')).toMatch(/\.segmented__opt:has\(input:checked\)/)
  })
})
