/**
 * What the first-run screen shows, decided by pure functions: which step is open, what each
 * done step says, whether the practice finale is next. The component only draws it.
 */

import type { AppSnapshot, BackendId, BackendInfo } from './ipc'

export type StepId = 'ai' | 'tools' | 'data'
export type StepState = 'done' | 'active' | 'todo' | 'failed'

export interface SetupStepView {
  id: StepId
  state: StepState
  title: string
  /** The one line a done step collapses to. */
  summary: string | null
}

export interface SetupView {
  steps: SetupStepView[]
  /** The step to expand: the first that is not done. null when all are done. */
  open: StepId | null
  /** 1-based, for "Step 2 of 3". */
  position: number
  /** All done and the practice is still on offer. */
  finale: 'practice' | 'out_of_limit' | null
}

export function setupView(snap: AppSnapshot, out = false): SetupView {
  const s = snap.setup
  const backend = s.backends.find((b) => b.id === s.selected)
  const aiOk = Boolean(backend?.installed && !backend.problem)
  const ai: SetupStepView = aiOk
    ? { id: 'ai', state: 'done', title: `${backend!.name} is ready`, summary: `${backend!.name} is ready` }
    : { id: 'ai', state: backend?.installed ? 'failed' : s.checking ? 'active' : 'todo', title: 'Connect an AI app', summary: null }

  const preparing = s.ghostHandsProgress != null
  const toolsFailed = Boolean(s.ghostHandsProblem)
  const toolsDone = !toolsFailed && !preparing && !(s.checking && !s.permissions)
  const tools: SetupStepView = toolsDone
    ? { id: 'tools', state: 'done', title: 'Desktop tools are ready', summary: 'Desktop tools are ready' }
    : { id: 'tools', state: toolsFailed ? 'failed' : 'active', title: 'Desktop tools', summary: null }

  const data: SetupStepView = s.disclosureAccepted
    ? { id: 'data', state: 'done', title: 'Where your data goes', summary: 'You’ve seen where your data goes' }
    : { id: 'data', state: 'todo', title: 'Where your data goes', summary: null }

  const steps = [ai, tools, data]
  const first = steps.findIndex((x) => x.state !== 'done')
  const allDone = first === -1
  return {
    steps,
    open: allDone ? null : steps[first]!.id,
    position: allDone ? 3 : first + 1,
    finale: allDone && s.practice === 'offered' ? (out ? 'out_of_limit' : 'practice') : null,
  }
}

/**
 * Whether the setup screen shows. Not set up: yes. Set up with the practice on offer: only the
 * run in which the user went through setup, and only until they pick (the finale). An existing
 * install that is already set up goes straight to the chat, where the practice card waits.
 */
export function showsSetup(snap: AppSnapshot, seen: { sawSetup: boolean; finaleSeen: boolean }, out = false): boolean {
  const v = setupView(snap, out)
  return v.open !== null || (v.finale !== null && seen.sawSetup && !seen.finaleSeen)
}

// ---- failures --------------------------------------------------------------

export type SetupCause = 'network' | 'disk' | 'blocked' | 'other'

/** Sort a failure by cause from the output of the tool that failed. First match wins. */
export function causeOf(output: string): SetupCause {
  if (/ENOSPC|No space left/i.test(output)) return 'disk'
  if (/ENOTFOUND|ECONNRESET|ETIMEDOUT|network|dns|Failed to fetch|Could not resolve|error sending request|connection (refused|reset|timed out)/i.test(output)) return 'network'
  if (/EACCES|EPERM|Operation not permitted|quarantine|Gatekeeper|Permission denied/i.test(output)) return 'blocked'
  return 'other'
}

export const CAUSE_MESSAGES: Record<SetupCause, string> = {
  network: 'Klip couldn’t download its desktop tools. Check your internet connection.',
  disk: 'There isn’t enough free space to set up the desktop tools.',
  blocked: 'Something on this Mac blocked the desktop tools from starting.',
  other: 'The desktop tools didn’t start.',
}

// ---- progress --------------------------------------------------------------

export interface PrepareProgress {
  phase: 'python' | 'install' | 'start'
  done: number | null
  total: number | null
}

/**
 * Fold one line of `uv sync` output into the progress. "Downloading <pkg>" raises the total and
 * " Downloaded <pkg>" the done count, so the bar is determinate once packages start coming. A
 * line it does not know leaves the progress as it was. Returns null for a line that shows
 * nothing is being built (the environment is up to date).
 */
export function foldSyncLine(prev: PrepareProgress | null, line: string): PrepareProgress | null {
  const t = line.trim()
  const start = prev ?? null
  if (/^Using CPython|^Downloading cpython|^Installed Python|^Creating virtual environment/i.test(t)) return { phase: 'python', done: null, total: null }
  const downloading = /^Downloading\s+(?!cpython)\S+/i.test(t)
  const downloaded = /^Downloaded\s+\S+/i.test(t)
  if (downloading || downloaded || /^Building\s|^Built\s/i.test(t)) {
    const cur = start ?? { phase: 'install' as const, done: null, total: null }
    const total = (cur.total ?? 0) + (downloading ? 1 : 0)
    const done = (cur.done ?? 0) + (downloaded ? 1 : 0)
    return { phase: 'install', done: total > 0 ? Math.min(done, total) : null, total: total > 0 ? total : null }
  }
  if (/^Prepared\s|^Installed\s+\d+/i.test(t) && start) return { phase: 'start', done: null, total: null }
  return start
}

export const PHASE_WORDS: Record<PrepareProgress['phase'], string> = {
  python: 'Getting Python…',
  install: 'Installing desktop tools…',
  start: 'Starting…',
}

/** After this long, the screen says it happens once and needs the internet. */
export const SLOW_PREPARE_MS = 20_000

// ---- which AI app first ----------------------------------------------------

/** Kiro first, unless another app is already installed and Kiro is not. */
export function recommended(backends: readonly BackendInfo[]): BackendId {
  const kiro = backends.find((b) => b.id === 'kiro')
  if (kiro?.installed) return 'kiro'
  return backends.find((b) => b.installed)?.id ?? 'kiro'
}
