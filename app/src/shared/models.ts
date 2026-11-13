/**
 * Model choice per ghost, discovered from the agent CLIs at run time. Klip keeps no list
 * of model names, so a new model shows up as soon as the user's CLI offers it:
 * - Kiro CLI: `kiro-cli chat --list-models --format json` (the account's own list).
 * - Codex: `codex debug models` (the CLI's catalog; models marked `visibility: "list"`).
 * - Claude Code: no list command. Its `--help` names the aliases it accepts; an alias
 *   always means that family's newest model. Full model names can be typed in.
 *
 * Everything here is pure: parsers never throw and only return ids that pass
 * `isModelId`, which is the one check every id passes before it reaches a CLI.
 */

import type { BackendId } from './backend-id'

export interface ModelInfo {
  id: string
  /** Shown in the picker. */
  name: string
  description: string
  /** An alias that tracks the newest model of a family (Claude Code). */
  alias?: boolean
}

export interface ModelCatalog {
  agent: BackendId
  models: ModelInfo[]
  /** The CLI's own default, when it says which one that is. */
  defaultId: string | null
  /** Where the list came from: the CLI just now, the last good list, or nowhere. */
  source: 'cli' | 'cache' | 'none'
  fetchedAt: number
  /** Why the CLI could not be asked, if it could not. */
  error: string | null
}

/** What a ghost is set to: the CLI's default (null), or one model of one agent CLI. */
export interface ModelChoice {
  agent: BackendId
  id: string
}

const MAX_MODELS = 60
const MAX_TEXT = 200
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:/@[\]+-]{0,99}$/

/** A model id safe to hand to a CLI: one token, no spaces, quotes or shell characters. */
export function isModelId(v: unknown): v is string {
  return typeof v === 'string' && ID_RE.test(v)
}

function text(v: unknown, max = MAX_TEXT): string {
  if (typeof v !== 'string') return ''
  const t = v.replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, max - 1) + '…' : t
}

function uniqueById(models: ModelInfo[]): ModelInfo[] {
  const seen = new Set<string>()
  return models.filter((m) => !seen.has(m.id) && seen.add(m.id)).slice(0, MAX_MODELS)
}

function json(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    // Some CLIs print a line of text before the JSON.
    const start = raw.indexOf('{')
    if (start < 0) return null
    try {
      return JSON.parse(raw.slice(start))
    } catch {
      return null
    }
  }
}

function records(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)) : []
}

/** `kiro-cli chat --list-models --format json`: { models: [{ model_id, model_name, description }] }. */
export function parseKiroModels(raw: string): ModelInfo[] {
  const d = json(raw) as Record<string, unknown> | null
  const list = records(d && typeof d === 'object' ? (d.models ?? d.availableModels) : null)
  return uniqueById(
    list.flatMap((m) => {
      const id = m.model_id ?? m.modelId ?? m.id
      if (!isModelId(id)) return []
      return [{ id, name: text(m.model_name ?? m.name, 80) || id, description: text(m.description) }]
    }),
  )
}

/**
 * `codex debug models`: { models: [{ slug, display_name, description, visibility, priority }] }.
 * Only models the CLI itself lists (`visibility: "list"`, or no visibility field) are
 * offered, in the CLI's own priority order.
 */
export function parseCodexModels(raw: string): ModelInfo[] {
  const d = json(raw) as Record<string, unknown> | null
  const list = records(d && typeof d === 'object' ? (d.models ?? d.data) : Array.isArray(d) ? d : null)
  return uniqueById(
    list
      .filter((m) => m.visibility === undefined || m.visibility === 'list')
      .filter((m) => m.hidden !== true)
      .map((m, i) => ({ m, p: typeof m.priority === 'number' ? m.priority : 1000 + i }))
      .sort((a, b) => a.p - b.p)
      .flatMap(({ m }) => {
        const id = m.slug ?? m.id ?? m.model
        if (!isModelId(id)) return []
        return [{ id, name: text(m.display_name ?? m.displayName, 80) || id, description: text(m.description) }]
      }),
  )
}

/** The default Codex marks with `isDefault` (app-server shape), if any. */
export function codexDefault(raw: string): string | null {
  const d = json(raw) as Record<string, unknown> | null
  const list = records(d && typeof d === 'object' ? (d.models ?? d.data) : null)
  const def = list.find((m) => m.isDefault === true || m.is_default === true)
  const id = def?.slug ?? def?.id
  return isModelId(id) ? id : null
}

/**
 * The aliases Claude Code's `--help` names for `--model`, e.g. "(e.g. 'fable', 'opus', or
 * 'sonnet')". Reads only that option's own description.
 */
export function parseClaudeAliases(help: string): ModelInfo[] {
  const at = help.search(/--model[ =]<[^>]*>/)
  if (at < 0) return []
  const after = help.slice(at).split('\n')
  const lines = [after[0]!]
  for (const l of after.slice(1)) {
    if (/^\s{0,4}-/.test(l)) break
    lines.push(l)
  }
  const desc = lines.join(' ')
  const aliases = [...desc.matchAll(/['‘’"`]([A-Za-z][A-Za-z0-9.-]{1,30})['‘’"`]/g)].map((m) => m[1]!)
  return uniqueById(
    aliases.filter(isModelId).map((a) => ({
      id: a,
      name: a[0]!.toUpperCase() + a.slice(1),
      description: `The newest ${a[0]!.toUpperCase() + a.slice(1)} model. Updates by itself when Claude Code ships a new one.`,
      alias: true,
    })),
  )
}

export type Resolved = { id: string | null; notice: string | null }

/**
 * The model to run a turn with, or null for the CLI's default. A choice made for another
 * agent CLI never applies. A Kiro model that the account no longer offers is not sent,
 * because Kiro CLI accepts unknown ids silently; Claude Code and Codex check ids
 * themselves and say so if one is wrong.
 */
export function resolveModel(choice: ModelChoice | null, agent: BackendId, catalog: ModelCatalog | null): Resolved {
  if (!choice || choice.agent !== agent || !isModelId(choice.id)) return { id: null, notice: null }
  if (agent === 'kiro' && catalog && catalog.source !== 'none' && !catalog.models.some((m) => m.id === choice.id)) {
    return { id: null, notice: `Kiro CLI no longer offers ${choice.id}, so this turn uses Kiro’s default. Pick another model in the ghost’s profile.` }
  }
  return { id: choice.id, notice: null }
}

/** Parse what the renderer sent for a ghost's model. */
export function parseModelChoice(v: unknown): ModelChoice | null {
  if (v === null || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if ((o.agent !== 'kiro' && o.agent !== 'claude' && o.agent !== 'codex') || !isModelId(o.id)) return null
  return { agent: o.agent, id: o.id }
}

/** The display name for a choice: the catalog's name if it has one, else the id. */
export function modelName(choice: ModelChoice | null, catalog: ModelCatalog | null): string | null {
  if (!choice) return null
  return catalog?.models.find((m) => m.id === choice.id)?.name ?? choice.id
}

/** Who a bubble is from: the helper, its agent CLI and, when one is picked, its model ("Wisp · Claude Code · Sonnet"). */
export function whoLine(name: string, agent: string | null, model: string | null): string {
  return [name, agent, model].filter((p): p is string => Boolean(p && p.trim())).join(' · ')
}
