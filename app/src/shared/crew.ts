/**
 * Crew mode: one ghost leads a task and hands parts of it to the other ghosts, which work
 * on them in parallel and report back. Pure rules only; the controller does the work.
 *
 * Helpers are ordinary ghost tasks, so every desktop action they take still goes through
 * the policy engine and the desktop lease. Crew mode only decides who works on what.
 */

/** Jobs one lead may have running at once. */
export const MAX_CREW_JOBS = 4
/** Jobs one lead may hand out in one task. */
export const MAX_DELEGATIONS_PER_TASK = 8

export interface CrewMember {
  id: string
  name: string
  /** Has a task running (its own or another lead's). */
  busy: boolean
}

export type HelperPick = { kind: 'existing'; id: string } | { kind: 'new' } | { kind: 'error'; message: string }

/**
 * The ghost that should take a job: the one the lead named, else the first idle ghost,
 * else a new ghost if there is room. Never the lead itself, never a busy ghost.
 */
export function pickHelper(leadId: string, members: readonly CrewMember[], requested: string | null, canCreate: boolean): HelperPick {
  const others = members.filter((m) => m.id !== leadId)
  if (requested !== null) {
    const want = requested.trim().toLowerCase()
    if (members.find((m) => m.id === leadId)?.name.toLowerCase() === want) return { kind: 'error', message: 'That is you. Hand the job to another ghost, or do it yourself.' }
    const named = others.find((m) => m.name.toLowerCase() === want)
    if (!named) return { kind: 'error', message: `No ghost is called ${requested.trim()}. Leave helper empty to let KiroGo pick one.` }
    if (named.busy) return { kind: 'error', message: `${named.name} is busy with another task.` }
    return { kind: 'existing', id: named.id }
  }
  const idle = others.find((m) => !m.busy)
  if (idle) return { kind: 'existing', id: idle.id }
  if (canCreate) return { kind: 'new' }
  return { kind: 'error', message: 'Every ghost is busy and five is the limit. Wait for a job with crew_wait first.' }
}

export interface DelegationContext {
  /** The user started this task in crew mode. */
  crewMode: boolean
  /** The asking ghost is itself working on a crew job (helpers do not delegate). */
  isHelper: boolean
  running: number
  delegated: number
}

/** Why a delegation is refused, or null if it may go ahead. */
export function delegationRefusal(ctx: DelegationContext): string | null {
  if (ctx.isHelper) return 'Helpers do the job they were given themselves; only the lead hands out work.'
  if (!ctx.crewMode) return 'Crew mode is off for this task. Do the work yourself, or tell the user they can turn on Crew.'
  if (ctx.running >= MAX_CREW_JOBS) return `${MAX_CREW_JOBS} jobs are already running. Wait for one with crew_wait first.`
  if (ctx.delegated >= MAX_DELEGATIONS_PER_TASK) return `This task already handed out ${MAX_DELEGATIONS_PER_TASK} jobs, the limit.`
  return null
}

/** Added to the user's message when they start a task in crew mode. */
export function leadPrompt(text: string, crew: readonly string[]): string {
  const names = crew.length ? `Ghosts free to help right now: ${crew.join(', ')}.` : 'No other ghost is free right now; KiroGo can open new ones.'
  return `${text}

(Crew mode is on: you lead this task. If parts can run side by side, hand each one to a helper ghost with crew_delegate, giving it everything it needs in one message, then collect results with crew_wait and combine them. Only one ghost can use the desktop at a time and they take turns, so split desktop work only when the parts are long. Do small tasks yourself. ${names})`
}

/** What a helper ghost is told. */
export function helperPrompt(leadName: string, task: string): string {
  return `${leadName}, the ghost leading this task, asks you to do one part of it:

${task}

Do only this part. When you finish, reply with the result in a few plain sentences; ${leadName} reads your last reply.`
}

/** The text a lead reads back from a helper: its last reply, kept short. */
export function jobResult(replies: readonly string[], max = 1500): string {
  const last = replies.at(-1)?.trim() ?? ''
  if (!last) return '(no reply)'
  return last.length > max ? `${last.slice(0, max - 1)}…` : last
}
