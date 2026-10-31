/**
 * The ghost character. Its look (color) is its identity, so up to five ghosts stay
 * distinguishable on screen. Its state is shown by a badge from the sticker sheet, its
 * name label, and its motion; never by color alone.
 */

import type { CostumeId } from '@shared/achievements'
import type { GhostStatus } from '@shared/ghost-state'
import type { LookId } from '@shared/ghosts'
import alertIcon from '../assets/icons/alert.png'
import checkIcon from '../assets/icons/check.png'
import cyanDot from '../assets/icons/dot-cyan.png'
import violetDot from '../assets/icons/dot-violet.png'
import liveIcon from '../assets/icons/live.png'
import pauseIcon from '../assets/icons/pause.png'
import dusk from '../assets/looks/dusk.png'
import ember from '../assets/looks/ember.png'
import frost from '../assets/looks/frost.png'
import mist from '../assets/looks/mist.png'
import moss from '../assets/looks/moss.png'
import rose from '../assets/looks/rose.png'
import { CostumeLayer } from './Costume'

export const LOOK_SPRITES: Record<LookId, string> = { mist, frost, ember, moss, dusk, rose }

const BADGES: Partial<Record<GhostStatus, string>> = {
  thinking: cyanDot,
  observing: cyanDot,
  moving: liveIcon,
  acting: liveIcon,
  asking: violetDot,
  done: checkIcon,
  error: alertIcon,
  aborted: pauseIcon,
}

/** Short state names for the panel and name labels. */
export const STATUS_LABELS: Record<GhostStatus, string> = {
  offline: 'Needs setup',
  idle: 'Ready',
  thinking: 'Thinking',
  observing: 'Looking',
  moving: 'Moving',
  acting: 'Using your mouse',
  asking: 'Needs you',
  done: 'Done',
  error: 'Hit a problem',
  aborted: 'Stopped',
}

interface GhostProps {
  look: LookId
  status: GhostStatus
  costume: CostumeId | null
  size: number
  /** Gentle floating motion for the idle ghost. The overlay has its own motion. */
  float?: boolean
  locked?: boolean
  /** Hide the status badge (for small avatars and previews). */
  badge?: boolean
}

export function Ghost({ look, status, costume, size, float = false, locked = false, badge = true }: GhostProps) {
  const icon = badge ? BADGES[status] : undefined
  return (
    <span className="ghost" data-status={status} data-float={float || undefined} data-locked={locked || undefined} style={{ width: size, height: size }} aria-hidden="true">
      <span className="ghost__body">
        <span className="ghost__layer">
          <CostumeLayer id={costume} layer="back" />
        </span>
        <img className="ghost__sprite" src={LOOK_SPRITES[look]} width={size} height={size} alt="" draggable={false} />
        <span className="ghost__layer">
          <CostumeLayer id={costume} layer="front" />
        </span>
      </span>
      {icon && size >= 28 && <img key={status} className="ghost__badge" data-status={status} src={icon} width={Math.round(size * 0.34)} height={Math.round(size * 0.34)} alt="" draggable={false} />}
    </span>
  )
}
