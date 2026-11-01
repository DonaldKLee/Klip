import { useEffect } from 'react'
import type { LookId } from '@shared/ghosts'
import type { BackendId } from '@shared/ipc'
import { MASCOT_TINTS } from '../ghost/Ghost'

/** Color this window's glass with the ghost it is talking to (see styles/glass.css). */
export function useTint(look: LookId | undefined, agent: BackendId | null | undefined) {
  useEffect(() => {
    if (!look) return
    document.documentElement.style.setProperty('--tint', MASCOT_TINTS[agent ?? 'kiro'][look])
  }, [look, agent])
}
