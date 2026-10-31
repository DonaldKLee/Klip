/**
 * Costumes unlock from milestones, not usage volume. Evaluation is pure and idempotent:
 * evaluating the same task twice never unlocks anything new.
 */

export type CostumeId = 'witch-hat' | 'bolts' | 'cape' | 'pumpkin'

export interface Costume {
  id: CostumeId
  name: string
  /** How to earn it, shown in the wardrobe before it is unlocked. */
  hint: string
  /** Shown when it unlocks. */
  unlocked: string
}

export const COSTUMES: readonly Costume[] = [
  { id: 'witch-hat', name: 'Witch hat', hint: 'Finish a task where the ghost clicks something.', unlocked: 'First task done with its own hands.' },
  { id: 'bolts', name: 'Neck bolts', hint: 'Finish a task that works across three apps.', unlocked: 'Stitched three apps together.' },
  { id: 'cape', name: 'Vampire cape', hint: 'Decline one of the ghost’s requests.', unlocked: 'You said no, and it listened.' },
  { id: 'pumpkin', name: 'Pumpkin pail', hint: 'Finish ten tasks.', unlocked: 'Ten tasks done.' },
]

export interface TaskStats {
  outcome: 'ok' | 'error' | 'cancelled'
  clicks: number
  /** Bundle ids of apps the ghost acted in during the task. */
  apps: string[]
  /** Approvals the user declined during the task. */
  declined: number
  /** Completed tasks so far, including this one if it completed. */
  completedTotal: number
}

export function earned(stats: TaskStats): CostumeId[] {
  const ids: CostumeId[] = []
  const ok = stats.outcome === 'ok'
  if (ok && stats.clicks > 0) ids.push('witch-hat')
  if (ok && new Set(stats.apps).size >= 3) ids.push('bolts')
  if (stats.declined > 0) ids.push('cape')
  if (stats.completedTotal >= 10) ids.push('pumpkin')
  return ids
}

/** Costumes this task unlocks that were not already unlocked. */
export function newlyUnlocked(stats: TaskStats, alreadyUnlocked: ReadonlySet<string>): CostumeId[] {
  return earned(stats).filter((id) => !alreadyUnlocked.has(id))
}

export function costume(id: string): Costume | undefined {
  return COSTUMES.find((c) => c.id === id)
}
