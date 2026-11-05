'use client'

/**
 * Dress up a Klip, in a properties panel like a design tool's: name, color, which agent
 * it runs on, costume and hairstyle. The same choices as the helper's profile in the app.
 */

import { useState, type CSSProperties } from 'react'

import { Klip } from './Klip'
import { Nametag } from './Ui'
import { AGENTS, COSTUMES, HAIRSTYLES, LOOKS, LOOK_IDS, type AgentId, type CostumeId, type HairId, type LookId } from '@/lib/site'

const MAX_NAME = 24

export function Wardrobe() {
  const [name, setName] = useState('Hex')
  const [look, setLook] = useState<LookId>('dusk')
  const [agent, setAgent] = useState<AgentId>('claude')
  const [costume, setCostume] = useState<CostumeId | null>('witch-hat')
  const [hair, setHair] = useState<HairId | null>(null)
  const [hop, setHop] = useState(0)
  const bump = () => setHop((h) => h + 1)

  const shown = name.trim() || 'Klip'
  const item = costume ? COSTUMES.find((c) => c.id === costume) : null
  const style = hair ? HAIRSTYLES.find((h) => h.id === hair) : null

  return (
    <div className="wardrobe">
      <div className="wardrobe__stage" style={{ '--look': LOOKS[look].body } as CSSProperties}>
        <span className="wardrobe__grid" aria-hidden="true" />
        <div className="wardrobe__klip" key={hop}>
          <Nametag name={shown} agent={agent} status="ready" look={look} />
          <Klip look={look} size={232} costume={costume} hair={hair} float label={`${shown}, a ${LOOKS[look].name.toLowerCase()} Klip${item ? ` wearing a ${item.name.toLowerCase()}` : ''}${style ? ` with a ${style.name.toLowerCase()}` : ''}`} />
        </div>
        <p className="wardrobe__unlock" aria-live="polite">
          {item || style ? (
            <>
              In the app, you earn these: {[item, style].filter(Boolean).map((x) => `${x!.name} (${x!.hint.toLowerCase()})`).join(', ')}.
            </>
          ) : (
            'No outfit. Still adorable.'
          )}
        </p>
      </div>

      <div className="props" role="group" aria-label="Your Klip">
        <p className="props__title">Properties</p>

        <label className="props__row">
          <span className="props__label">Name</span>
          <input className="props__input" value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value.replace(/[\u0000-\u001f]/g, ''))} spellCheck={false} />
        </label>

        <fieldset className="props__row">
          <legend className="props__label">Color</legend>
          <div className="swatches">
            {LOOK_IDS.map((id) => (
              <label key={id} className="swatch" style={{ '--c': LOOKS[id].body } as CSSProperties} title={LOOKS[id].name}>
                <input type="radio" name="look" checked={look === id} onChange={() => (setLook(id), bump())} />
                <span className="sr-only">{LOOKS[id].name}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="props__row">
          <legend className="props__label">Runs on</legend>
          <div className="segmented">
            {(Object.keys(AGENTS) as AgentId[]).map((id) => (
              <label key={id} className="segmented__opt">
                <input type="radio" name="agent" checked={agent === id} onChange={() => setAgent(id)} />
                <span>{AGENTS[id].name}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="props__row">
          <legend className="props__label">Costume</legend>
          <div className="items">
            <Item group="costume" label="None" checked={costume === null} onPick={() => (setCostume(null), bump())} />
            {COSTUMES.map((c) => (
              <Item group="costume" key={c.id} label={c.name} checked={costume === c.id} onPick={() => (setCostume(c.id), bump())}>
                <Klip look={look} size={44} costume={c.id} gaze={false} />
              </Item>
            ))}
          </div>
        </fieldset>

        <fieldset className="props__row">
          <legend className="props__label">Hair</legend>
          <div className="items">
            <Item group="hair" label="None" checked={hair === null} onPick={() => (setHair(null), bump())} />
            {HAIRSTYLES.map((h) => (
              <Item group="hair" key={h.id} label={h.name} checked={hair === h.id} onPick={() => (setHair(h.id), bump())}>
                <Klip look={look} size={44} hair={h.id} gaze={false} />
              </Item>
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  )
}

function Item({ group, label, checked, onPick, children }: { group: string; label: string; checked: boolean; onPick: () => void; children?: React.ReactNode }) {
  return (
    <label className="item" title={label}>
      <input type="radio" name={group} checked={checked} onChange={onPick} />
      {children ?? <span className="item__none" aria-hidden="true" />}
      <span className="sr-only">{label}</span>
    </label>
  )
}
