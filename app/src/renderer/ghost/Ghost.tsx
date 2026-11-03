/**
 * The helper character, Klip: a blob spirit with a paperclip tail, the same for every
 * agent CLI. Its look (color) is its identity, so up to five helpers stay
 * distinguishable on screen. Its state is shown by a badge from the sticker sheet, its
 * name label, and its motion; never by color alone.
 *
 * The sprites are drawn by app/scripts/klip-sprites.py.
 */

import type { CostumeId, HairId } from '@shared/achievements'
import type { GhostStatus } from '@shared/ghost-state'
import type { LookId } from '@shared/ghosts'
import type { Mood } from '@shared/usage'
import alertIcon from '../assets/icons/alert.png'
import checkIcon from '../assets/icons/check.png'
import cyanDot from '../assets/icons/dot-cyan.png'
import violetDot from '../assets/icons/dot-violet.png'
import liveIcon from '../assets/icons/live.png'
import pauseIcon from '../assets/icons/pause.png'
import dusk from '../assets/klip/dusk.png'
import ember from '../assets/klip/ember.png'
import frost from '../assets/klip/frost.png'
import mist from '../assets/klip/mist.png'
import moss from '../assets/klip/moss.png'
import rose from '../assets/klip/rose.png'
import { CostumeLayer, HairLayer } from './Costume'
import { KLIP_GEOMETRY } from './mascot-geometry'
import { MoodEffects, MoodLids } from './Mood'

const SPRITES: Record<LookId, string> = { mist, frost, ember, moss, dusk, rose }

/**
 * Klip's body color per look (klip-sprites.py). The panel and the quick bar take their
 * tint from the selected helper, so the glass matches who you talk to.
 */
export const LOOK_TINTS: Record<LookId, string> = {
  mist: '#cfc6f7',
  frost: '#5db8f0',
  ember: '#f5b23e',
  moss: '#6cc66a',
  dusk: '#9877ee',
  rose: '#ee7bb0',
}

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
  hair?: HairId | null
  size: number
  /** Gentle floating motion for the idle ghost. The overlay has its own motion. */
  float?: boolean
  locked?: boolean
  /** Hide the status badge (for small avatars and previews). */
  badge?: boolean
  /** How much energy it has (usage limits) or how idle it is. Shown as eyelids, effects and motion. */
  mood?: Mood | null
}

export function Ghost({ look, status, costume, hair = null, size, float = false, locked = false, badge = true, mood = null }: GhostProps) {
  // Effects need room to read: tiny avatars get the motion and eyelids only.
  const effects = size >= 40
  const icon = badge ? BADGES[status] : undefined
  const g = KLIP_GEOMETRY[look]
  // Every look at the same visual size, standing on the same baseline. The whole body
  // (sprite, hair, costume) scales together, so anchors stay put.
  const fit = { transform: `translate(${(g.fit.dx / 256) * 100}%, ${(g.fit.dy / 256) * 100}%) scale(${g.fit.scale})`, transformOrigin: '0 0' }
  return (
    <span className="ghost" data-status={status} data-float={float || undefined} data-locked={locked || undefined} data-mood={mood ?? undefined} style={{ width: size, height: size }} aria-hidden="true">
      <span className="ghost__body">
        <span className="ghost__fit" style={fit}>
        <span className="ghost__pose">
        <span className="ghost__layer">
          <CostumeLayer id={costume} layer="back" g={g} />
        </span>
        <span className="ghost__layer">
          <HairLayer id={hair} layer="back" g={g} />
        </span>
        <img className="ghost__sprite" src={SPRITES[look]} width={size} height={size} alt="" draggable={false} />
        <span className="ghost__layer">
          <MoodLids mood={mood} g={g} />
        </span>
        <span className="ghost__layer">
          <HairLayer id={hair} layer="front" g={g} />
        </span>
        <span className="ghost__layer">
          <CostumeLayer id={costume} layer="front" g={g} />
        </span>
        {effects && (
          <span className="ghost__layer">
            <MoodEffects mood={mood} g={g} />
          </span>
        )}
        </span>
        </span>
      </span>
      {icon && size >= 28 && <img key={status} className="ghost__badge" data-status={status} src={icon} width={Math.round(size * 0.34)} height={Math.round(size * 0.34)} alt="" draggable={false} />}
    </span>
  )
}
