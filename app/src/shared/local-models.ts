/**
 * Local models (docs/22-local-models.md, D71). Which kind of work runs on a model on this Mac and
 * which on the agent's own AI app, and whether a model is fit for a job. Pure: Klip's main process
 * holds the facts (what is installed, how a task was started) and asks here; the model never
 * chooses, and nothing a page or a file says can change the answer (security rule 6).
 */

import { fitsInMemory } from './local-jobs'

export const PRIVACY_KINDS = ['habits', 'offers', 'looking', 'work'] as const
export type PrivacyKind = (typeof PRIVACY_KINDS)[number]

/** The first three are about the user, not about the task: they use a local model by default. */
export const PRIVATE_KINDS: readonly PrivacyKind[] = ['habits', 'offers', 'looking']

export function isPrivateKind(k: PrivacyKind): boolean {
  return PRIVATE_KINDS.includes(k)
}

/** `prefer_local`: use one if there is one. `only_local`: never leave this Mac. `agent`: the agent's own AI app. */
export const ROUTE_CHOICES = ['prefer_local', 'only_local', 'agent'] as const
export type RouteChoice = (typeof ROUTE_CHOICES)[number]

export type Routes = Record<PrivacyKind, RouteChoice>

/**
 * Habits and offers are background work: it is fine if they are slow, and they are about the person, so they use a
 * local model when there is one. Looking is something the user asked for, so it uses their AI app by default.
 */
export const DEFAULT_ROUTES: Routes = { habits: 'prefer_local', offers: 'prefer_local', looking: 'agent', work: 'agent' }

/** Choosing the AI app for this kind warns, because it normally runs on a local model. */
export function warnsOnCloud(k: PrivacyKind): boolean {
  return DEFAULT_ROUTES[k] !== 'agent'
}

/** What Klip may ask a local model to do. A model without tools cannot run an agent. */
export interface Need {
  tools: boolean
  vision: boolean
}

export interface LocalModel {
  name: string
  sizeBytes: number
  tools: boolean
  vision: boolean
  /** The memory window the model runs with, in tokens, if its settings say. null: the server's default, which is often small. */
  window: number | null
}

export interface Availability {
  /** The `ollama` program or app is on this Mac. */
  installed: boolean
  /** The Ollama server answers on this Mac. */
  running: boolean
  models: LocalModel[]
}

export const NO_LOCAL: Availability = { installed: false, running: false, models: [] }

/** An agent run needs a window this big: its tool list and a screen's text fill a small one at once. */
export const MIN_AGENT_WINDOW = 32_768
export const PREPARED_WINDOW = 32_768
export const PREPARED_PREFIX = 'klip-'

/** The model Klip suggests installing. One constant, easy to change. */
export const RECOMMENDED = { name: 'gemma4:12b', sizeLabel: 'about 7.7 GB', blurb: 'Can use tools and read images.' } as const

/** Where to get Ollama. */
export const OLLAMA_DOWNLOAD_URL = 'https://ollama.com/download'

/** Agent CLIs that can be pointed at a local model. Kiro CLI cannot. */
export const LOCAL_CAPABLE_AGENTS: readonly string[] = ['claude', 'codex']

/** The agent CLI a "Local" agent runs through: the first installed one that can point at a local model. */
export function localAgentFor(backends: readonly { id: string; installed: boolean }[]): string | null {
  return LOCAL_CAPABLE_AGENTS.find((id) => backends.some((b) => b.id === id && b.installed)) ?? null
}

/** An agent set to Local runs every kind of work on this Mac or not at all: its routes are all Local only. */
export function routesFor(routes: Routes, local: boolean): Routes {
  return local ? { habits: 'only_local', offers: 'only_local', looking: 'only_local', work: 'only_local' } : routes
}

export function canRunLocally(agent: string | null): boolean {
  return agent !== null && LOCAL_CAPABLE_AGENTS.includes(agent)
}

export type Unfit = 'no_tools' | 'no_vision' | 'small_window'

export function suitability(m: LocalModel, need: Need): { ok: true } | { ok: false; reason: Unfit } {
  if (need.tools && !m.tools) return { ok: false, reason: 'no_tools' }
  if (need.vision && !m.vision) return { ok: false, reason: 'no_vision' }
  if (need.tools && (m.window === null || m.window < MIN_AGENT_WINDOW)) return { ok: false, reason: 'small_window' }
  return { ok: true }
}

/** The copy of a model that Klip makes with a bigger window. */
export function preparedName(name: string): string {
  return name.startsWith(PREPARED_PREFIX) ? name : `${PREPARED_PREFIX}${name}`
}

export function isPrepared(name: string): boolean {
  return name.startsWith(PREPARED_PREFIX)
}

/** The model to use: the one the user chose if it fits, else the best that does (a prepared one first), else null. */
export function pickModel(models: readonly LocalModel[], chosen: string | null, need: Need): LocalModel | null {
  const fits = models.filter((m) => suitability(m, need).ok)
  const mine = chosen === null ? undefined : fits.find((m) => m.name === chosen || m.name === preparedName(chosen))
  if (mine) return mine
  return [...fits].sort((a, b) => Number(isPrepared(b.name)) - Number(isPrepared(a.name)) || a.sizeBytes - b.sizeBytes)[0] ?? null
}

export type Notice = 'get_local' | 'start_ollama' | 'prepare' | 'agent_cannot' | 'no_vision' | 'low_memory'

export type Route = { where: 'local'; model: string } | { where: 'agent'; notice: Notice | null } | { where: 'blocked'; reason: Notice }

/**
 * Where a kind of work runs. A private kind on "Local only" is never `agent`; it is `blocked`
 * when nothing local can do it. "Local when installed" falls back to the AI app with a notice,
 * once, so the user knows why and how to fix it. Work on "My AI app" says nothing.
 */
/**
 * `memoryBytes`: the Mac's memory. When given, a model whose weights plus its agent window would
 * take more than its share (local-jobs.ts) is not used, so a local run can't make the Mac swap (D75).
 */
export function resolveRoute(kind: PrivacyKind, routes: Routes, avail: Availability, agent: string | null, need: Need, chosen: string | null = null, memoryBytes: number | null = null): Route {
  const choice = routes[kind]
  if (choice === 'agent') return { where: 'agent', notice: null }
  const why = (): Notice => {
    if (!canRunLocally(agent)) return 'agent_cannot'
    if (!avail.installed) return 'get_local'
    if (!avail.running) return 'start_ollama'
    if (avail.models.length === 0) return 'get_local'
    // Something is installed but none fits: say what is missing.
    if (need.vision && avail.models.every((m) => !m.vision)) return 'no_vision'
    return 'prepare'
  }
  let tooBig = false
  if (canRunLocally(agent) && avail.running) {
    const model = pickModel(avail.models, chosen, need)
    if (model && (memoryBytes === null || fitsInMemory(model.sizeBytes, model.window ?? MIN_AGENT_WINDOW, memoryBytes))) return { where: 'local', model: model.name }
    tooBig = model !== null
  }
  const reason = tooBig ? 'low_memory' : why()
  if (choice === 'only_local') return { where: 'blocked', reason }
  return { where: 'agent', notice: isPrivateKind(kind) ? reason : null }
}

/** The kind of work a task is, from how Klip started it. Never from the model. */
export function kindOf(task: { glance?: boolean; breakdown?: boolean; tappedOffer?: boolean; habit?: boolean }): PrivacyKind {
  if (task.habit) return 'habits'
  if (task.tappedOffer) return 'offers'
  if (task.glance || task.breakdown) return 'looking'
  return 'work'
}

/** The jobs an agent can hand to a model, and whether a small local model can do each (docs/22, phase 3). */
export const JOBS = { classify: true, summarize: true, word: true, describe_image: true, plan: false, act: false } as const
export type Job = keyof typeof JOBS

/** Which model a delegated job runs on: light jobs follow the kind of work, heavy ones follow the Work setting. */
export function delegation(job: Job, kind: PrivacyKind, routes: Routes, avail: Availability, agent: string | null, chosen: string | null = null): Route {
  const need: Need = { tools: !JOBS[job], vision: job === 'describe_image' }
  return resolveRoute(JOBS[job] ? kind : 'work', routes, avail, agent, need, chosen)
}

// ---- words ---------------------------------------------------------------------------------

export const KIND_WORDS: Record<PrivacyKind, { name: string; reason: string }> = {
  habits: { name: 'Habits', reason: 'What Klip learns about how you use your Mac.' },
  offers: { name: 'Offers', reason: 'A tapped offer from something Klip noticed, like a stuck window or a copied tracking number.' },
  looking: { name: 'Looking', reason: 'About my screen, Break this down and Hey Klip. You asked for these, so they use your AI app unless you change it.' },
  work: { name: 'Everything else', reason: 'Normal chat, and Remote control driving your apps. Long tasks are hardest for a small model.' },
}

export const CHOICE_WORDS: Record<RouteChoice, string> = { prefer_local: 'Local when installed', only_local: 'Local only', agent: 'My AI app' }

export const FINE_PRINT =
  'A local model runs on your Mac, so what it reads never leaves it. Habits and offers use one when you have it: they run in the background, so it doesn’t matter if they are slow, and they are about you, not about a task you asked for. When you ask Klip to look at your screen, it uses your AI app, because you chose to share it. Local models are smaller, so they are slower and make more mistakes on long tasks. Klip talks to a local model only on this Mac.'

/** Said at the top of the Local models page, in plain words. */
export const SPEED_WARNING = 'Local models run on your Mac’s own chip. They can be slow and slow your computer down, and work best on a fast Mac with 16 GB or more.'

export const DOWNLOAD_NOTE = 'Downloads from Ollama’s library. It is the only time Klip asks Ollama to go online, and it happens only when you press Download.'

export const NOTICE_WORDS: Record<Notice, string> = {
  get_local: 'This ran on your AI app. A local model would keep it on your Mac.',
  start_ollama: 'Ollama is installed but not running, so this ran on your AI app. Open Ollama to keep it on your Mac.',
  prepare: 'You have a local model, but it needs one step to work with agents, so this ran on your AI app.',
  agent_cannot: 'This agent’s AI app can’t run on a local model, so this ran on it. Claude Code and Codex can.',
  no_vision: 'Your local model can’t read images, so this ran on your AI app.',
  low_memory: 'Your local model needs more memory than this Mac can spare for it, so this ran on your AI app. A smaller model would fit.',
}

export const BLOCKED_WORDS: Record<Notice, string> = {
  get_local: 'Local only is on and there is no local model yet, so nothing was sent. Get one in Settings → Local models.',
  start_ollama: 'Local only is on, and Ollama isn’t running. Open Ollama, then try again.',
  prepare: 'Local only is on, and your local model needs one step to work with agents. Settings → Local models has it.',
  agent_cannot: 'Local only is on, and this agent’s AI app can’t run on a local model. Pick Claude Code or Codex for it.',
  no_vision: 'Local only is on, and your local model can’t read images, so nothing was sent.',
  low_memory: 'Local only is on, and your local model needs more memory than this Mac can spare for it, so nothing was sent. Pick a smaller model in Settings → Local models.',
}

/** What the warning says when a private kind is switched to the AI app. */
export function warningFor(kind: PrivacyKind, company: string): string | null {
  if (!warnsOnCloud(kind)) return null
  return `${KIND_WORDS[kind].name} sends what Klip noticed to ${company} when it runs on your AI app. A local model keeps it on your Mac.`
}

export function need(kind: PrivacyKind, withImages: boolean): Need {
  return { tools: true, vision: withImages && kind === 'looking' }
}

export function modelFacts(m: LocalModel): string {
  const bits = [m.tools ? 'Can use tools' : 'No tools', m.vision ? 'reads images' : 'no images']
  if (m.window !== null) bits.push(`${Math.round(m.window / 1024)}K window`)
  return `${bits.join(', ')}.`
}

export const UNFIT_WORDS: Record<Unfit, string> = {
  no_tools: 'Can’t use tools, so it can’t run an agent.',
  no_vision: 'Can’t read images.',
  small_window: 'Needs one step to work with agents: Make it ready.',
}

// ---- stored settings ------------------------------------------------------------------------

export interface LocalPrefs {
  routes: Routes
  /** The model the user chose; null: Klip picks. */
  model: string | null
}

export const DEFAULT_LOCAL_PREFS: LocalPrefs = { routes: DEFAULT_ROUTES, model: null }

export function parseLocalPrefs(v: unknown): LocalPrefs {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const r = (o.routes && typeof o.routes === 'object' ? o.routes : {}) as Record<string, unknown>
  const routes = { ...DEFAULT_ROUTES }
  for (const k of PRIVACY_KINDS) if (typeof r[k] === 'string' && (ROUTE_CHOICES as readonly string[]).includes(r[k] as string)) routes[k] = r[k] as RouteChoice
  const model = typeof o.model === 'string' && o.model.length > 0 && o.model.length <= 120 && MODEL_NAME.test(o.model) ? o.model : null
  return { routes, model }
}

/** Ollama model names: letters, digits and . _ - / : only. */
export const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._\-/:]{0,119}$/

export function isModelName(v: unknown): v is string {
  return typeof v === 'string' && MODEL_NAME.test(v)
}

export function isRouteChoice(v: unknown): v is RouteChoice {
  return typeof v === 'string' && (ROUTE_CHOICES as readonly string[]).includes(v)
}

export function isPrivacyKind(v: unknown): v is PrivacyKind {
  return typeof v === 'string' && (PRIVACY_KINDS as readonly string[]).includes(v)
}
