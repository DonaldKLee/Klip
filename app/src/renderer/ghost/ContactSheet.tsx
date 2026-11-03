/**
 * Development aid: every costume and hairstyle on Klip, to check that each one sits right
 * after art changes. Shown when the panel's URL hash is #contact (dev only).
 */

import { COSTUMES, HAIRSTYLES } from '@shared/achievements'
import { LOOKS } from '@shared/ghosts'
import type { Mood } from '@shared/usage'
import { Ghost } from './Ghost'

const MOODS: Mood[] = ['energetic', 'ok', 'exhausted', 'bored', 'sleeping']

/** Every mood on Klip, at the overlay's size (dev only, panel.html#moods). Hat on for OK. */
export function MoodSheet() {
  const looks = LOOKS.filter((l) => l.id === 'mist' || l.id === 'frost' || l.id === 'moss')
  return (
    <div style={{ padding: '18px 8px', background: '#f4f1fb', display: 'grid', gap: 12 }}>
      {looks.map((l) => (
        <div key={l.id} style={{ display: 'flex', gap: 34, alignItems: 'center' }}>
          <span style={{ width: 70, fontSize: 10 }}>{l.id}</span>
          {MOODS.map((mood) => (
            <Ghost key={mood} look={l.id} status="idle" costume={mood === 'ok' ? 'witch-hat' : null} size={64} badge={false} mood={mood} />
          ))}
        </div>
      ))}
    </div>
  )
}

export function ContactSheet() {
  return (
    <div style={{ padding: 12, overflow: 'auto', height: '100%', background: '#f4f2f8' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8, alignItems: 'end' }}>
        <Ghost look="mist" status="idle" costume={null} size={52} badge={false} />
        {COSTUMES.map((c) => (
          <Ghost key={c.id} look="moss" status="idle" costume={c.id} size={52} badge={false} />
        ))}
        {HAIRSTYLES.map((h) => (
          <Ghost key={h.id} look="ember" status="idle" costume={null} hair={h.id} size={52} badge={false} />
        ))}
        {LOOKS.map((l) => (
          <Ghost key={l.id} look={l.id} status="idle" costume="witch-hat" size={52} badge={false} />
        ))}
      </div>
    </div>
  )
}
