/** A helper's mood: its agent CLI's usage limits plus how long it has been idle. */

import { useEffect, useState } from 'react'
import type { AppSnapshot, SessionView } from '@shared/ipc'
import { MOOD_LABELS, describeUse, energyFor, moodFor, shownWindow, usedNow, type Mood, type UsageWindow } from '@shared/usage'

/** The current time, ticking every `ms`, so idle moods change without a new snapshot. */
export function useNow(ms = 15_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

/** `touchedAt`: when the user last hovered or clicked it; that wakes it like work does. */
export function moodOf(snap: AppSnapshot, s: SessionView, now: number, touchedAt = 0): Mood {
  const agent = s.backend ?? snap.setup.selected
  const energy = agent ? energyFor(usedNow(snap.usage?.[agent], now)) : null
  return moodFor(s.ghost.status, s.idleSince === null ? null : Math.max(s.idleSince, touchedAt), now, energy)
}

/** The limit this helper's battery shows: its agent CLI's shortest window (see shownWindow). */
export function windowOf(snap: AppSnapshot, s: SessionView, now: number): UsageWindow | null {
  const agent = s.backend ?? snap.setup.selected
  return agent ? shownWindow(snap.usage?.[agent], now) : null
}

/** "Exhausted. 8% of the 5-hour limit left. Back to 100% at 7:39 PM.", or just the mood. */
export function moodText(snap: AppSnapshot, s: SessionView, now: number): string {
  const mood = moodOf(snap, s, now)
  const w = windowOf(snap, s, now)
  return w ? `${MOOD_LABELS[mood]}. ${describeUse(w, now)}` : MOOD_LABELS[mood]
}
