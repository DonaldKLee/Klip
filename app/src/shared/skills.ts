/**
 * The user's own agent skills (Agent Skills standard: a folder with a SKILL.md). Each agent
 * CLI already finds its own skills; Klip lists them so the user can see what a ghost knows,
 * and makes "/name" at the start of a message reach the CLI as a skill call.
 *
 * Skills add instructions only. They never change what a ghost may do: Klip's tool list
 * for each CLI stays the same (no shell, no file writes), and every desktop action still
 * goes through the policy engine. Pure: no Node or DOM.
 */
import type { BackendId } from './backend-id'

export interface SkillInfo {
  name: string
  description: string
}

/**
 * Where each CLI keeps the user's skills, relative to the home folder. Each holds
 * `<name>/SKILL.md`; a `*` segment stands for every folder there. Claude Code keeps skills
 * synced from the Claude app under `skills/synced/<account>/`, and synced plugins' skills
 * under `plugins/synced/<account>/<plugin>/skills/`.
 */
export const SKILL_DIRS: Record<BackendId, readonly string[]> = {
  claude: ['.claude/skills', '.claude/skills/synced/*', '.claude/plugins/synced/*/*/skills'],
  codex: ['.agents/skills', '.codex/skills'],
  kiro: ['.kiro/skills'],
}

/** The standard's limits: lowercase letters, digits and hyphens, at most 64; a description of at most 1024. */
const NAME = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/
export const MAX_DESCRIPTION = 1024
/** More than this many per CLI are not listed (the CLI still has them). */
export const MAX_SKILLS = 200

/**
 * A SKILL.md's name and description, from its YAML front matter. Only the two plain fields
 * are read; anything else (scripts, tools) is ignored. null when it isn't a valid skill.
 */
export function parseSkill(text: string, folder: string): SkillInfo | null {
  if (!text.startsWith('---')) return null
  const end = text.indexOf('\n---', 3)
  if (end < 0) return null
  const fields = new Map<string, string>()
  for (const line of text.slice(3, end).split('\n')) {
    const m = /^([a-z-]+):\s*(.*)$/.exec(line.trimEnd())
    if (m) fields.set(m[1]!, unquote(m[2]!))
  }
  const name = fields.get('name') || folder
  const description = (fields.get('description') ?? '').replace(/\s+/g, ' ').trim()
  if (!NAME.test(name) || !description) return null
  return { name, description: description.slice(0, MAX_DESCRIPTION) }
}

function unquote(v: string): string {
  const t = v.trim()
  if (t.length >= 2 && ((t[0] === '"' && t.endsWith('"')) || (t[0] === "'" && t.endsWith("'")))) return t.slice(1, -1)
  return t
}

/**
 * "/impeccable polish the form" → the skill and the rest of the message, when it names one
 * of the user's skills. Anything else (a path like /Users/…, an unknown word) is a normal message.
 */
export function splitSkillCall(text: string, names: ReadonlySet<string>): { name: string; rest: string } | null {
  const m = /^\/([a-z0-9][a-z0-9-]*)(?:\s+([\s\S]*))?$/.exec(text.trim())
  if (!m || !names.has(m[1]!)) return null
  return { name: m[1]!, rest: (m[2] ?? '').trim() }
}

/** How each CLI is asked for a skill: Claude Code and Kiro CLI take "/name", Codex mentions it as "$name". */
export function skillCommand(agent: BackendId, name: string): string {
  return agent === 'codex' ? `$${name}` : `/${name}`
}
