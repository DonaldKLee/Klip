/**
 * Asks each agent CLI which models it offers, and keeps the last good answer.
 *
 * Nothing here knows a model name: the lists come from the CLIs (see @shared/models), so
 * a model the CLI starts offering shows up without a KiroGo update. A list is refreshed
 * at launch, whenever the user opens a ghost's profile, and when it is older than six
 * hours. If a CLI can't be asked (offline, signed out, an older version without the
 * command), the last good list is shown with the reason.
 */

import { execFile } from 'node:child_process'
import type { BackendId } from '@shared/ipc'
import { codexDefault, parseClaudeAliases, parseCodexModels, parseKiroModels, type ModelCatalog, type ModelInfo } from '@shared/models'
import { childEnv, which } from './env'

const FRESH_MS = 6 * 60 * 60_000
const TIMEOUT_MS = 25_000

interface Source {
  bin: string
  args: string[]
  parse(stdout: string): { models: ModelInfo[]; defaultId: string | null }
}

const SOURCES: Record<BackendId, Source> = {
  kiro: {
    bin: 'kiro-cli',
    args: ['chat', '--list-models', '--format', 'json'],
    parse: (out) => {
      const models = parseKiroModels(out)
      return { models, defaultId: models.some((m) => m.id === 'auto') ? 'auto' : null }
    },
  },
  codex: {
    bin: 'codex',
    args: ['debug', 'models'],
    parse: (out) => ({ models: parseCodexModels(out), defaultId: codexDefault(out) }),
  },
  claude: {
    bin: 'claude',
    args: ['--help'],
    parse: (out) => ({ models: parseClaudeAliases(out), defaultId: null }),
  },
}

function run(bin: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { env: childEnv(), timeout: TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        // Only the last line, and only as a reason: never stored with any CLI config.
        const why = (stderr || err.message).trim().split('\n').at(-1)?.replace(/^error:\s*/i, '').slice(0, 160)
        reject(new Error(why || 'it did not answer'))
      } else resolve(stdout)
    })
  })
}

export class ModelCatalogs {
  private catalogs: Partial<Record<BackendId, ModelCatalog>>
  private inflight = new Map<BackendId, Promise<void>>()

  constructor(
    saved: unknown,
    private onChange: (all: Partial<Record<BackendId, ModelCatalog>>) => void,
  ) {
    this.catalogs = {}
    // The cache is our own earlier output, but read it defensively anyway.
    if (saved && typeof saved === 'object') {
      for (const agent of ['kiro', 'claude', 'codex'] as const) {
        const c = (saved as Record<string, ModelCatalog | undefined>)[agent]
        if (c && Array.isArray(c.models)) this.catalogs[agent] = { ...c, agent, source: c.models.length ? 'cache' : 'none' }
      }
    }
  }

  all(): Partial<Record<BackendId, ModelCatalog>> {
    return this.catalogs
  }

  get(agent: BackendId): ModelCatalog | null {
    return this.catalogs[agent] ?? null
  }

  /** Ask the CLI again if the list is stale (or always, with force). One request at a time per CLI. */
  refresh(agent: BackendId, force = false): Promise<void> {
    const current = this.catalogs[agent]
    if (!force && current && current.source === 'cli' && Date.now() - current.fetchedAt < FRESH_MS) return Promise.resolve()
    const pending = this.inflight.get(agent)
    if (pending) return pending
    const p = this.fetch(agent).finally(() => this.inflight.delete(agent))
    this.inflight.set(agent, p)
    return p
  }

  private async fetch(agent: BackendId): Promise<void> {
    const src = SOURCES[agent]
    const bin = which(src.bin)
    const previous = this.catalogs[agent]
    const keep = (error: string) => {
      this.catalogs[agent] = previous?.models.length
        ? { ...previous, source: 'cache', error }
        : { agent, models: [], defaultId: null, source: 'none', fetchedAt: Date.now(), error }
      this.onChange(this.catalogs)
    }
    if (!bin) return keep('it isn’t installed')
    try {
      const { models, defaultId } = src.parse(await run(bin, src.args))
      if (models.length === 0) return keep('its answer didn’t list any models')
      this.catalogs[agent] = { agent, models, defaultId, source: 'cli', fetchedAt: Date.now(), error: null }
      this.onChange(this.catalogs)
    } catch (err) {
      keep(err instanceof Error ? err.message : 'it did not answer')
    }
  }
}
