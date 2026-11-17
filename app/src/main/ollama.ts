/**
 * Klip's client for Ollama (docs/22-local-models.md, section 7.2). It talks to a server on THIS
 * Mac only: any address that is not loopback is refused, and so is a redirect. Every reply is
 * size-capped and checked field by field before use. It never removes a model, and it downloads
 * one only when the user presses Download.
 */

import { existsSync } from 'node:fs'
import { PREPARED_WINDOW, isModelName, preparedName, type Availability, type LocalModel } from '@shared/local-models'
import { JOB_PROMPTS, KEEP_ALIVE, cleanReply, jobOptions, trimForJob, type DirectJob } from '@shared/local-jobs'
import { which } from './env'

export const OLLAMA_URL = 'http://127.0.0.1:11434'
const MAX_REPLY = 2 * 1024 * 1024
const MAX_MODELS = 50
const TIMEOUT_MS = 4000
const SHOW_TIMEOUT_MS = 6000
const APP_PATHS = ['/Applications/Ollama.app', `${process.env.HOME ?? ''}/Applications/Ollama.app`]

type Fetch = (url: string, init?: RequestInit) => Promise<Response>

/** http on 127.0.0.1, ::1 or localhost, with no credentials in the address. Nothing else is ever called. */
export function isLoopbackUrl(raw: string): boolean {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return false
  }
  return u.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(u.hostname) && u.username === '' && u.password === ''
}

export interface PullProgress {
  status: string
  /** 0 to 1 when the server says how much, else null. */
  fraction: number | null
}

export type Done = { ok: true } | { ok: false; error: string }

/** A reply body read up to the cap; anything bigger is refused. */
async function readCapped(res: Response, cap = MAX_REPLY): Promise<string> {
  const reader = res.body?.getReader()
  if (!reader) return ''
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > cap) {
      await reader.cancel()
      throw new Error('reply too large')
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function json(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null)

/** `num_ctx 32768` in the model's parameter text: the window it runs with, or null. */
export function windowOf(parameters: unknown): number | null {
  if (typeof parameters !== 'string') return null
  const m = /^\s*num_ctx\s+(\d{3,7})\s*$/m.exec(parameters)
  const n = m ? Number(m[1]) : NaN
  return Number.isInteger(n) && n > 0 ? n : null
}

/** One installed model from /api/tags and /api/show, or null if either is malformed. */
export function modelOf(tag: unknown, show: unknown): LocalModel | null {
  const t = obj(tag)
  const s = obj(show)
  if (!t || typeof t.name !== 'string' || !isModelName(t.name)) return null
  const size = typeof t.size === 'number' && Number.isFinite(t.size) && t.size >= 0 ? t.size : 0
  const caps = Array.isArray(s?.capabilities) ? (s!.capabilities as unknown[]).filter((c): c is string => typeof c === 'string') : []
  return { name: t.name, sizeBytes: size, tools: caps.includes('tools'), vision: caps.includes('vision'), window: windowOf(s?.parameters) }
}

export class Ollama {
  constructor(
    private fetchFn: Fetch = (url, init) => fetch(url, init),
    private base: string = OLLAMA_URL,
    private installedHere: () => boolean = () => which('ollama') !== null || APP_PATHS.some((p) => existsSync(p)),
  ) {
    if (!isLoopbackUrl(base)) throw new Error('Klip only talks to a local model on this Mac.')
  }

  private async call(path: string, init: RequestInit, timeoutMs: number): Promise<Response> {
    const url = `${this.base}${path}`
    if (!isLoopbackUrl(url)) throw new Error('not a local address')
    const res = await this.fetchFn(url, { ...init, redirect: 'error', signal: init.signal ?? AbortSignal.timeout(timeoutMs) })
    return res
  }

  /** What is installed and whether the server answers. Never throws: a failure is "not running". */
  async status(): Promise<Availability> {
    const installed = this.installedHere()
    try {
      const res = await this.call('/api/tags', { method: 'GET' }, TIMEOUT_MS)
      if (!res.ok) return { installed, running: false, models: [] }
      const tags = obj(json(await readCapped(res)))
      const list = Array.isArray(tags?.models) ? (tags!.models as unknown[]).slice(0, MAX_MODELS) : []
      const models: LocalModel[] = []
      for (const tag of list) {
        const name = obj(tag)?.name
        if (typeof name !== 'string' || !isModelName(name)) continue
        let show: unknown = null
        try {
          const r = await this.call('/api/show', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: name }) }, SHOW_TIMEOUT_MS)
          if (r.ok) show = json(await readCapped(r))
        } catch {
          // Without its details a model is listed with no abilities, so it is never chosen for an agent run.
        }
        const m = modelOf(tag, show)
        if (m) models.push(m)
      }
      return { installed: true, running: true, models }
    } catch {
      return { installed, running: false, models: [] }
    }
  }

  /**
   * Download a model. Only the user's Download click gets here. Progress is reported as it streams;
   * the signal cancels it. The server reports its own errors in the stream, which are passed on.
   */
  async pull(name: string, onProgress: (p: PullProgress) => void, signal: AbortSignal): Promise<Done> {
    if (!isModelName(name)) return { ok: false, error: 'That is not a model name.' }
    try {
      const res = await this.call('/api/pull', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: name, stream: true }), signal }, 0)
      if (!res.ok || !res.body) return { ok: false, error: 'Ollama would not start the download. Is it running?' }
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        if (buffer.length > MAX_REPLY) return { ok: false, error: 'Ollama sent too much.' }
        let nl: number
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).trim()
          buffer = buffer.slice(nl + 1)
          const m = obj(line ? json(line) : null)
          if (!m) continue
          if (typeof m.error === 'string') return { ok: false, error: m.error.slice(0, 200) }
          const total = typeof m.total === 'number' && m.total > 0 ? m.total : 0
          const completed = typeof m.completed === 'number' && m.completed >= 0 ? m.completed : 0
          onProgress({ status: typeof m.status === 'string' ? m.status.slice(0, 60) : '', fraction: total ? Math.min(1, completed / total) : null })
        }
      }
      return { ok: true }
    } catch (err) {
      if (signal.aborted) return { ok: false, error: 'Cancelled.' }
      return { ok: false, error: err instanceof Error && err.message ? 'Ollama stopped the download.' : 'Ollama stopped the download.' }
    }
  }

  /**
   * One direct job (D75): no tools, a one-line instruction, the input already trimmed by code, a
   * window sized to it and a short keep-alive. Never throws.
   */
  async job(model: string, job: DirectJob, input: string, timeoutMs = 120_000): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
    if (!isModelName(model)) return { ok: false, error: 'That is not a model name.' }
    // A dictated message is the user's own words, so the page-boilerplate trimming ("sign in", "menu"…) must not touch it.
    const text = job === 'tidy' ? input.replace(/\s+/g, ' ').trim().slice(0, 2000) : trimForJob(input, job)
    if (!text) return { ok: false, error: 'There was nothing to read.' }
    const body = { model, stream: false, keep_alive: KEEP_ALIVE, options: jobOptions(job, text), messages: [{ role: 'system', content: JOB_PROMPTS[job] }, { role: 'user', content: text }] }
    try {
      const res = await this.call('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, timeoutMs)
      const reply = obj(json(await readCapped(res, 256 * 1024)))
      const content = obj(reply?.message)?.content
      if (!res.ok || typeof content !== 'string') return { ok: false, error: typeof reply?.error === 'string' ? reply.error.slice(0, 200) : 'The local model didn’t answer.' }
      return { ok: true, text: cleanReply(job, content) }
    } catch {
      return { ok: false, error: 'The local model didn’t answer in time.' }
    }
  }

  /**
   * Take a model out of memory now (Ollama otherwise keeps it loaded for five minutes). Klip calls
   * this when a local agent task ends. Never throws; a model that isn't loaded is fine.
   */
  async unload(model: string): Promise<void> {
    if (!isModelName(model)) return
    try {
      const res = await this.call('/api/generate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, keep_alive: 0 }) }, TIMEOUT_MS)
      await readCapped(res, 64 * 1024)
    } catch {
      // Ollama gone or busy: it unloads by itself after its own keep-alive.
    }
  }

  /**
   * Make Klip's copy of a model with a bigger memory window. It shares the weights, so it is a few
   * kilobytes. The original is untouched. Returns the copy's name.
   */
  async prepare(name: string): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
    if (!isModelName(name)) return { ok: false, error: 'That is not a model name.' }
    const copy = preparedName(name)
    try {
      const res = await this.call('/api/create', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: copy, from: name, parameters: { num_ctx: PREPARED_WINDOW }, stream: false }) }, 60_000)
      const body = obj(json(await readCapped(res, 64 * 1024)))
      if (!res.ok || typeof body?.error === 'string') return { ok: false, error: typeof body?.error === 'string' ? body.error.slice(0, 200) : 'Ollama could not make the copy.' }
      return { ok: true, name: copy }
    } catch {
      return { ok: false, error: 'Ollama could not make the copy. Is it running?' }
    }
  }
}
