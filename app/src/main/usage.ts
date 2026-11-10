/**
 * Asks each agent CLI how much of its usage limit is used, and keeps the last good answer.
 *
 * The commands (fixed argv, no shell; output parsed by @shared/usage):
 * - Kiro CLI: `kiro-cli chat --no-interactive --output-format stream-json /usage`
 * - Claude Code: `claude -p /usage --output-format json --no-session-persistence`
 *   (a slash command: no model turn), plus `rate_limit_event`s during every turn
 * - Codex: `codex app-server`, JSON-RPC `initialize` then `account/rateLimits/read`
 *
 * Checked at launch, every ten minutes, a minute after each task (when it changed), and
 * when the user presses Check now. Commands run in Klip's own folder, never the user's.
 */

import { execFile, spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import type { BackendId } from '@shared/ipc'
import { SPEND_KEEP, mergeWindows, parseClaudeUsageText, parseCodexRateLimits, parseKiroUsage, spendPerTask, usedNow, windowMinutes, type UsageReport } from '@shared/usage'
import { childEnv, which } from './env'

const TIMEOUT_MS = 25_000
/** A check is fresh for this long; after a task, the next check waits at least MIN_GAP_MS. */
const FRESH_MS = 10 * 60_000
const MIN_GAP_MS = 60_000

type Parsed = Omit<UsageReport, 'agent' | 'fetchedAt' | 'error'>

function run(bin: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { cwd, env: childEnv(), timeout: TIMEOUT_MS, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err && !stdout) {
        const why = (stderr || err.message).trim().split('\n').at(-1)?.replace(/^error:\s*/i, '').slice(0, 160)
        reject(new Error(why || 'it did not answer'))
      } else resolve(stdout)
    })
  })
}

/** One JSON-RPC request to `codex app-server` over stdio, then the process is stopped. */
function codexRateLimits(bin: string, cwd: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ['app-server'], { cwd, env: childEnv(), stdio: ['pipe', 'pipe', 'ignore'] })
    let buffer = ''
    const done = (fn: () => void) => {
      clearTimeout(timer)
      child.kill()
      fn()
    }
    const timer = setTimeout(() => done(() => reject(new Error('it did not answer'))), TIMEOUT_MS)
    child.on('error', (e) => done(() => reject(e)))
    child.on('exit', () => done(() => reject(new Error('it stopped before answering'))))
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      buffer = (buffer + chunk).slice(-1_000_000)
      let nl: number
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        let m: { id?: unknown; result?: unknown; error?: { message?: unknown } }
        try {
          m = JSON.parse(line)
        } catch {
          continue
        }
        if (m.id !== 2) continue
        if (m.error) return done(() => reject(new Error(typeof m.error?.message === 'string' ? m.error.message.slice(0, 160) : 'it refused')))
        return done(() => resolve(m.result))
      }
    })
    const send = (msg: object) => child.stdin.write(`${JSON.stringify(msg)}\n`)
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'kirogo', version: '0.1.0' } } })
    send({ jsonrpc: '2.0', method: 'initialized' })
    send({ jsonrpc: '2.0', id: 2, method: 'account/rateLimits/read' })
  })
}

const SOURCES: Record<BackendId, { bin: string; read(bin: string, cwd: string): Promise<Parsed | null> }> = {
  kiro: { bin: 'kiro-cli', read: async (bin, cwd) => parseKiroUsage(await run(bin, ['chat', '--no-interactive', '--output-format', 'stream-json', '/usage'], cwd), Date.now()) },
  claude: { bin: 'claude', read: async (bin, cwd) => parseClaudeUsageText(await run(bin, ['-p', '/usage', '--output-format', 'json', '--no-session-persistence'], cwd)) },
  codex: { bin: 'codex', read: async (bin, cwd) => parseCodexRateLimits(await codexRateLimits(bin, cwd)) },
}

export class UsageMonitor {
  private reports: Partial<Record<BackendId, UsageReport>> = {}
  private inflight = new Map<BackendId, Promise<void>>()
  private after = new Map<BackendId, NodeJS.Timeout>()
  /** What the last few tasks cost, in points of the limit, per CLI. Memory only: it starts over each launch. */
  private spend: Partial<Record<BackendId, number[]>> = {}
  private baseline = new Map<BackendId, number | null>()
  private ended = new Map<BackendId, number>()

  constructor(
    saved: unknown,
    private cwd: string,
    private onChange: (all: Partial<Record<BackendId, UsageReport>>) => void,
  ) {
    mkdirSync(cwd, { recursive: true, mode: 0o700 })
    // Our own earlier output, read defensively anyway.
    if (saved && typeof saved === 'object') {
      for (const agent of ['kiro', 'claude', 'codex'] as const) {
        const r = (saved as Record<string, UsageReport | undefined>)[agent]
        if (r && Array.isArray(r.windows) && typeof r.fetchedAt === 'number')
          this.reports[agent] = {
            ...r,
            agent,
            // Saved before window lengths and exact reset times were kept: check again at launch.
            fetchedAt: r.windows.every((w) => typeof w?.minutes === 'number' || w?.minutes === null) ? r.fetchedAt : 0,
            windows: r.windows
              .filter((w) => w && typeof w.usedPercent === 'number' && typeof w.id === 'string' && typeof w.label === 'string')
              .slice(0, 8)
              // Reports saved before window lengths were kept.
              .map((w) => ({ ...w, minutes: typeof w.minutes === 'number' ? w.minutes : windowMinutes(w.id) })),
          }
      }
    }
  }

  all(): Partial<Record<BackendId, UsageReport>> {
    return this.reports
  }

  /** The cost of the last few tasks per CLI, for "About N tasks left". */
  spends(): Partial<Record<BackendId, number[]>> {
    return this.spend
  }

  /** Check again if the last check is stale (or always, with force). One check at a time per CLI. */
  refresh(agent: BackendId, force = false): Promise<void> {
    const r = this.reports[agent]
    if (!force && r && !r.error && Date.now() - r.fetchedAt < FRESH_MS) return Promise.resolve()
    const pending = this.inflight.get(agent)
    if (pending) return pending
    const p = this.fetch(agent).finally(() => this.inflight.delete(agent))
    this.inflight.set(agent, p)
    return p
  }

  /** A task just ended: usage changed, so check again soon (once, however many tasks end). */
  afterTask(agent: BackendId): void {
    this.ended.set(agent, (this.ended.get(agent) ?? 0) + 1)
    if (this.after.has(agent)) return
    const since = Date.now() - (this.reports[agent]?.fetchedAt ?? 0)
    this.after.set(
      agent,
      setTimeout(() => {
        this.after.delete(agent)
        void this.refresh(agent, true)
      }, Math.max(5_000, MIN_GAP_MS - since)),
    )
  }

  /** Numbers the CLI reported during a turn (Claude Code's rate_limit_event). */
  report(agent: BackendId, parsed: Parsed): void {
    this.reports[agent] = mergeWindows(this.reports[agent] ?? null, agent, parsed, Date.now())
    this.onChange(this.reports)
  }

  dispose(): void {
    for (const t of this.after.values()) clearTimeout(t)
    this.after.clear()
  }

  /** After a fresh check: the tasks that ended since the last one cost the difference, shared between them. */
  private learnSpend(agent: BackendId): void {
    const used = usedNow(this.reports[agent], Date.now())
    const cost = spendPerTask(this.baseline.get(agent) ?? null, used, this.ended.get(agent) ?? 0)
    if (cost !== null) this.spend[agent] = [...(this.spend[agent] ?? []), cost].slice(-SPEND_KEEP)
    this.baseline.set(agent, used)
    this.ended.set(agent, 0)
  }

  private async fetch(agent: BackendId): Promise<void> {
    const src = SOURCES[agent]
    const bin = which(src.bin)
    const previous = this.reports[agent]
    const keep = (error: string) => {
      this.reports[agent] = previous ? { ...previous, error } : { agent, windows: [], limited: false, plan: null, fetchedAt: Date.now(), error }
      this.onChange(this.reports)
    }
    if (!bin) return keep('it isn’t installed')
    try {
      const parsed = await src.read(bin, this.cwd)
      if (!parsed) return keep('its answer didn’t include usage')
      this.reports[agent] = { agent, ...parsed, fetchedAt: Date.now(), error: null }
      this.learnSpend(agent)
      this.onChange(this.reports)
    } catch (err) {
      keep(err instanceof Error ? err.message : 'it did not answer')
    }
  }
}
