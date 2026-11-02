/**
 * Development aid: every costume and hairstyle on every mascot, to check that each one
 * sits right after art changes. Shown when the panel's URL hash is #contact (dev only).
 */

import { COSTUMES, HAIRSTYLES } from '@shared/achievements'
import { LOOKS } from '@shared/ghosts'
import type { BackendId } from '@shared/ipc'
import type { Mood } from '@shared/usage'
import { Ghost } from './Ghost'

const MASCOTS: BackendId[] = ['kiro', 'claude', 'codex']
const MOODS: Mood[] = ['energetic', 'ok', 'exhausted', 'bored', 'sleeping']

/** Every mood on each mascot, at the overlay's size (dev only, panel.html#moods). Hat on for OK. */
export function MoodSheet() {
  const looks = LOOKS.filter((l) => l.id === 'mist' || l.id === 'frost' || l.id === 'moss')
  return (
    <div style={{ padding: '18px 8px', background: '#f4f1fb', display: 'grid', gap: 12 }}>
      {MASCOTS.flatMap((m) =>
        looks.map((l) => (
          <div key={m + l.id} style={{ display: 'flex', gap: 34, alignItems: 'center' }}>
            <span style={{ width: 70, fontSize: 10 }}>
              {m} {l.id}
            </span>
            {MOODS.map((mood) => (
              <Ghost key={mood} look={l.id} status="idle" costume={mood === 'ok' ? 'witch-hat' : null} agent={m} size={64} badge={false} mood={mood} />
            ))}
          </div>
        )),
      )}
    </div>
  )
}

export function ContactSheet() {
  return (
    <div style={{ padding: 12, overflow: 'auto', height: '100%', background: '#f4f2f8' }}>
      {MASCOTS.map((m) => (
        <div key={m} style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8, alignItems: 'end' }}>
          <Ghost look="mist" status="idle" costume={null} agent={m} size={52} badge={false} />
          {COSTUMES.map((c) => (
            <Ghost key={c.id} look="moss" status="idle" costume={c.id} agent={m} size={52} badge={false} />
          ))}
          {HAIRSTYLES.map((h) => (
            <Ghost key={h.id} look="ember" status="idle" costume={null} hair={h.id} agent={m} size={52} badge={false} />
          ))}
          {LOOKS.map((l) => (
            <Ghost key={l.id} look={l.id} status="idle" costume="witch-hat" agent={m} size={52} badge={false} />
          ))}
        </div>
      ))}
    </div>
  )
}
