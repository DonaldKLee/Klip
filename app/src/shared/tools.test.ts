import { describe, expect, it } from 'vitest'
import { TOOLS, isLookMode, toolInfo, visibleTools } from './tools'

describe('tools list', () => {
  it('has unique ids and names, and every explanation is a single short line', () => {
    expect(new Set(TOOLS.map((t) => t.id)).size).toBe(TOOLS.length)
    expect(new Set(TOOLS.map((t) => t.name)).size).toBe(TOOLS.length)
    for (const t of TOOLS) {
      expect(t.help).not.toMatch(/\n/)
      expect(t.help.length).toBeLessThanOrEqual(90)
      expect(t.help.endsWith('.')).toBe(true)
    }
  })

  it('keeps the settings first, then the modes, in one fixed order', () => {
    expect(TOOLS.map((t) => t.id)).toEqual(['remote', 'guide', 'glance', 'breakdown', 'study', 'crew'])
    expect(TOOLS.filter((t) => t.kind === 'setting').map((t) => t.id)).toEqual(['remote', 'guide'])
  })

  it('shows Team up only with its lab on', () => {
    expect(visibleTools(false).map((t) => t.id)).not.toContain('crew')
    expect(visibleTools(true).map((t) => t.id)).toContain('crew')
    expect(visibleTools(true).map((t) => t.id).slice(0, 5)).toEqual(visibleTools(false).map((t) => t.id))
  })

  it('knows which modes only look', () => {
    expect(['glance', 'breakdown', 'study'].every((id) => isLookMode(id as 'glance'))).toBe(true)
    expect(isLookMode('crew')).toBe(false)
    expect(isLookMode(null)).toBe(false)
    expect(toolInfo('guide').kind).toBe('setting')
  })
})
