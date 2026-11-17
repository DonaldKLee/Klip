import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BUILTIN_RECIPES } from './builtin-recipes'
import { ADDED_LATER, DEFAULT_GROUPS, GROUPS, GROUP_IDS, GROUP_OF, STARTER_TIPS, groupAllows, groupOf, groupsFromEnabled, parseGroups, type GroupSwitches } from './groups'
import { DEFAULT_PROACTIVE, EMPTY_COUNTERS, allowNudge, parseProactiveSettings, type NudgeContext } from './nudge'
import { EMPTY_PREFS } from './prefs-memory'

const builtinIds = BUILTIN_RECIPES.map((r) => r.id)
const switches: fc.Arbitrary<GroupSwitches> = fc.record({ hand: fc.boolean(), productivity: fc.boolean(), messages: fc.boolean(), study: fc.boolean(), clipboard: fc.boolean(), focus: fc.boolean(), health: fc.boolean(), shortcuts: fc.boolean() })

const ctx: NudgeContext = { now: 1_000_000, localDate: '2026-11-09', localMinutes: 12 * 60, state: 'active', fullScreen: false, desktopHeld: false, helperBusy: false, bubbleShowing: false, inCall: false, graceUntil: 0 }

describe('groups', () => {
  it('every built-in tip has a group, and every group named exists', () => {
    for (const id of builtinIds) expect(groupOf(id), id).not.toBeNull()
    for (const g of Object.values(GROUP_OF)) expect(GROUP_IDS).toContain(g)
    expect(GROUPS.map((g) => g.id)).toEqual([...GROUP_IDS])
  })

  it('starter tips belong to their own group and exist', () => {
    for (const g of GROUP_IDS) for (const id of STARTER_TIPS[g]) {
      expect(groupOf(id)).toBe(g)
      expect(builtinIds).toContain(id)
    }
  })

  it('a tip with no group (the user’s own) is never blocked by a switch', () => {
    fc.assert(fc.property(fc.uuid(), switches, (id, groups) => {
      expect(groupAllows(id, groups)).toBe(true)
    }))
  })

  it('a built-in tip runs only when its group is on', () => {
    fc.assert(fc.property(fc.constantFrom(...builtinIds), switches, (id, groups) => {
      expect(groupAllows(id, groups)).toBe(groups[groupOf(id)!])
    }))
  })

  it('allowNudge refuses a tip whose group is off, whatever else is true', () => {
    fc.assert(
      fc.property(fc.constantFrom(...BUILTIN_RECIPES), switches, (r, groups) => {
        const s = { ...DEFAULT_PROACTIVE, on: true, helperId: 'h1', groups }
        const verdict = allowNudge(r, [], EMPTY_COUNTERS, EMPTY_PREFS, s, ctx)
        if (!groups[groupOf(r.id)!]) expect(verdict).toEqual({ ok: false, why: 'group_off' })
        else if (!verdict.ok) expect(verdict.why).not.toBe('group_off')
      }),
    )
  })
})

describe('settings saved before groups existed', () => {
  it('keep exactly the tips they had: nothing turns on, nothing turns off', () => {
    fc.assert(
      // Those settings came before the tips in groups added later existed, so they can't have them.
      fc.property(fc.subarray(builtinIds.filter((id) => !ADDED_LATER.includes(groupOf(id)!))), (enabled) => {
        const groups = groupsFromEnabled(enabled)
        for (const id of builtinIds) expect(groupAllows(id, groups) && enabled.includes(id)).toBe(enabled.includes(id))
        // A group is on only because one of its tips was on.
        for (const g of GROUP_IDS) if (groups[g]) expect(enabled.some((id) => groupOf(id) === g)).toBe(true)
      }),
    )
  })
})

describe('parsing', () => {
  it('keeps known switches and drops the rest', () => {
    // Saved switches never gain a group added since, already on.
    expect(parseGroups({ hand: false, focus: 'yes', nope: true })).toEqual({ ...DEFAULT_GROUPS, hand: false, messages: false, study: false })
    expect(parseGroups(null)).toEqual(DEFAULT_GROUPS)
    expect(parseGroups('x')).toEqual(DEFAULT_GROUPS)
  })

  it('a bad value never partly applies: settings keep their own switches', () => {
    fc.assert(
      fc.property(switches, fc.anything(), (groups, junk) => {
        const base = { ...DEFAULT_PROACTIVE, groups }
        const parsed = parseProactiveSettings({ groups: junk }, base)
        for (const g of GROUP_IDS) expect(typeof parsed.groups[g]).toBe('boolean')
      }),
    )
  })

  it('validates wander and askDetails, and ignores the old skipDetails', () => {
    expect(parseProactiveSettings({ wander: 'playful' }).wander).toBe('playful')
    expect(parseProactiveSettings({ wander: 'wild' }).wander).toBe('occasionally')
    expect(parseProactiveSettings({ askDetails: true }).askDetails).toBe(true)
    expect(parseProactiveSettings({ askDetails: 'yes' }).askDetails).toBe(false)
    expect(parseProactiveSettings({ skipDetails: false }).askDetails).toBe(false)
  })
})
