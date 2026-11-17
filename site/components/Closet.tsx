import type { CSSProperties } from 'react'

import { Klip } from './Klip'
import { COSTUMES, HAIRSTYLES, LOOKS, LOOK_IDS } from '@/lib/site'

/**
 * Every costume and hairstyle in the app, on a sticker sheet, each with how it is earned.
 * The lists come from lib/site.ts, which copies app/src/shared/achievements.ts, so a new
 * item in the app shows up here with one edit.
 */
export function Closet() {
  return (
    <div className="closet">
      <div className="closet__head">
        <div className="hello" aria-hidden="true">
          <span className="hello__top">Hello</span>
          <span className="hello__mid">my name is</span>
          <span className="hello__name">Hex</span>
        </div>
        <div>
          <h3 className="h3">The whole closet: {COSTUMES.length} costumes, {HAIRSTYLES.length} hairstyles.</h3>
          <p>
            Free, and earned by using Klip: finishing tasks, asking about your screen, saving and running Routines, saying yes to a habit offer. Each Klip wears one costume and one hairstyle, and keeps what it has unlocked.
          </p>
        </div>
      </div>

      <h4 className="closet__title">Costumes</h4>
      <ul className="sheet">
        {COSTUMES.map((c, i) => (
          <li key={c.id} className="sheet__one" style={{ '--c': LOOKS[LOOK_IDS[i % LOOK_IDS.length]].body, '--tilt': `${((i * 7) % 5) - 2}deg` } as CSSProperties}>
            <Klip look={LOOK_IDS[i % LOOK_IDS.length]} size={92} costume={c.id} gaze={false} label={`A Klip wearing the ${c.name.toLowerCase()}`} />
            <b>{c.name}</b>
            <span>{c.hint}</span>
          </li>
        ))}
      </ul>

      <h4 className="closet__title">Hairstyles</h4>
      <ul className="sheet">
        {HAIRSTYLES.map((h, i) => (
          <li key={h.id} className="sheet__one" style={{ '--c': LOOKS[LOOK_IDS[(i + 3) % LOOK_IDS.length]].body, '--tilt': `${((i * 5) % 5) - 2}deg` } as CSSProperties}>
            <Klip look={LOOK_IDS[(i + 3) % LOOK_IDS.length]} size={92} hair={h.id} gaze={false} label={`A Klip with the ${h.name.toLowerCase()} hairstyle`} />
            <b>{h.name}</b>
            <span>{h.hint}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
