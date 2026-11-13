/**
 * A bounded record of how many tokens each kind of task sends and gets back, so token cuts
 * can be measured, not guessed (docs/quality/code-quality-spec.md, section 7.1).
 *
 * Counts are the CLI's own when it reports them, else a 4-characters-a-token estimate of the
 * prompt. Nothing here records prompt text. Pure: the caller owns storage and the clock.
 */

import type { BackendId } from './backend-id'

export type LedgerFeature = 'chat' | 'glance' | 'breakdown' | 'off-record' | 'routine'

export interface LedgerEntry {
  at: number
  feature: LedgerFeature
  agent: BackendId
  /** Estimated tokens in the prompt Klip built (before the CLI adds its own system prompt). */
  promptTokens: number
  /** Tokens the CLI reported for the turn (uncached input plus output), 0 if it reported none. */
  reportedTokens: number
}

export const LEDGER_MAX = 500

/** Append, keeping the newest LEDGER_MAX. Returns a new array. */
export function record(ledger: readonly LedgerEntry[], entry: LedgerEntry): LedgerEntry[] {
  const next = [...ledger, entry]
  return next.length > LEDGER_MAX ? next.slice(next.length - LEDGER_MAX) : next
}

export interface FeatureTotals {
  feature: LedgerFeature
  tasks: number
  promptTokens: number
  reportedTokens: number
  /** Average prompt tokens per task, rounded. */
  avgPrompt: number
}

/** Totals per feature since `since`, biggest prompt spenders first. */
export function summarize(ledger: readonly LedgerEntry[], since = 0): FeatureTotals[] {
  const by = new Map<LedgerFeature, FeatureTotals>()
  for (const e of ledger) {
    if (e.at < since) continue
    const t = by.get(e.feature) ?? { feature: e.feature, tasks: 0, promptTokens: 0, reportedTokens: 0, avgPrompt: 0 }
    t.tasks++
    t.promptTokens += e.promptTokens
    t.reportedTokens += e.reportedTokens
    by.set(e.feature, t)
  }
  return [...by.values()]
    .map((t) => ({ ...t, avgPrompt: Math.round(t.promptTokens / t.tasks) }))
    .sort((a, b) => b.promptTokens - a.promptTokens)
}

/** Read a stored ledger back, dropping anything malformed instead of trusting the file. */
export function parseLedger(raw: unknown): LedgerEntry[] {
  if (!Array.isArray(raw)) return []
  const features: readonly string[] = ['chat', 'glance', 'breakdown', 'off-record', 'routine']
  const agents: readonly string[] = ['kiro', 'claude', 'codex']
  const out: LedgerEntry[] = []
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)
    const at = n(o.at), p = n(o.promptTokens), t = n(o.reportedTokens)
    if (at === null || p === null || t === null) continue
    if (typeof o.feature !== 'string' || !features.includes(o.feature)) continue
    if (typeof o.agent !== 'string' || !agents.includes(o.agent)) continue
    out.push({ at, feature: o.feature as LedgerFeature, agent: o.agent as BackendId, promptTokens: p, reportedTokens: t })
  }
  return out.slice(-LEDGER_MAX)
}
