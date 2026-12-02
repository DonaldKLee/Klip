/**
 * The helper character, Klip: a blob spirit with a paperclip tail, the same for every
 * agent CLI. Its look (color) is its identity, so up to five helpers stay
 * distinguishable on screen. Its state is shown by a badge from the sticker sheet and
 * its motion; never by color alone.
 *
 * Klip is drawn in layers (KlipArt.tsx) from the shapes app/scripts/klip-sprites.py uses
 * for the sprites: it blinks, its eyes follow the pointer, and its tail waves when it's done.
 * On the desktop (`pet`), an idle, awake Klip also acts like a pet: it breathes, swishes its
 * tail, fidgets now and then (shared/pet.ts), and perks up with a hop and a fast wag when
 * the pointer is over it. All of it stops the moment it gets work (tenet 1).
 */

import { useEffect, useRef, useState } from 'react'
import { FIDGET_MS, nextFidget, type Fidget } from '@shared/pet'
import type { CostumeId, HairId } from '@shared/achievements'
import { eyesFor, type GhostStatus } from '@shared/ghost-state'
import { TAG_WORDS } from '@shared/status-tag'
import type { LookId } from '@shared/ghosts'
import type { Mood } from '@shared/usage'
import alertIcon from '../assets/icons/alert.png'
import checkIcon from '../assets/icons/check.png'
import cyanDot from '../assets/icons/dot-cyan.png'
import violetDot from '../assets/icons/dot-violet.png'
import liveIcon from '../assets/icons/live.png'
import pauseIcon from '../assets/icons/pause.png'
import { CostumeLayer, HairLayer } from './Costume'
import { KlipArt, type ArtEyes } from './KlipArt'
import { KLIP_GEOMETRY } from './mascot-geometry'
import { MoodEffects } from './Mood'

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

/**
 * Short state names for the panel and name labels, derived from TAG_WORDS so the overlay, panel
 * and quick bar never disagree (klip-nametags requirement 4.1). This is the base word per ghost
 * status; the overlay refines acting→Typing and thinking→Chatting from the live action/stream.
 */
export const STATUS_LABELS: Record<GhostStatus, string> = {
  offline: TAG_WORDS.setup,
  idle: TAG_WORDS.ready,
  thinking: TAG_WORDS.thinking,
  observing: TAG_WORDS.looking,
  moving: TAG_WORDS.moving,
  acting: TAG_WORDS.acting,
  asking: TAG_WORDS.asking,
  done: TAG_WORDS.done,
  error: TAG_WORDS.error,
  aborted: TAG_WORDS.stopped,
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
  /** Wave the paperclip tail (it also waves on its own when the task is done). */
  wave?: boolean
  /** On the desktop: idle play (breathing, tail swish, fidgets). */
  pet?: boolean
  /** The pointer is over it (desktop only): it perks up. */
  hovered?: boolean
  /** Its agent is running something and hasn't said anything yet: a "…" thought bubble. */
  busy?: boolean
}

/**
 * Eyes for a mood. Sleeping and bored are idle moods, so they show only while nothing is
 * happening (tenet 1). Low energy (usage limits) is said in text and the energy chip only:
 * a tired-looking helper is a downer, so it keeps its normal happy face.
 */
function moodEyes(base: ArtEyes, status: GhostStatus, mood: Mood | null): ArtEyes {
  if (base !== 'open') return base
  if (mood === 'sleeping' && (status === 'idle' || status === 'offline')) return 'asleep'
  if (mood === 'bored' && status === 'idle') return 'half'
  return base
}

/** How long waking takes: one stretch, and the effects fading out. */
const WAKE_MS = 700

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

/** An idle pet's occasional fidget, or null. Runs only while `on`; turning it off ends one at once. */
function useFidget(on: boolean): Fidget | null {
  const [fidget, setFidget] = useState<Fidget | null>(null)
  useEffect(() => {
    if (!on || reducedMotion()) {
      setFidget(null)
      return
    }
    let last: Fidget | null = null
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      const next = nextFidget(last, Math.random(), Math.random())
      timer = setTimeout(() => {
        last = next.kind
        setFidget(next.kind)
        timer = setTimeout(() => {
          setFidget(null)
          schedule()
        }, FIDGET_MS[next.kind])
      }, next.inMs)
    }
    schedule()
    return () => clearTimeout(timer)
  }, [on])
  return fidget
}

export function Ghost({ look, status, costume, hair = null, size, float = false, locked = false, badge = true, mood: moodProp = null, wave = false, pet = false, hovered = false, busy = false }: GhostProps) {
  // Exhausted looks like OK: no droopy lids, sweat drop or slump, and no sparkles.
  const mood = moodProp === 'exhausted' ? 'ok' : moodProp
  // Effects need room to read: tiny avatars get the motion and eyelids only.
  const effects = size >= 40
  const icon = badge ? BADGES[status] : undefined
  const g = KLIP_GEOMETRY[look]
  // Bored or asleep, it sits on the ledge of the screen and lets its feet dangle.
  const sitting = status === 'idle' && (mood === 'bored' || mood === 'sleeping')
  // Waking up is not a cut: for a moment it keeps the idle effects (fading) and stretches
  // once. The eyes open straight away. `wokeFrom` is the idle mood it just left.
  const [wokeFrom, setWokeFrom] = useState<Mood | null>(null)
  const last = useRef<Mood | null>(mood)
  useEffect(() => {
    const was = last.current
    last.current = mood
    const idleMood = was === 'bored' || was === 'sleeping'
    if (!idleMood || mood === was || mood === 'bored' || mood === 'sleeping') {
      setWokeFrom(null)
      return
    }
    setWokeFrom(was)
    const t = setTimeout(() => setWokeFrom(null), WAKE_MS)
    return () => clearTimeout(t)
  }, [mood])
  // Awake and idle on the desktop: free to play. Bored and asleep have their own motion.
  const playing = pet && status === 'idle' && !wokeFrom && mood !== 'bored' && mood !== 'sleeping'
  const perked = playing && hovered
  const fidget = useFidget(playing && !hovered)
  // Hovering only wags the tail and hops: the eyes stay open and keep following the pointer.
  const eyes = moodEyes(eyesFor(status), status, mood)
  const gaze = !locked && (eyes === 'open' || eyes === 'wide')
  // Every look at the same visual size, standing on the same baseline. The whole body
  // (sprite, hair, costume) scales together, so anchors stay put.
  const fit = { transform: `translate(${(g.fit.dx / 256) * 100}%, ${(g.fit.dy / 256) * 100}%) scale(${g.fit.scale})`, transformOrigin: '0 0' }
  return (
    <span className="ghost" data-status={status} data-float={float || undefined} data-locked={locked || undefined} data-mood={mood ?? undefined} data-wake={wokeFrom ?? undefined} data-gaze={gaze || undefined} data-wave={wave || status === 'done' || undefined} data-pet={pet || undefined} data-play={playing || undefined} data-perk={perked || undefined} data-fidget={fidget ?? undefined} style={{ width: size, height: size }} aria-hidden="true">
      <span className="ghost__body">
        <span className="ghost__fit" style={fit}>
        <span className="ghost__pose">
        <span className="ghost__breath">
        <span className="ghost__layer">
          <CostumeLayer id={costume} layer="back" g={g} />
        </span>
        <span className="ghost__layer">
          <HairLayer id={hair} layer="back" g={g} />
        </span>
        <KlipArt className="ghost__sprite" look={look} eyes={eyes} feet={sitting} />
        <span className="ghost__layer">
          <HairLayer id={hair} layer="front" g={g} />
        </span>
        <span className="ghost__layer">
          <CostumeLayer id={costume} layer="front" g={g} />
        </span>
        {effects && (
          <span className="ghost__layer">
            <MoodEffects mood={wokeFrom ?? mood} g={g} leaving={Boolean(wokeFrom)} busy={busy} />
          </span>
        )}
        </span>
        </span>
        </span>
      </span>
      {icon && size >= 28 && <img key={status} className="ghost__badge" data-status={status} src={icon} width={Math.round(size * 0.34)} height={Math.round(size * 0.34)} alt="" draggable={false} />}
    </span>
  )
}
