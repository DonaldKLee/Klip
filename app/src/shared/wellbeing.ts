/**
 * Breaks and welcome back (D74, docs/12-proactive-settings-and-motion.md, section 9). Pure:
 * it works on the samples that already arrive (no timer of its own, D72), and the model never
 * decides anything here.
 *
 * Continuous use: input with gaps under 5 minutes. A gap of 5 minutes or more with no input,
 * or a locked screen, is a break and starts the count again. About every 50 minutes of
 * continuous use, one break offer per stretch; "In 10 min" asks again 10 minutes later.
 *
 * Welcome back: the first input after 5 to 30 minutes with none, when the 10 minutes before
 * were mostly in work or agent apps (or the state was focused). It carries the app that was in
 * front, for the bubble and the "Go back" choice. Memory only, wiped with the rest.
 */

export const BREAK = {
  /** No input for this long is a break. */
  restS: 300,
  /** Continuous use before the built-in offer. */
  dueMin: 50,
  /** "In 10 min". */
  snoozeMin: 10,
} as const

export const RETURN = {
  minAwayMin: 5,
  maxAwayMin: 30,
  /** How far before the idle to look. */
  lookbackMs: 10 * 60_000,
  /** The look-back has to cover at least this much of those 10 minutes. */
  minCoverMs: 5 * 60_000,
  /** Share of active samples in work or agent apps, or focused. */
  workShare: 0.6,
  /** A sample counts as active (hands on the Mac) under this idle time. */
  activeS: 60,
  /** After the first input, the offer may still show for this long (a typing pause, the classifier leaving away). */
  windowMs: 2 * 60_000,
} as const

const MAX_TRAIL = 600

export interface WellbeingSample {
  at: number
  /** Seconds since any input. */
  idleS: number
  locked: boolean
  /** The front app, or null when it's unknown or a blocked app. */
  app: { bundleId: string; name: string } | null
  /** The front app is a work or agent app, or the state is focused. */
  work: boolean
}

export interface Returned {
  /** When the user came back. */
  at: number
  bundleId: string
  name: string
  awayMin: number
}

export interface WellbeingState {
  /** The last moment of input seen. */
  lastInputAt: number | null
  /** When this stretch of continuous use began; null while on a break. */
  stretchSince: number | null
  /** Break offers already made this stretch, by routine id. */
  offered: readonly string[]
  /** "In 10 min": no break offer before this. */
  snoozeUntil: number | null
  /** Active samples, for the look-back before an idle. Memory only. */
  trail: readonly { at: number; work: boolean }[]
  /** The app in front at the last active sample. */
  lastApp: { bundleId: string; name: string } | null
  pendingReturn: Returned | null
}

export const EMPTY_WELLBEING: WellbeingState = { lastInputAt: null, stretchSince: null, offered: [], snoozeUntil: null, trail: [], lastApp: null, pendingReturn: null }

/** Whether the look-back before `idleAt` was mostly work. */
export function mostlyWork(trail: WellbeingState['trail'], idleAt: number): boolean {
  const seen = trail.filter((t) => t.at <= idleAt && t.at >= idleAt - RETURN.lookbackMs)
  if (seen.length === 0) return false
  if (seen[seen.length - 1]!.at - seen[0]!.at < RETURN.minCoverMs) return false
  return seen.filter((t) => t.work).length >= RETURN.workShare * seen.length
}

/** The next state after a sample. */
export function stepWellbeing(prev: WellbeingState, s: WellbeingSample): WellbeingState {
  // A lock is a break, and nobody is there to welcome back: start from nothing.
  if (s.locked || !Number.isFinite(s.at) || !Number.isFinite(s.idleS)) return EMPTY_WELLBEING
  const idleS = Math.max(0, s.idleS)
  const input = s.at - idleS * 1000
  // A clock that went back: nothing before now can be trusted.
  if (prev.lastInputAt !== null && input < prev.lastInputAt - 5_000) return { ...EMPTY_WELLBEING, lastInputAt: input, stretchSince: idleS < BREAK.restS ? input : null }
  const pending = prev.pendingReturn && s.at - prev.pendingReturn.at <= RETURN.windowMs ? prev.pendingReturn : null
  // On a break right now: the stretch ends, any offer made in it is forgotten.
  if (idleS >= BREAK.restS) return { ...prev, lastInputAt: prev.lastInputAt === null ? input : Math.max(prev.lastInputAt, input), stretchSince: null, offered: [], snoozeUntil: null, pendingReturn: null }
  const gapMs = prev.lastInputAt === null ? 0 : input - prev.lastInputAt
  let next: WellbeingState = { ...prev, lastInputAt: prev.lastInputAt === null ? input : Math.max(prev.lastInputAt, input), pendingReturn: pending }
  if (gapMs >= BREAK.restS * 1000) {
    // Back from a break of 5 minutes or more.
    next = { ...next, stretchSince: input, offered: [], snoozeUntil: null }
    const awayMin = gapMs / 60_000
    if (awayMin >= RETURN.minAwayMin && awayMin <= RETURN.maxAwayMin && prev.lastApp && mostlyWork(prev.trail, prev.lastInputAt!)) {
      next.pendingReturn = { at: s.at, bundleId: prev.lastApp.bundleId, name: prev.lastApp.name, awayMin: Math.floor(awayMin) }
    }
  } else if (next.stretchSince === null) next = { ...next, stretchSince: input }
  if (idleS < RETURN.activeS) {
    const trail = [...prev.trail.filter((t) => t.at >= s.at - RETURN.lookbackMs - 60_000 && t.at < s.at), { at: s.at, work: s.work }].slice(-MAX_TRAIL)
    next = { ...next, trail, lastApp: s.app }
  }
  return next
}

/** Whole minutes of continuous use, or null while on a break or snoozed. */
export function breakMinutes(s: WellbeingState, now: number): number | null {
  if (s.stretchSince === null) return null
  if (s.snoozeUntil !== null && now < s.snoozeUntil) return null
  return Math.max(0, Math.floor((now - s.stretchSince) / 60_000))
}

/** The welcome back waiting to be offered, if it is still fresh. */
export function returnedNow(s: WellbeingState, now: number): Returned | null {
  const p = s.pendingReturn
  return p && now >= p.at && now - p.at <= RETURN.windowMs ? p : null
}

/** A break offer showed: once per stretch for that routine. */
export function markBreakOffered(s: WellbeingState, id: string): WellbeingState {
  return s.offered.includes(id) ? s : { ...s, offered: [...s.offered, id].slice(-20) }
}

/** "In 10 min": ask again later, in the same stretch. */
export function snoozeBreak(s: WellbeingState, id: string, now: number, minutes: number = BREAK.snoozeMin): WellbeingState {
  const m = Number.isFinite(minutes) ? Math.min(120, Math.max(1, Math.round(minutes))) : BREAK.snoozeMin
  return { ...s, offered: s.offered.filter((x) => x !== id), snoozeUntil: now + m * 60_000 }
}

/** "Done": the user took a break, so the count starts again now. */
export function tookBreak(s: WellbeingState, now: number): WellbeingState {
  return { ...s, stretchSince: s.stretchSince === null ? null : now, offered: [], snoozeUntil: null }
}

/** The welcome back showed (or its moment passed). */
export function returnShown(s: WellbeingState): WellbeingState {
  return s.pendingReturn ? { ...s, pendingReturn: null } : s
}
