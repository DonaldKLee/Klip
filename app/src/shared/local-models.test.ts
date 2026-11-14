import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  BLOCKED_WORDS,
  DEFAULT_ROUTES,
  JOBS,
  KIND_WORDS,
  MIN_AGENT_WINDOW,
  NOTICE_WORDS,
  PRIVACY_KINDS,
  RECOMMENDED,
  ROUTE_CHOICES,
  canRunLocally,
  delegation,
  isModelName,
  isPrivateKind,
  kindOf,
  modelFacts,
  parseLocalPrefs,
  pickModel,
  preparedName,
  resolveRoute,
  localAgentFor,
  routesFor,
  suitability,
  warningFor,
  type Availability,
  type LocalModel,
  type Need,
  type Routes,
} from './local-models'

const gemma: LocalModel = { name: 'gemma4:12b', sizeBytes: 7.7e9, tools: true, vision: true, window: null }
const ready: LocalModel = { ...gemma, name: 'klip-gemma4:12b', window: 32_768 }
const textOnly: LocalModel = { name: 'tiny:1b', sizeBytes: 1e9, tools: true, vision: false, window: 32_768 }
const noTools: LocalModel = { name: 'chat:7b', sizeBytes: 4e9, tools: false, vision: false, window: 32_768 }
const up = (...models: LocalModel[]): Availability => ({ installed: true, running: true, models })
const AGENT: Need = { tools: true, vision: false }

const model = fc.record({
  name: fc.stringMatching(/^[a-z][a-z0-9]{0,10}(:[a-z0-9]{1,6})?$/),
  sizeBytes: fc.integer({ min: 1, max: 1e11 }),
  tools: fc.boolean(),
  vision: fc.boolean(),
  window: fc.option(fc.integer({ min: 512, max: 300_000 }), { nil: null }),
})
const avail = fc.record({ installed: fc.boolean(), running: fc.boolean(), models: fc.array(model, { maxLength: 5 }) })
const routes: fc.Arbitrary<Routes> = fc.record({
  habits: fc.constantFrom(...ROUTE_CHOICES),
  offers: fc.constantFrom(...ROUTE_CHOICES),
  looking: fc.constantFrom(...ROUTE_CHOICES),
  work: fc.constantFrom(...ROUTE_CHOICES),
})
const need = fc.record({ tools: fc.boolean(), vision: fc.boolean() })
const agent = fc.constantFrom('claude', 'codex', 'kiro', null)

describe('suitability', () => {
  it('an agent needs tools and a window of at least 32K; an image needs vision', () => {
    expect(suitability(gemma, AGENT)).toEqual({ ok: false, reason: 'small_window' })
    expect(suitability(ready, AGENT)).toEqual({ ok: true })
    expect(suitability(noTools, AGENT)).toEqual({ ok: false, reason: 'no_tools' })
    expect(suitability(textOnly, { tools: true, vision: true })).toEqual({ ok: false, reason: 'no_vision' })
    expect(suitability({ ...ready, window: MIN_AGENT_WINDOW - 1 }, AGENT).ok).toBe(false)
    expect(suitability(noTools, { tools: false, vision: false })).toEqual({ ok: true })
  })
})

describe('pickModel', () => {
  it('prefers the one the user chose, then a prepared one, and never one that does not fit', () => {
    expect(pickModel([gemma, ready, textOnly], 'gemma4:12b', AGENT)?.name).toBe('klip-gemma4:12b')
    expect(pickModel([gemma, ready, textOnly], 'tiny:1b', AGENT)?.name).toBe('tiny:1b')
    expect(pickModel([gemma, ready, textOnly], null, AGENT)?.name).toBe('klip-gemma4:12b')
    expect(pickModel([gemma], null, AGENT)).toBeNull()
    expect(pickModel([textOnly], null, { tools: true, vision: true })).toBeNull()
  })

  it('whatever it returns fits the need (property)', () => {
    fc.assert(
      fc.property(fc.array(model, { maxLength: 6 }), fc.option(fc.string({ maxLength: 12 }), { nil: null }), need, (models, chosen, n) => {
        const m = pickModel(models, chosen, n)
        if (m) expect(suitability(m, n).ok).toBe(true)
        else expect(models.some((x) => suitability(x, n).ok)).toBe(false)
      }),
    )
  })
})

describe('resolveRoute', () => {
  it('background work (habits, offers) runs on a local model when there is a fit one', () => {
    for (const k of ['habits', 'offers'] as const) {
      expect(resolveRoute(k, DEFAULT_ROUTES, up(ready), 'claude', AGENT)).toEqual({ where: 'local', model: 'klip-gemma4:12b' })
    }
  })

  it('what the user asks for (looking) and everything else stay on the AI app by default, without a notice', () => {
    expect(resolveRoute('looking', DEFAULT_ROUTES, up(ready), 'claude', AGENT)).toEqual({ where: 'agent', notice: null })
    expect(resolveRoute('looking', DEFAULT_ROUTES, NO_LOCAL_AVAIL(), 'claude', AGENT)).toEqual({ where: 'agent', notice: null })
    expect(resolveRoute('work', DEFAULT_ROUTES, up(ready), 'claude', AGENT)).toEqual({ where: 'agent', notice: null })
    expect(resolveRoute('work', DEFAULT_ROUTES, NO_LOCAL_AVAIL(), 'claude', AGENT)).toEqual({ where: 'agent', notice: null })
  })

  it('without a local model, private work falls back with the reason, and Local only blocks', () => {
    const cases: Array<[Availability, string]> = [
      [{ installed: false, running: false, models: [] }, 'get_local'],
      [{ installed: true, running: false, models: [] }, 'start_ollama'],
      [{ installed: true, running: true, models: [] }, 'get_local'],
      [up(gemma), 'prepare'],
    ]
    for (const [a, why] of cases) {
      expect(resolveRoute('offers', DEFAULT_ROUTES, a, 'claude', AGENT)).toEqual({ where: 'agent', notice: why })
      expect(resolveRoute('offers', { ...DEFAULT_ROUTES, offers: 'only_local' }, a, 'claude', AGENT)).toEqual({ where: 'blocked', reason: why })
    }
  })

  it('an agent whose AI app cannot run locally says so, and is blocked on Local only', () => {
    expect(resolveRoute('offers', DEFAULT_ROUTES, up(ready), 'kiro', AGENT)).toEqual({ where: 'agent', notice: 'agent_cannot' })
    expect(resolveRoute('offers', { ...DEFAULT_ROUTES, offers: 'only_local' }, up(ready), 'kiro', AGENT)).toEqual({ where: 'blocked', reason: 'agent_cannot' })
    expect(canRunLocally('claude') && canRunLocally('codex') && !canRunLocally('kiro') && !canRunLocally(null)).toBe(true)
  })

  it('a look that needs images says when the local model cannot read them', () => {
    const prefer = { ...DEFAULT_ROUTES, looking: 'prefer_local' as const }
    expect(resolveRoute('looking', prefer, up(textOnly), 'claude', { tools: true, vision: true })).toEqual({ where: 'agent', notice: 'no_vision' })
  })

  it('"My AI app" is always the AI app, with no notice (the warning is shown when it is chosen)', () => {
    fc.assert(
      fc.property(fc.constantFrom(...PRIVACY_KINDS), avail, agent, (k, a, ag) => {
        expect(resolveRoute(k, { ...DEFAULT_ROUTES, [k]: 'agent' }, a, ag, AGENT)).toEqual({ where: 'agent', notice: null })
      }),
    )
  })

  it('Local only never reaches the AI app: it is local or blocked, whatever is installed (property)', () => {
    fc.assert(
      fc.property(fc.constantFrom(...PRIVACY_KINDS), avail, agent, need, (k, a, ag, n) => {
        const r = resolveRoute(k, { ...DEFAULT_ROUTES, [k]: 'only_local' }, a, ag, n)
        expect(r.where).not.toBe('agent')
      }),
    )
  })

  it('local only when there is a running server, a capable agent and a model that fits (property)', () => {
    fc.assert(
      fc.property(fc.constantFrom(...PRIVACY_KINDS), routes, avail, agent, need, (k, rs, a, ag, n) => {
        const r = resolveRoute(k, rs, a, ag, n)
        if (r.where === 'local') {
          expect(rs[k]).not.toBe('agent')
          expect(a.running).toBe(true)
          expect(canRunLocally(ag)).toBe(true)
          const m = a.models.find((x) => x.name === r.model)!
          expect(suitability(m, n).ok).toBe(true)
        }
        if (r.where === 'blocked') expect(rs[k]).toBe('only_local')
        // A notice is only ever about private work.
        if (r.where === 'agent' && r.notice) expect(isPrivateKind(k)).toBe(true)
      }),
    )
  })

  it('every notice and block has words', () => {
    for (const n of Object.keys(NOTICE_WORDS) as Array<keyof typeof NOTICE_WORDS>) {
      expect(NOTICE_WORDS[n].length).toBeGreaterThan(10)
      expect(BLOCKED_WORDS[n].length).toBeGreaterThan(10)
      expect(NOTICE_WORDS[n] + BLOCKED_WORDS[n]).not.toMatch(/\b(ghost|helper)s?\b/i)
    }
  })
})

function NO_LOCAL_AVAIL(): Availability {
  return { installed: false, running: false, models: [] }
}

describe('kindOf', () => {
  it('sorts work by how Klip started it', () => {
    expect(kindOf({ tappedOffer: true })).toBe('offers')
    expect(kindOf({ glance: true })).toBe('looking')
    expect(kindOf({ breakdown: true })).toBe('looking')
    expect(kindOf({ habit: true })).toBe('habits')
    expect(kindOf({})).toBe('work')
    // A tapped offer that is also a look is still an offer: the stricter, more specific kind wins.
    expect(kindOf({ tappedOffer: true, glance: true })).toBe('offers')
  })
})

describe('delegation', () => {
  it('light jobs follow the kind of work, heavy ones follow the Work setting', () => {
    const rs: Routes = { ...DEFAULT_ROUTES, work: 'agent' }
    expect(delegation('classify', 'offers', rs, up(ready), 'claude')).toEqual({ where: 'local', model: 'klip-gemma4:12b' })
    expect(delegation('act', 'offers', rs, up(ready), 'claude')).toEqual({ where: 'agent', notice: null })
    expect(delegation('act', 'offers', { ...rs, work: 'prefer_local' }, up(ready), 'claude')).toEqual({ where: 'local', model: 'klip-gemma4:12b' })
    expect(delegation('describe_image', 'offers', rs, up(textOnly), 'claude').where).toBe('agent')
    expect(Object.values(JOBS).some(Boolean) && Object.values(JOBS).some((v) => !v)).toBe(true)
  })
})

describe('words and settings', () => {
  it('warns only where a local model is the default, naming the company', () => {
    expect(warningFor('habits', 'Anthropic')).toContain('Anthropic')
    expect(warningFor('offers', 'Anthropic')).toContain('Anthropic')
    // Looking is something the user asked for, and it already uses their AI app by default.
    expect(warningFor('looking', 'Anthropic')).toBeNull()
    expect(warningFor('work', 'Anthropic')).toBeNull()
    expect(DEFAULT_ROUTES).toMatchObject({ habits: 'prefer_local', offers: 'prefer_local', looking: 'agent', work: 'agent' })
    for (const k of PRIVACY_KINDS) expect(KIND_WORDS[k].reason.length).toBeGreaterThan(10)
  })

  it('describes a model in a line', () => {
    expect(modelFacts(ready)).toBe('Can use tools, reads images, 32K window.')
    expect(modelFacts(noTools)).toBe('No tools, no images, 32K window.')
  })

  it('recommends a real name and prepares a copy once', () => {
    expect(isModelName(RECOMMENDED.name)).toBe(true)
    expect(preparedName('gemma4:12b')).toBe('klip-gemma4:12b')
    expect(preparedName('klip-gemma4:12b')).toBe('klip-gemma4:12b')
  })

  it('reads stored settings strictly: bad values fall back to the defaults (property)', () => {
    expect(parseLocalPrefs(undefined)).toEqual({ routes: DEFAULT_ROUTES, model: null })
    expect(parseLocalPrefs({ routes: { habits: 'agent', work: 'only_local' }, model: 'gemma4:12b' })).toEqual({ routes: { ...DEFAULT_ROUTES, habits: 'agent', work: 'only_local' }, model: 'gemma4:12b' })
    fc.assert(
      fc.property(fc.anything(), (v) => {
        const p = parseLocalPrefs(v)
        for (const k of PRIVACY_KINDS) expect(ROUTE_CHOICES).toContain(p.routes[k])
        expect(p.model === null || isModelName(p.model)).toBe(true)
      }),
    )
  })

  it('model names cannot carry a flag, a space, a path escape or a control character', () => {
    for (const bad of ['', '-m', 'a b', 'a;b', 'a\nb', '../x', '$(x)', 'a'.repeat(121), 5, null]) expect(isModelName(bad), String(bad)).toBe(false)
    for (const good of ['gemma4:12b', 'library/gemma4:12b', 'klip-gemma4:12b', 'qwen3-coder:30b']) expect(isModelName(good), good).toBe(true)
  })
})

describe('Local agents', () => {
  it('runs through the first installed CLI that can reach a local model, never Kiro', () => {
    expect(localAgentFor([{ id: 'kiro', installed: true }, { id: 'claude', installed: true }])).toBe('claude')
    expect(localAgentFor([{ id: 'kiro', installed: true }, { id: 'claude', installed: false }, { id: 'codex', installed: true }])).toBe('codex')
    expect(localAgentFor([{ id: 'kiro', installed: true }])).toBeNull()
  })

  it('a Local agent never falls back to the cloud, for any kind of work or availability', () => {
    const kinds = ['habits', 'offers', 'looking', 'work'] as const
    fc.assert(
      fc.property(
        fc.constantFrom(...kinds),
        fc.record({ habits: fc.constantFrom('agent', 'prefer_local', 'only_local'), offers: fc.constantFrom('agent', 'prefer_local', 'only_local'), looking: fc.constantFrom('agent', 'prefer_local', 'only_local'), work: fc.constantFrom('agent', 'prefer_local', 'only_local') }) as fc.Arbitrary<Routes>,
        fc.boolean(),
        fc.boolean(),
        (kind, routes, running, hasModel) => {
          const avail: Availability = { installed: true, running, models: hasModel ? [ready] : [] }
          const r = resolveRoute(kind, routesFor(routes, true), avail, 'claude', AGENT)
          expect(r.where === 'local' || r.where === 'blocked').toBe(true)
        },
      ),
    )
  })

  it('leaves the routes alone when the agent is not Local', () => {
    const routes: Routes = { habits: 'prefer_local', offers: 'prefer_local', looking: 'agent', work: 'agent' }
    expect(routesFor(routes, false)).toBe(routes)
  })
})

describe('memory guard (D75)', () => {
  const gb = 1024 ** 3
  const big: LocalModel = { name: 'klip-gemma4:12b', sizeBytes: 7.7 * gb, tools: true, vision: true, window: 32_768 }

  it('a model too big for this Mac is not used: the AI app runs it with a notice, or Local only blocks', () => {
    const avail = up(big)
    expect(resolveRoute('offers', { habits: 'prefer_local', offers: 'prefer_local', looking: 'agent', work: 'agent' }, avail, 'claude', AGENT, null, 8 * gb)).toEqual({ where: 'agent', notice: 'low_memory' })
    expect(resolveRoute('offers', { habits: 'only_local', offers: 'only_local', looking: 'agent', work: 'agent' }, avail, 'claude', AGENT, null, 8 * gb)).toEqual({ where: 'blocked', reason: 'low_memory' })
    expect(resolveRoute('offers', { habits: 'prefer_local', offers: 'prefer_local', looking: 'agent', work: 'agent' }, avail, 'claude', AGENT, null, 32 * gb)).toEqual({ where: 'local', model: big.name })
    // Without a memory figure nothing changes.
    expect(resolveRoute('offers', { habits: 'prefer_local', offers: 'prefer_local', looking: 'agent', work: 'agent' }, avail, 'claude', AGENT)).toEqual({ where: 'local', model: big.name })
  })
})
