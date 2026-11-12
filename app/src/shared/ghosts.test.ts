import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { COSTUMES } from './achievements'
import { withoutGuide, HALLOWEEN_NAMES, LOOKS, MAX_GHOSTS, MAX_NAME_LENGTH, DESKTOP_GHOST_SIZE, changeLook, dockHome, dockSideAt, isDock, isPeek, isPeekEdge, moveItem, PEEK_EDGES, PEEK_HOVER_SHOWN, PEEK_ROTATION, PEEK_SCALE, PEEK_SHOWN, peekArea, peekEdgeAt, peekHome, peekTuck, pickIdentity, rememberLooks, validateName, visibleOnDesktop, type LookId, type RememberedLooks } from './ghosts'

type Ghost = { name: string; look: LookId; costume: string | null }
const roll = fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true })
const costumeArb = fc.option(fc.constantFrom(...COSTUMES.map((c) => c.id)))

/** A random history of opening ghosts, closing them, and changing costumes. */
const opArb = fc.oneof(
  roll.map((r) => ({ op: 'open' as const, r })),
  fc.nat(10).map((i) => ({ op: 'close' as const, i })),
  fc.tuple(fc.nat(10), costumeArb).map(([i, costume]) => ({ op: 'dress' as const, i, costume })),
)

function play(ops: fc.Arbitrary<unknown> extends never ? never : Array<{ op: string; r?: number; i?: number; costume?: string | null }>) {
  let open: Ghost[] = []
  let remembered: RememberedLooks = {}
  const history: Array<{ ghost: Ghost; before: RememberedLooks }> = []
  for (const o of ops) {
    if (o.op === 'open') {
      const before = remembered
      const id = pickIdentity(open, remembered, () => o.r!)
      if (open.length >= MAX_GHOSTS) expect(id).toBeNull()
      if (!id) continue
      open = [...open, id]
      history.push({ ghost: id, before })
    } else if (open.length > 0) {
      const g = open[o.i! % open.length]!
      if (o.op === 'close') open = open.filter((x) => x !== g)
      else open = open.map((x) => (x === g ? { ...x, costume: o.costume ?? null } : x))
    }
    remembered = rememberLooks(remembered, open as never)
  }
  return { open, remembered, history }
}

describe('ghost identity properties', () => {
  it('a color always comes back with the name and costume it had', () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 40 }), (ops) => {
        const { history } = play(ops as never)
        for (const { ghost, before } of history) {
          const known = before[ghost.look]
          if (known) expect({ name: ghost.name, costume: ghost.costume }).toEqual({ name: known.name, costume: known.costume })
        }
      }),
    )
  })

  it('every color keeps one name for life, and no two colors share a name', () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 40 }), (ops) => {
        const { history, remembered } = play(ops as never)
        const nameOf = new Map<LookId, string>()
        for (const { ghost } of history) {
          expect(nameOf.get(ghost.look) ?? ghost.name).toBe(ghost.name)
          nameOf.set(ghost.look, ghost.name)
        }
        const names = Object.values(remembered).map((r) => r!.name)
        expect(new Set(names).size).toBe(names.length)
        for (const n of names) expect(HALLOWEEN_NAMES).toContain(n)
      }),
    )
  })

  it('never more than five ghosts, never two of one color', () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 40 }), (ops) => {
        const { open } = play(ops as never)
        expect(open.length).toBeLessThanOrEqual(MAX_GHOSTS)
        expect(new Set(open.map((g) => g.look)).size).toBe(open.length)
      }),
    )
  })

  it('has enough looks for the limit', () => {
    expect(LOOKS.length).toBeGreaterThanOrEqual(MAX_GHOSTS)
  })
})

describe('renaming and hiding', () => {
  const nameArb = fc.oneof(fc.string({ maxLength: 40 }), fc.constantFrom(...HALLOWEEN_NAMES), fc.constantFrom('  Pumpkin  ', 'line\nbreak', 'a'.repeat(30)))
  const rememberedArb = fc.dictionary(fc.constantFrom<LookId>('mist', 'frost', 'ember', 'moss', 'dusk', 'rose'), fc.record({ name: fc.constantFrom(...HALLOWEEN_NAMES), costume: fc.constant(null) }))

  it('an accepted name is trimmed, short, and no other color’s', () => {
    fc.assert(
      fc.property(nameArb, fc.constantFrom<LookId>('mist', 'frost', 'ember'), rememberedArb, (raw, look, remembered) => {
        const r = validateName(raw, look, remembered as RememberedLooks)
        if (!r.ok) return
        expect(r.name).toBe(r.name.trim())
        expect(r.name.length).toBeGreaterThan(0)
        expect([...r.name].length).toBeLessThanOrEqual(MAX_NAME_LENGTH)
        expect(r.name).not.toMatch(/[\u0000-\u001f]/)
        for (const [l, id] of Object.entries(remembered)) if (l !== look) expect(id!.name.toLowerCase()).not.toBe(r.name.toLowerCase())
      }),
    )
  })

  it('a ghost using the desktop or asking is always visible, whatever was hidden', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), (hidden, hasDesktop, asking, possessing, all) => {
        const shown = visibleOnDesktop({ hidden, hasDesktop, asking, possessing }, all)
        if (asking || (hasDesktop && possessing)) expect(shown).toBe(true)
        if (!asking && !(hasDesktop && possessing) && (hidden || all)) expect(shown).toBe(false)
      }),
    )
  })

  it('a hidden agent holding the desktop stays visible for its whole task, between actions too', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.boolean(), (hidden, all, possessing) => {
        expect(visibleOnDesktop({ hidden, hasDesktop: true, asking: false, possessing, working: true }, all)).toBe(true)
        // Not holding the desktop, working alone doesn't override hiding.
        if (hidden || all) expect(visibleOnDesktop({ hidden, hasDesktop: false, asking: false, possessing: false, working: true }, all)).toBe(false)
      }),
    )
  })
})

describe('changing color', () => {
  const lookArb = fc.constantFrom(...LOOKS.map((l) => l.id))
  /** Remembered identities: some colors have one, each with its own name. */
  const rememberedArb = fc.subarray(LOOKS.map((l) => l.id)).chain((looks) =>
    fc.uniqueArray(fc.constantFrom(...HALLOWEEN_NAMES), { minLength: looks.length, maxLength: looks.length }).map((names) => {
      const r: RememberedLooks = {}
      looks.forEach((l, i) => (r[l] = { name: names[i]!, costume: null }))
      return r
    }),
  )
  const names = (r: RememberedLooks) => Object.values(r).map((id) => id!.name).sort()

  it('the ghost takes its identity to the new color, and no remembered identity is lost', () => {
    fc.assert(
      fc.property(rememberedArb, lookArb, lookArb, (remembered, from, to) => {
        fc.pre(from !== to)
        const next = changeLook(remembered, from, to)
        expect(next[to]).toEqual(remembered[from])
        expect(next[from]).toEqual(remembered[to])
        expect(names(next)).toEqual(names(remembered))
        for (const l of LOOKS) if (l.id !== from && l.id !== to) expect(next[l.id]).toEqual(remembered[l.id])
      }),
    )
  })

  it('changing back restores what was there', () => {
    fc.assert(
      fc.property(rememberedArb, lookArb, lookArb, (remembered, from, to) => {
        fc.pre(from !== to)
        expect(changeLook(changeLook(remembered, from, to), to, from)).toEqual(remembered)
      }),
    )
  })
})

describe('docking', () => {
  const area = { x: 100, y: 25, width: 1000, height: 800 }

  it('rests in the bottom corner and steps inward', () => {
    const left = [0, 1].map((i) => dockHome(area, 'left', i))
    const right = [0, 1].map((i) => dockHome(area, 'right', i))
    expect(left[0]!.x).toBeGreaterThanOrEqual(area.x)
    expect(left[1]!.x).toBeGreaterThanOrEqual(left[0]!.x + DESKTOP_GHOST_SIZE)
    expect(right[0]!.x + DESKTOP_GHOST_SIZE).toBeLessThanOrEqual(area.x + area.width)
    expect(right[1]!.x + DESKTOP_GHOST_SIZE).toBeLessThanOrEqual(right[0]!.x)
    for (const p of [...left, ...right]) expect(p.y + DESKTOP_GHOST_SIZE).toBeLessThanOrEqual(area.y + area.height)
  })

  it('picks the nearer side of the display', () => {
    expect(dockSideAt(area, 120)).toBe('left')
    expect(dockSideAt(area, 900)).toBe('right')
  })

  it('accepts only a real dock', () => {
    expect(isDock({ side: 'left', displayId: null })).toBe(true)
    expect(isDock({ side: 'up', displayId: null })).toBe(false)
    expect(isDock(null)).toBe(false)
  })
})

describe('peek mode', () => {
  const edge = fc.constantFrom(...PEEK_EDGES)
  const areaArb = fc.record({ x: fc.integer({ min: -2000, max: 2000 }), y: fc.integer({ min: 0, max: 200 }), width: fc.integer({ min: 400, max: 3000 }), height: fc.integer({ min: 400, max: 2000 }) })

  it('keeps every agent inside the work area, flush with its edge', () => {
    fc.assert(
      fc.property(areaArb, edge, fc.integer({ min: 0, max: 4 }), (area, e, slot) => {
        const p = peekHome(area, e, slot)
        expect(p.x).toBeGreaterThanOrEqual(area.x)
        expect(p.y).toBeGreaterThanOrEqual(area.y)
        expect(p.x + DESKTOP_GHOST_SIZE).toBeLessThanOrEqual(area.x + area.width)
        expect(p.y + DESKTOP_GHOST_SIZE).toBeLessThanOrEqual(area.y + area.height)
        if (e === 'bottom') expect(p.y + DESKTOP_GHOST_SIZE).toBe(area.y + area.height)
        if (e === 'top') expect(p.y).toBe(area.y)
        if (e === 'left') expect(p.x).toBe(area.x)
        if (e === 'right') expect(p.x + DESKTOP_GHOST_SIZE).toBe(area.x + area.width)
      }),
    )
  })

  it('does not stack agents on each other', () => {
    const area = { x: 0, y: 25, width: 1440, height: 875 }
    for (const e of PEEK_EDGES) {
      const spots = [0, 1, 2].map((i) => peekHome(area, e, i))
      const along = (p: { x: number; y: number }) => (e === 'bottom' || e === 'top' ? p.x : p.y)
      expect(Math.abs(along(spots[0]!) - along(spots[1]!))).toBeGreaterThanOrEqual(DESKTOP_GHOST_SIZE)
      expect(Math.abs(along(spots[1]!) - along(spots[2]!))).toBeGreaterThanOrEqual(DESKTOP_GHOST_SIZE)
    }
  })

  it('picks the edge a drop is nearest to, and a ghost placed at an edge picks that edge back', () => {
    fc.assert(
      fc.property(areaArb, edge, (area, e) => {
        // Keep the area roomy enough that the nearest edge is unambiguous.
        const p = peekHome(area, e, 0)
        const picked = peekEdgeAt(area, p.x, p.y)
        const along = e === 'bottom' || e === 'top' ? area.width : area.height
        fc.pre(along > 600)
        expect(picked).toBe(e)
      }),
    )
  })

  it('tucks right against the glass, but above a visible Dock', () => {
    const bounds = { x: 0, y: 0, width: 1440, height: 900 }
    // Menu bar on top, a hidden Dock's 4-point sliver at the bottom: both ignored.
    const hiddenDock = { x: 0, y: 25, width: 1440, height: 871 }
    expect(peekArea(bounds, hiddenDock, 'top')).toEqual(bounds)
    expect(peekArea(bounds, hiddenDock, 'bottom')).toEqual(bounds)
    // A visible Dock at the bottom: the agent peeks above it.
    const shownDock = { x: 0, y: 25, width: 1440, height: 795 }
    expect(peekArea(bounds, shownDock, 'bottom').height).toBe(820)
    expect(peekArea(bounds, shownDock, 'left')).toEqual(bounds)
    // A visible Dock on the right.
    const rightDock = { x: 0, y: 25, width: 1370, height: 875 }
    expect(peekArea(bounds, rightDock, 'right').width).toBe(1370)
  })

  it('always leaves some of a tucked agent on screen, and more on hover', () => {
    expect(peekTuck(PEEK_SHOWN)).toBeGreaterThan(peekTuck(PEEK_HOVER_SHOWN))
    expect(peekTuck(PEEK_HOVER_SHOWN)).toBeGreaterThanOrEqual(0)
    expect(PEEK_HOVER_SHOWN).toBeLessThanOrEqual((DESKTOP_GHOST_SIZE * (1 + PEEK_SCALE)) / 2)
  })

  it('turns each agent so its head points into the screen', () => {
    expect(PEEK_ROTATION).toEqual({ bottom: 0, right: -90, top: 180, left: 90 })
  })

  it('accepts only a real peek', () => {
    expect(isPeek({ edge: 'top', displayId: 3 })).toBe(true)
    expect(isPeek({ edge: 'middle', displayId: null })).toBe(false)
    expect(isPeek({ edge: 'left', displayId: 'x' })).toBe(false)
    expect(isPeek(null)).toBe(false)
    expect(isPeekEdge('bottom')).toBe(true)
    expect(isPeekEdge(7)).toBe(false)
  })
})

describe('moveItem', () => {
  it('moves an item to the index, keeping the others in order', () => {
    expect(moveItem(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b'])
    expect(moveItem(['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a'])
    expect(moveItem(['a', 'b'], 'a', 9)).toEqual(['b', 'a'])
    expect(moveItem(['a', 'b'], 'z', 0)).toEqual(['a', 'b'])
  })
})

describe('Guide me folded into Remote control (D62)', () => {
  it('a saved agent that had Guide me on comes back with Remote control off, and loses the old field', () => {
    expect(withoutGuide({ id: 'a', guide: true, lookOnly: false })).toEqual({ id: 'a', lookOnly: true })
    expect(withoutGuide({ id: 'a', guide: true })).toEqual({ id: 'a', lookOnly: true })
  })

  it('an agent without it is unchanged apart from dropping a stale false field (property)', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.option(fc.boolean(), { nil: undefined }), (look, guide) => {
        const out = withoutGuide({ id: 'a', lookOnly: look, ...(guide === undefined ? {} : { guide }) }) as { lookOnly: boolean; guide?: unknown }
        expect('guide' in out).toBe(false)
        expect(out.lookOnly).toBe(guide === true ? true : look)
      }),
    )
  })
})
