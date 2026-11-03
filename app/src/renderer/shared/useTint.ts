import { useEffect } from 'react'
import type { LookId } from '@shared/ghosts'
import { LOOK_TINTS } from '../ghost/Ghost'

/** Color this window's glass with the helper it is talking to (see styles/glass.css). */
export function useTint(look: LookId | undefined) {
  useEffect(() => {
    if (!look) return
    document.documentElement.style.setProperty('--tint', LOOK_TINTS[look])
  }, [look])
}
