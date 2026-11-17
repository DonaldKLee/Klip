/**
 * Study help (D84): how long a coursework site has been in front. Pure. Only the site's name
 * (from its bare domain, shared/domains.ts assignmentSite) and a clock: never the page.
 */

export interface AssignmentState {
  site: string | null
  since: number
  /** The last whole minute an event went out for, so each minute goes out once. */
  minute: number
}

export const NO_ASSIGNMENT: AssignmentState = { site: null, since: 0, minute: 0 }

/** A short look away (another tab, a calculator) doesn't restart the clock. */
export const AWAY_GRACE_MS = 90_000

/**
 * One sample: the coursework site in front (or null), at `now`. Returns the next state and, at each
 * new whole minute on the same site, an event with the minutes so far. Pure.
 */
export function stepAssignment(state: AssignmentState & { leftAt?: number }, now: number, site: string | null): { state: AssignmentState & { leftAt?: number }; event: { site: string; forMin: number } | null } {
  if (site === null) {
    if (state.site === null) return { state, event: null }
    const leftAt = state.leftAt ?? now
    // Away too long: the next visit starts fresh.
    return { state: now - leftAt > AWAY_GRACE_MS ? NO_ASSIGNMENT : { ...state, leftAt }, event: null }
  }
  if (state.site !== site) return { state: { site, since: now, minute: 0 }, event: null }
  const minute = Math.floor((now - state.since) / 60_000)
  const next = { site, since: state.since, minute: Math.max(state.minute, minute) }
  return { state: next, event: minute > state.minute && minute >= 1 ? { site, forMin: minute } : null }
}
