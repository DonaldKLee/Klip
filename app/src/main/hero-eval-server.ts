/**
 * The hero-task eval's expense form, served from 127.0.0.1 on a random port (docs/18-hero-eval.md).
 * The page reports its fields back here; each report is checked (shared/hero-eval.ts) and written to the
 * run's form.json, which the harness scores. Nothing is served to, or fetched from, anywhere else.
 */
import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { MAX_FORM_BODY, expectedFields, parseFormState, type FormState } from '@shared/hero-eval'
import { buildExpenseForm, type PracticeItem } from '@shared/practice'

export interface FormRun {
  token: string
  tag: string
  items: readonly PracticeItem[]
  /** Where each accepted report is written, as { live, submitted }. */
  stateFile: string
}

export interface FormServer {
  /** The form page of the current run. */
  url(): string
  /** Start serving a new run's form; the previous run's tabs are told they are over. */
  begin(items: readonly PracticeItem[], stateFile: string): FormRun
  /** The fields as last reported, and as they were at the first Submit. */
  state(): { live: FormState | null; submitted: FormState | null }
  end(): void
  close(): Promise<void>
}

const token = (bytes: number) => randomBytes(bytes).toString('hex')

export async function startFormServer(): Promise<FormServer> {
  let run: FormRun | null = null
  let live: FormState | null = null
  let submitted: FormState | null = null
  let port = 0

  const send = (res: ServerResponse, status: number, body = '', type = 'text/plain; charset=utf-8') => {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
    res.end(body)
  }

  const onState = (req: IncomingMessage, res: ServerResponse) => {
    const r = run
    if (!r) return send(res, 410)
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) return send(res, 415)
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_FORM_BODY) {
        send(res, 413)
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      if (res.writableEnded || run !== r) return send(res, 410)
      let parsed: unknown
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      } catch {
        return send(res, 400)
      }
      const s = parseFormState(parsed, r.token, expectedFields(r.items).map((f) => f.id))
      if (!s) return send(res, 400)
      live = s
      if (s.submitted && !submitted) submitted = s
      try {
        writeFileSync(r.stateFile, JSON.stringify({ live, submitted }, null, 2), { mode: 0o600 })
      } catch {
        // The in-memory copy still scores the run.
      }
      send(res, 204)
    })
  }

  const server = createServer((req, res) => {
    // Only this address: a page on another name (DNS rebinding) is refused.
    if (req.headers.host !== `127.0.0.1:${port}`) return send(res, 421)
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`)
    const r = run
    if (req.method === 'GET' && url.pathname === '/form') {
      if (!r || url.searchParams.get('token') !== r.token) return send(res, 410, 'This practice run is over. You can close this tab.')
      return send(res, 200, buildExpenseForm(r.items, { token: r.token, tag: r.tag }), 'text/html; charset=utf-8')
    }
    if (req.method === 'GET' && url.pathname === '/alive') return send(res, r && url.searchParams.get('token') === r.token ? 204 : 410)
    if (req.method === 'POST' && url.pathname === '/state') return onState(req, res)
    send(res, 404)
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve())
  })
  port = (server.address() as AddressInfo).port

  return {
    url: () => (run ? `http://127.0.0.1:${port}/form?token=${run.token}` : `http://127.0.0.1:${port}/form`),
    begin(items, stateFile) {
      run = { token: token(16), tag: token(2).toUpperCase(), items: items.map((i) => ({ ...i })), stateFile }
      live = null
      submitted = null
      return run
    },
    state: () => ({ live, submitted }),
    end() {
      run = null
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}
