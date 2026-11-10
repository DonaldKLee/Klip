/**
 * Facts the README, the website and Settings all state: limits, lists, shortcuts. Every value
 * is read from the code that enforces it, never typed again here, so a document that
 * disagrees fails docs-facts.test.ts instead of misleading a reader (.kiro/specs/docs-single-source).
 */
import { APPROVAL_TTL_MS } from './approval-ttl'
import { MAX_GHOSTS } from './ghosts'
import { BACKEND_IDS } from './ipc'
import { BLOCKED_APPS, DEFAULT_POLICY } from './policy'
import { LADDER_DAYS } from './prefs-memory'
import { DEFAULT_SHORTCUTS } from './shortcuts'

/** Each blocked app once, by the name people know it by, in list order. */
const blockedNames = [...new Set(BLOCKED_APPS.map((a) => a.name))]

export const FACTS = {
  limits: {
    actions: DEFAULT_POLICY.limits.maxActionsPerTask,
    minutes: DEFAULT_POLICY.limits.maxTaskMs / 60_000,
    failuresInARow: DEFAULT_POLICY.limits.maxConsecutiveErrors,
    sends: DEFAULT_POLICY.limits.maxSendsPerTask,
    watchFrames: DEFAULT_POLICY.limits.maxWatchFrames,
    watchSeconds: DEFAULT_POLICY.limits.maxWatchSeconds,
  },
  approvalSeconds: APPROVAL_TTL_MS / 1000,
  maxGhosts: MAX_GHOSTS,
  /** How long a tip rests after each "less often", in days; past the last it is retired. */
  ladderDays: LADDER_DAYS.slice(1),
  agentCLIsInOrder: BACKEND_IDS,
  blockedApps: blockedNames,
  shortcuts: DEFAULT_SHORTCUTS,
} as const

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']

/** 5 as "five", for sentences. */
export function spell(n: number): string {
  return WORDS[n] ?? String(n)
}

const sayDays = (d: number) => (d === 1 ? 'a day' : d === 7 ? 'a week' : d === 30 ? 'a month' : `${d} days`)

/** The ladder as a list: "a day, 3 days, a week, a month". */
export function ladderList(days: readonly number[] = FACTS.ladderDays): string {
  return days.map(sayDays).join(', ')
}

/** The ladder in a sentence: "a day, 3 days, a week, then a month". */
export function ladderText(days: readonly number[] = FACTS.ladderDays): string {
  const parts = days.map(sayDays)
  return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')}, then ${parts.at(-1)}`
}

export const AGENT_CLI_NAMES: Record<(typeof BACKEND_IDS)[number], string> = { kiro: 'Kiro CLI', claude: 'Claude Code', codex: 'Codex' }
