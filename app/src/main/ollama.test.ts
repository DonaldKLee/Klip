import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { Ollama, isLoopbackUrl, modelOf, windowOf } from './ollama'

type Call = { url: string; method: string; body: unknown }
const reply = (body: unknown, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })

function server(routes: Record<string, (body: unknown) => Response | Promise<Response>>, installed = true) {
  const calls: Call[] = []
  const fetchFn = async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname
    const body = init?.body ? JSON.parse(String(init.body)) : null
    calls.push({ url, method: init?.method ?? 'GET', body })
    const h = routes[path]
    if (!h) throw new Error('connection refused')
    return h(body)
  }
  return { ollama: new Ollama(fetchFn, undefined, () => installed), calls }
}

const TAGS = { models: [{ name: 'gemma4:12b', size: 7_714_091_504 }, { name: 'klip-gemma4:12b', size: 7_714_091_504 }] }
const SHOW = (body: unknown) => reply({ capabilities: ['completion', 'vision', 'tools'], parameters: (body as { model: string }).model.startsWith('klip-') ? 'num_ctx                        32768\ntop_k 64' : 'top_k 64' })

describe('loopback only', () => {
  it('accepts this Mac and nothing else', () => {
    for (const ok of ['http://127.0.0.1:11434', 'http://localhost:11434/api', 'http://[::1]:11434']) expect(isLoopbackUrl(ok), ok).toBe(true)
    for (const bad of ['https://127.0.0.1:11434', 'http://192.168.1.5:11434', 'http://example.com', 'http://127.0.0.1.evil.com', 'http://user:pw@127.0.0.1:11434', 'http://0.0.0.0:11434', 'file:///x', '', 'not a url']) expect(isLoopbackUrl(bad), bad).toBe(false)
  })

  it('refuses to be made with another address, and never calls one', () => {
    expect(() => new Ollama(async () => reply({}), 'http://10.0.0.2:11434')).toThrow()
    fc.assert(
      fc.property(fc.webUrl(), (u) => {
        if (!isLoopbackUrl(u)) expect(() => new Ollama(async () => reply({}), u)).toThrow()
      }),
    )
  })

  it('every request goes to 127.0.0.1 and does not follow a redirect', async () => {
    const seen: RequestInit[] = []
    const o = new Ollama(async (url, init) => {
      expect(new URL(url).hostname).toBe('127.0.0.1')
      seen.push(init!)
      return reply(TAGS)
    }, undefined, () => true)
    await o.status()
    expect(seen.every((i) => i.redirect === 'error')).toBe(true)
  })
})

describe('status', () => {
  it('lists models with what each can do and the window it runs with', async () => {
    const { ollama } = server({ '/api/tags': () => reply(TAGS), '/api/show': SHOW })
    const s = await ollama.status()
    expect(s).toMatchObject({ installed: true, running: true })
    expect(s.models.map((m) => [m.name, m.tools, m.vision, m.window])).toEqual([['gemma4:12b', true, true, null], ['klip-gemma4:12b', true, true, 32768]])
  })

  it('says installed but not running when the server does not answer, and never throws', async () => {
    expect(await server({}, true).ollama.status()).toEqual({ installed: true, running: false, models: [] })
    expect(await server({}, false).ollama.status()).toEqual({ installed: false, running: false, models: [] })
    expect(await server({ '/api/tags': () => reply('nope', 500) }).ollama.status()).toMatchObject({ running: false })
  })

  it('a model whose details cannot be read is listed with no abilities, so it is never picked for an agent', async () => {
    const { ollama } = server({ '/api/tags': () => reply(TAGS), '/api/show': () => reply('garbage') })
    const s = await ollama.status()
    expect(s.models.every((m) => !m.tools && !m.vision && m.window === null)).toBe(true)
  })

  it('ignores malformed entries and caps the list (property)', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.anything(), { maxLength: 80 }), async (junk) => {
        const { ollama } = server({ '/api/tags': () => reply({ models: junk }), '/api/show': SHOW })
        const s = await ollama.status()
        expect(s.models.length).toBeLessThanOrEqual(50)
        for (const m of s.models) expect(m.name).toMatch(/^[A-Za-z0-9][A-Za-z0-9._\-/:]*$/)
      }),
      { numRuns: 40 },
    )
  })

  it('refuses a reply that is too big', async () => {
    const big = 'x'.repeat(3 * 1024 * 1024)
    expect(await server({ '/api/tags': () => reply(big) }).ollama.status()).toMatchObject({ running: false, models: [] })
  })
})

describe('parsing', () => {
  it('reads the window from the parameter text', () => {
    expect(windowOf('num_ctx                        32768\ntemperature 1')).toBe(32768)
    expect(windowOf('temperature 1')).toBeNull()
    expect(windowOf('xnum_ctx 5')).toBeNull()
    expect(windowOf(5)).toBeNull()
    expect(modelOf({ name: '../x' }, {})).toBeNull()
    expect(modelOf({ name: 'a:b', size: -5 }, { capabilities: ['tools', 7] })).toEqual({ name: 'a:b', sizeBytes: 0, tools: true, vision: false, window: null })
  })
})

describe('pull', () => {
  const ndjson = (lines: unknown[]) => reply(lines.map((l) => JSON.stringify(l)).join('\n') + '\n')

  it('reports progress as it streams and finishes', async () => {
    const { ollama, calls } = server({ '/api/pull': () => ndjson([{ status: 'pulling manifest' }, { status: 'pulling abc', total: 100, completed: 25 }, { status: 'pulling abc', total: 100, completed: 100 }, { status: 'success' }]) })
    const seen: number[] = []
    const r = await ollama.pull('gemma4:12b', (p) => p.fraction !== null && seen.push(p.fraction), new AbortController().signal)
    expect(r).toEqual({ ok: true })
    expect(seen).toEqual([0.25, 1])
    expect(calls[0]!.body).toEqual({ model: 'gemma4:12b', stream: true })
  })

  it('passes on the server’s own error, bounded', async () => {
    const { ollama } = server({ '/api/pull': () => ndjson([{ status: 'pulling manifest' }, { error: 'pull model manifest: file does not exist'.padEnd(500, '!') }]) })
    const r = await ollama.pull('nope:1b', () => {}, new AbortController().signal)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.length).toBeLessThanOrEqual(200)
  })

  it('a name that is not a model name never reaches the server', async () => {
    const { ollama, calls } = server({ '/api/pull': () => ndjson([]) })
    for (const bad of ['', '-x', 'a b', '../x', 'a\nb']) expect((await ollama.pull(bad, () => {}, new AbortController().signal)).ok).toBe(false)
    expect(calls).toEqual([])
  })

  it('can be cancelled', async () => {
    const ctrl = new AbortController()
    const o = new Ollama(async (_u, init) => {
      ctrl.abort()
      if (init?.signal?.aborted) throw new Error('aborted')
      return reply({})
    }, undefined, () => true)
    expect(await o.pull('gemma4:12b', () => {}, ctrl.signal)).toEqual({ ok: false, error: 'Cancelled.' })
  })
})

describe('prepare', () => {
  it('makes a copy with a 32K window from the original and leaves the original alone', async () => {
    const { ollama, calls } = server({ '/api/create': () => reply({ status: 'success' }) })
    expect(await ollama.prepare('gemma4:12b')).toEqual({ ok: true, name: 'klip-gemma4:12b' })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.body).toEqual({ model: 'klip-gemma4:12b', from: 'gemma4:12b', parameters: { num_ctx: 32768 }, stream: false })
  })

  it('says what went wrong, and refuses a bad name', async () => {
    expect(await server({ '/api/create': () => reply({ error: 'model not found' }, 404) }).ollama.prepare('x:1b')).toEqual({ ok: false, error: 'model not found' })
    expect((await server({}).ollama.prepare('a;b')).ok).toBe(false)
    expect((await server({}).ollama.prepare('gemma4:12b')).ok).toBe(false)
  })

  it('never removes or overwrites a model: the only calls Klip makes are these', async () => {
    const { ollama, calls } = server({ '/api/tags': () => reply(TAGS), '/api/show': SHOW, '/api/create': () => reply({ status: 'success' }), '/api/pull': () => reply('{"status":"success"}\n') })
    await ollama.status()
    await ollama.prepare('gemma4:12b')
    await ollama.pull('gemma4:12b', () => {}, new AbortController().signal)
    for (const c of calls) expect(['GET', 'POST']).toContain(c.method)
    expect(new Set(calls.map((c) => new URL(c.url).pathname))).toEqual(new Set(['/api/tags', '/api/show', '/api/create', '/api/pull']))
  })
})

describe('direct jobs and unloading (D75)', () => {
  it('sends a small, trimmed request: one-line instruction, no tools, a sized window, a short keep-alive', async () => {
    const { ollama, calls } = server({ '/api/chat': () => reply({ message: { role: 'assistant', content: 'Sure, here is the summary:\n- Builds were slow\n- Caching fixed it' } }) })
    const page = ['Menu', 'Accept all cookies', 'How we cut our build time in half', 'Our builds took 20 minutes.', 'We cached the dependencies.', '© 2026 Example'].join('\n')
    const r = await ollama.job('klip-gemma4:12b', 'summarize', page)
    expect(r).toEqual({ ok: true, text: '- Builds were slow\n- Caching fixed it' })
    const body = calls[0]!.body as { messages: { role: string; content: string }[]; options: { num_ctx: number; num_predict: number }; keep_alive: string; tools?: unknown }
    expect(body.tools).toBeUndefined()
    expect(body.keep_alive).toBe('30s')
    expect(body.options.num_ctx).toBe(2048)
    expect(body.options.num_predict).toBeLessThanOrEqual(200)
    expect(body.messages[0]!.content.split('. ').length).toBe(1)
    expect(body.messages[1]!.content).not.toMatch(/cookies|Menu|©/)
  })

  it('never throws, and says so when the model doesn’t answer', async () => {
    const { ollama } = server({})
    expect(await ollama.job('klip-gemma4:12b', 'summarize', 'Some text that is long enough to keep.')).toEqual({ ok: false, error: 'The local model didn’t answer in time.' })
    expect((await ollama.job('not a model!', 'word', 'x')).ok).toBe(false)
  })

  it('unloads with keep_alive 0, and a failure is quiet', async () => {
    const { ollama, calls } = server({ '/api/generate': () => reply({ done: true }) })
    await ollama.unload('klip-gemma4:12b')
    expect(calls[0]!.body).toEqual({ model: 'klip-gemma4:12b', keep_alive: 0 })
    await expect(server({}).ollama.unload('klip-gemma4:12b')).resolves.toBeUndefined()
  })
})
