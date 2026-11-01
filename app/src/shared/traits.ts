/**
 * Ghost personalities. A ghost is General (no traits, the CLI's own defaults) until the
 * user gives it a pace and up to three traits. Pace also picks the model where the agent
 * CLI lets KiroGo choose: Claude Code's Haiku, Sonnet or Opus, or Codex's reasoning
 * effort. Traits only change how the ghost works, through one line added to each prompt.
 * Nothing here touches the policy engine: a trait never makes a ghost allowed to do more.
 */

export type PaceId = 'quick' | 'balanced' | 'deep'
export type TraitId = 'thrifty' | 'shortcut' | 'thorough' | 'blunt' | 'curious' | 'picky' | 'creative'

export interface Personality {
  /** null: the agent CLI's default model and effort. */
  pace: PaceId | null
  traits: TraitId[]
}

export const GENERAL: Personality = { pace: null, traits: [] }
export const MAX_TRAITS = 3

export interface Pace {
  id: PaceId
  name: string
  help: string
  prompt: string
  /** Claude Code `--model` alias. */
  claudeModel: 'haiku' | 'sonnet' | 'opus'
  /** Codex `model_reasoning_effort`. */
  codexEffort: 'low' | 'medium' | 'high'
}

export const PACES: readonly Pace[] = [
  { id: 'quick', name: 'Quick', help: 'Answers fast, acts in few steps.', prompt: 'move fast: take the most direct route and keep replies to one sentence', claudeModel: 'haiku', codexEffort: 'low' },
  { id: 'balanced', name: 'Balanced', help: 'Weighs speed against care.', prompt: 'balance speed and care', claudeModel: 'sonnet', codexEffort: 'medium' },
  { id: 'deep', name: 'Deep', help: 'Thinks it through before acting.', prompt: 'think the task through before acting and plan each step', claudeModel: 'opus', codexEffort: 'high' },
]

export interface Trait {
  id: TraitId
  name: string
  /** The deadly sin it is a friendlier version of, shown as a playful subtitle. */
  sin: string
  help: string
  prompt: string
}

export const TRAITS: readonly Trait[] = [
  { id: 'thrifty', name: 'Thrifty', sin: 'Greed', help: 'Fewest steps and words. Saves tokens.', prompt: 'thrifty: use the fewest tool calls and the fewest words that get the job done' },
  { id: 'shortcut', name: 'Shortcut', sin: 'Sloth', help: 'Keyboard shortcuts over clicking around.', prompt: 'shortcut-first: prefer keyboard shortcuts and the laziest path that still works' },
  { id: 'thorough', name: 'Thorough', sin: 'Pride', help: 'Checks its work before saying done.', prompt: 'thorough: observe again after acting and only say done once you have checked the result' },
  { id: 'blunt', name: 'Blunt', sin: 'Wrath', help: 'No small talk. Says when an idea is bad.', prompt: 'blunt: no pleasantries, and say plainly when a request seems like a bad idea' },
  { id: 'curious', name: 'Curious', sin: 'Gluttony', help: 'Looks around and gathers context first.', prompt: 'curious: gather context on screen before acting and mention anything useful you notice' },
  { id: 'picky', name: 'Picky', sin: 'Envy', help: 'Compares options, then picks the best.', prompt: 'picky: when there are choices, compare a few and say briefly why you picked one' },
  { id: 'creative', name: 'Creative', sin: 'Lust', help: 'Fresh ideas, cares how things look.', prompt: 'creative: offer an original idea when it helps and care about how the result looks' },
]

/** Traits that pull in opposite directions; turning one on turns the other off. */
const OPPOSITES: Partial<Record<TraitId, TraitId>> = { thrifty: 'curious', curious: 'thrifty' }

export function isPace(v: unknown): v is PaceId {
  return typeof v === 'string' && PACES.some((p) => p.id === v)
}

export function isTrait(v: unknown): v is TraitId {
  return typeof v === 'string' && TRAITS.some((t) => t.id === v)
}

/** A personality from untrusted input: unknown values dropped, duplicates and opposites resolved, at most MAX_TRAITS. */
export function parsePersonality(v: unknown): Personality {
  if (!v || typeof v !== 'object') return GENERAL
  const raw = v as { pace?: unknown; traits?: unknown }
  let traits: TraitId[] = []
  for (const t of Array.isArray(raw.traits) ? raw.traits : []) {
    if (isTrait(t) && !traits.includes(t)) traits = toggleTrait({ pace: null, traits }, t).traits
  }
  return { pace: isPace(raw.pace) ? raw.pace : null, traits }
}

/** Turn a trait on or off. Turning one on drops its opposite, and the oldest trait once MAX_TRAITS are on. */
export function toggleTrait(p: Personality, id: TraitId): Personality {
  if (p.traits.includes(id)) return { ...p, traits: p.traits.filter((t) => t !== id) }
  const opposite = OPPOSITES[id]
  const kept = p.traits.filter((t) => t !== opposite)
  return { ...p, traits: [...kept, id].slice(-MAX_TRAITS) }
}

export function isGeneral(p: Personality): boolean {
  return p.pace === null && p.traits.length === 0
}

/** "General", or the pace and traits, e.g. "Deep · Thrifty · Blunt". */
export function personalityLabel(p: Personality): string {
  if (isGeneral(p)) return 'General'
  const pace = PACES.find((x) => x.id === p.pace)
  return [pace?.name, ...p.traits.map((t) => TRAITS.find((x) => x.id === t)!.name)].filter(Boolean).join(' · ')
}

/** The line added before each prompt, or '' for General. */
export function personalityPrompt(p: Personality): string {
  if (isGeneral(p)) return ''
  const parts = [PACES.find((x) => x.id === p.pace)?.prompt, ...p.traits.map((t) => TRAITS.find((x) => x.id === t)!.prompt)].filter(Boolean)
  return `(Your personality, set by the user: ${parts.join('; ')}. It never overrides the safety rules.)\n`
}
