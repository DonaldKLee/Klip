/**
 * The ghost character. Each ghost status maps to one sprite from the sticker sheet
 * (docs/assets/ghost-sticker-sheet.png), so its color always tells the truth about
 * what the agent is doing:
 *   white  idle, offline, stopped, error     blue    thinking, looking at the screen
 *   orange moving and using the mouse       purple  asking for approval (speech bubble)
 *   green  done (it filed the folder)
 */

import type { CostumeId } from '@shared/achievements'
import type { GhostStatus } from '@shared/ghost-state'
import asking from '../assets/ghosts/asking.png'
import done from '../assets/ghosts/done.png'
import idle from '../assets/ghosts/idle.png'
import observing from '../assets/ghosts/observing.png'
import possessing from '../assets/ghosts/possessing.png'
import alertIcon from '../assets/icons/alert.png'
import checkIcon from '../assets/icons/check.png'
import liveIcon from '../assets/icons/live.png'
import pauseIcon from '../assets/icons/pause.png'
import { CostumeLayer } from './Costume'

export const SPRITES: Record<GhostStatus, string> = {
  offline: idle,
  idle,
  thinking: observing,
  observing,
  moving: possessing,
  acting: possessing,
  asking,
  done,
  error: idle,
  aborted: idle,
}

const BADGES: Partial<Record<GhostStatus, string>> = {
  acting: liveIcon,
  done: checkIcon,
  error: alertIcon,
  aborted: pauseIcon,
}

/** Short state names for the panel; the overlay uses GhostState.message. */
export const STATUS_LABELS: Record<GhostStatus, string> = {
  offline: 'Needs setup',
  idle: 'Ready',
  thinking: 'Thinking',
  observing: 'Looking',
  moving: 'Moving',
  acting: 'Using your mouse',
  asking: 'Needs approval',
  done: 'Done',
  error: 'Hit a problem',
  aborted: 'Stopped',
}

interface GhostProps {
  status: GhostStatus
  costume: CostumeId | null
  size: number
  /** Gentle floating motion for the idle ghost. Off for small avatars. */
  float?: boolean
  locked?: boolean
}

export function Ghost({ status, costume, size, float = false, locked = false }: GhostProps) {
  const badge = BADGES[status]
  return (
    <span
      className="ghost"
      data-status={status}
      data-float={float || undefined}
      data-locked={locked || undefined}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <span className="ghost__body">
        <span className="ghost__layer">
          <CostumeLayer id={costume} layer="back" />
        </span>
        <img key={SPRITES[status]} className="ghost__sprite" src={SPRITES[status]} width={size} height={size} alt="" draggable={false} />
        <span className="ghost__layer">
          <CostumeLayer id={costume} layer="front" />
        </span>
      </span>
      {badge && size >= 40 && <img className="ghost__badge" src={badge} width={Math.round(size * 0.34)} height={Math.round(size * 0.34)} alt="" draggable={false} />}
    </span>
  )
}
