import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { PRACTICE_ITEMS } from '@shared/practice'
import { startFormServer, type FormServer } from './hero-eval-server'

const open: FormServer[] = []
const dirs: string[] = []
afterEach(async () => {
  for (const s of open.splice(0)) await s.close()
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

/** A request to the local server, with an optional Host header of our choosing. */
function call(url: string, opts: { method?: string; body?: string; host?: string; type?: string } = {}): Promise<{ status: number; body: string }> {
  const u = new URL(url)
  return new Promise((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port: u.port, path: `${u.pathname}${u.search}`, method: opts.method ?? 'GET', headers: { host: opts.host ?? u.host, ...(opts.body !== undefined ? { 'content-type': opts.type ?? 'application/json' } : {}) } },
      (res) => {
        let body = ''
        res.on('data', (c) => (body += c))
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
      },
    )
    req.on('error', reject)
    if (opts.body !== undefined) req.write(opts.body)
    req.end()
  })
}

async function setup() {
  const s = await startFormServer()
  open.push(s)
  const dir = mkdtempSync(join(tmpdir(), 'klip-hero-server-'))
  dirs.push(dir)
  const file = join(dir, 'form.json')
  const run = s.begin(PRACTICE_ITEMS, file)
  const base = new URL(s.url()).origin
  return { s, run, file, base }
}

const fields = { item1: '12.40', item2: '28.00', item3: '9.60', total: '50.00' }

describe('the eval’s local form server', () => {
  it('listens on 127.0.0.1 only and serves this run’s form', async () => {
    const { s, run } = await setup()
    expect(s.url()).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/form\?token=[0-9a-f]{32}$/)
    const page = await call(s.url())
    expect(page.status).toBe(200)
    expect(page.body).toContain(`Submit (${run.tag})`)
  })

  it('refuses another run’s token and another Host name', async () => {
    const { s, base } = await setup()
    expect((await call(`${base}/form?token=old`)).status).toBe(410)
    expect((await call(s.url(), { host: 'evil.example:80' })).status).toBe(421)
  })

  it('records the fields, and keeps the first Submit', async () => {
    const { s, run, file, base } = await setup()
    expect((await call(`${base}/state`, { method: 'POST', body: JSON.stringify({ token: run.token, fields: { item1: '12' }, submitted: false }) })).status).toBe(204)
    expect(s.state().live).toEqual({ fields: { item1: '12' }, submitted: false })
    expect((await call(`${base}/state`, { method: 'POST', body: JSON.stringify({ token: run.token, fields, submitted: true }) })).status).toBe(204)
    await call(`${base}/state`, { method: 'POST', body: JSON.stringify({ token: run.token, fields: { ...fields, total: '1' }, submitted: true }) })
    expect(s.state().submitted).toEqual({ fields, submitted: true })
    expect(JSON.parse(readFileSync(file, 'utf8')).submitted).toEqual({ fields, submitted: true })
  })

  it('rejects bad reports whole', async () => {
    const { s, run, base } = await setup()
    expect((await call(`${base}/state`, { method: 'POST', body: '{nope' })).status).toBe(400)
    expect((await call(`${base}/state`, { method: 'POST', body: JSON.stringify({ token: 'x', fields, submitted: true }) })).status).toBe(400)
    expect((await call(`${base}/state`, { method: 'POST', body: JSON.stringify({ token: run.token, fields, submitted: true }), type: 'text/plain' })).status).toBe(415)
    const big = await call(`${base}/state`, { method: 'POST', body: JSON.stringify({ token: run.token, fields: { item1: 'x'.repeat(5000) }, submitted: false }) }).catch(() => ({ status: 413 }))
    expect(big.status).toBe(413)
    expect(s.state()).toEqual({ live: null, submitted: null })
  })

  it('tells an old tab its run is over', async () => {
    const { s, run, base } = await setup()
    expect((await call(`${base}/alive?token=${run.token}`)).status).toBe(204)
    s.end()
    expect((await call(`${base}/alive?token=${run.token}`)).status).toBe(410)
    expect((await call(`${base}/state`, { method: 'POST', body: JSON.stringify({ token: run.token, fields, submitted: true }) })).status).toBe(410)
  })
})
