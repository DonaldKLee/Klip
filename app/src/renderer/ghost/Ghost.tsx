/**
 * The ghost character. Its look (color) is its identity, so up to five ghosts stay
 * distinguishable on screen. Its state is shown by a badge from the sticker sheet, its
 * name label, and its motion; never by color alone.
 *
 * The character is the mascot of the agent CLI in use: Kiro's ghost, Claude Code's
 * pixel crab, or Codex's plush friends, one per look.
 */

import { createContext, useContext } from 'react'

import type { CostumeId, HairId } from '@shared/achievements'
import type { GhostStatus } from '@shared/ghost-state'
import type { LookId } from '@shared/ghosts'
import type { BackendId } from '@shared/ipc'
import type { Mood } from '@shared/usage'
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
import claudeDusk from '../assets/mascots/claude/dusk.png'
import claudeEmber from '../assets/mascots/claude/ember.png'
import claudeFrost from '../assets/mascots/claude/frost.png'
import claudeMist from '../assets/mascots/claude/mist.png'
import claudeMoss from '../assets/mascots/claude/moss.png'
import claudeRose from '../assets/mascots/claude/rose.png'
import codexDusk from '../assets/mascots/codex/dusk.png'
import codexEmber from '../assets/mascots/codex/ember.png'
import codexFrost from '../assets/mascots/codex/frost.png'
import codexMist from '../assets/mascots/codex/mist.png'
import codexMoss from '../assets/mascots/codex/moss.png'
import codexRose from '../assets/mascots/codex/rose.png'
import { CostumeLayer, HairLayer } from './Costume'
import { MASCOT_GEOMETRY } from './mascot-geometry'
import { MoodEffects, MoodLids } from './Mood'

export const LOOK_SPRITES: Record<LookId, string> = { mist, frost, ember, moss, dusk, rose }

const MASCOT_SPRITES: Record<BackendId, Record<LookId, string>> = {
  kiro: LOOK_SPRITES,
  claude: { mist: claudeMist, frost: claudeFrost, ember: claudeEmber, moss: claudeMoss, dusk: claudeDusk, rose: claudeRose },
  codex: { mist: codexMist, frost: codexFrost, ember: codexEmber, moss: codexMoss, dusk: codexDusk, rose: codexRose },
}

/**
 * Each mascot's dominant color per look, sampled from the sprites. The panel and the
 * quick bar take their tint from the selected ghost, so the glass matches who you talk to.
 */
export const MASCOT_TINTS: Record<BackendId, Record<LookId, string>> = {
  kiro: { mist: '#c9b8fb', frost: '#7ed5fc', ember: '#fdc36d', moss: '#9eea90', dusk: '#b996fb', rose: '#f9a8c9' },
  claude: { mist: '#f25b45', frost: '#40a0eb', ember: '#f0aa28', moss: '#5abe50', dusk: '#9669e6', rose: '#eb5fa0' },
  codex: { mist: '#1395e9', frost: '#de38d9', ember: '#eab713', moss: '#a6d23a', dusk: '#7a3cf0', rose: '#e13c7e' },
}

/** The selected agent CLI, which picks the ghosts' mascot. Kiro's ghost until one is chosen. */
export const MascotContext = createContext<BackendId | null>(null)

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
  /** This ghost's own agent CLI, which picks its mascot. null: the default from context. */
  agent?: BackendId | null
  size: number
  /** Gentle floating motion for the idle ghost. The overlay has its own motion. */
  float?: boolean
  locked?: boolean
  /** Hide the status badge (for small avatars and previews). */
  badge?: boolean
  /** How much energy it has (usage limits) or how idle it is. Shown as eyelids, effects and motion. */
  mood?: Mood | null
}

export function Ghost({ look, status, costume, hair = null, agent = null, size, float = false, locked = false, badge = true, mood = null }: GhostProps) {
  // Effects need room to read: tiny avatars get the motion and eyelids only.
  const effects = size >= 40
  const icon = badge ? BADGES[status] : undefined
  const fallback = useContext(MascotContext)
  const mascot = agent ?? fallback ?? 'kiro'
  const g = MASCOT_GEOMETRY[mascot][look]
  // Every mascot at the same visual size, standing on the same baseline. The whole body
  // (sprite, hair, costume) scales together, so anchors stay put.
  const fit = { transform: `translate(${(g.fit.dx / 256) * 100}%, ${(g.fit.dy / 256) * 100}%) scale(${g.fit.scale})`, transformOrigin: '0 0' }
  return (
    <span className="ghost" data-status={status} data-mascot={mascot} data-float={float || undefined} data-locked={locked || undefined} data-mood={mood ?? undefined} style={{ width: size, height: size }} aria-hidden="true">
      <span className="ghost__body">
        <span className="ghost__fit" style={fit}>
        <span className="ghost__pose">
        <span className="ghost__layer">
          <CostumeLayer id={costume} layer="back" g={g} mascot={mascot} />
        </span>
        <span className="ghost__layer">
          <HairLayer id={hair} layer="back" g={g} mascot={mascot} />
        </span>
        <img className="ghost__sprite" src={MASCOT_SPRITES[mascot][look]} width={size} height={size} alt="" draggable={false} />
        <span className="ghost__layer">
          <MoodLids mood={mood} g={g} />
        </span>
        <span className="ghost__layer">
          <HairLayer id={hair} layer="front" g={g} mascot={mascot} />
        </span>
        <span className="ghost__layer">
          <CostumeLayer id={costume} layer="front" g={g} mascot={mascot} />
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
