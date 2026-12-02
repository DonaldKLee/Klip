import { useState } from 'react'
import { COSTUMES, HAIRSTYLES, ITEMS, type CostumeId, type HairId, type Item } from '@shared/achievements'
import { LOOKS, MAX_NAME_LENGTH, type LookId } from '@shared/ghosts'
import type { AppSnapshot, BackendId, SessionView } from '@shared/ipc'
import { Ghost } from '../ghost/Ghost'

/** One select built from ITEMS: owned entries pick, a locked one shows its unlock hint and can't be chosen. */
function ItemSelect({ label, items, worn, owned, onWear }: { label: string; items: readonly Item[]; worn: string | null; owned: readonly string[]; onWear: (id: string | null) => void }) {
  return (
    <label className="props__row">
      <span className="props__key">{label}</span>
      <select
        className="props__select"
        value={worn ?? ''}
        onChange={(e) => onWear(e.target.value === '' ? null : e.target.value)}
      >
        <option value="">None</option>
        {items.map((it) => {
          const has = owned.includes(it.id)
          return (
            <option key={it.id} value={it.id} disabled={!has}>
              {has ? it.name : `${it.name} (${it.hint})`}
            </option>
          )
        })}
      </select>
    </label>
  )
}

/**
 * A Figma-style inspector for the selected Klip, like the website's Crew panel: Name, Color, Runs on,
 * Costume and Hair in one place. Layout only — every control reuses an existing IPC call, and the
 * full unlockable grid stays reachable through "See all". No new capability.
 */
export function Properties({ snap, session, onSeeAll }: { snap: AppSnapshot | null; session: SessionView | null; onSeeAll: () => void }) {
  const [name, setName] = useState(session?.name ?? '')

  if (!snap || !session) {
    return (
      <div className="props" aria-busy="true">
        <span className="skeleton skeleton--block" />
      </div>
    )
  }

  const owned = snap.wardrobe.owned
  const commitName = () => {
    const n = name.trim()
    if (n && n !== session.name && !session.primary) void window.kirogo.renameGhost(session.id, n)
    else setName(session.name)
  }
  // "Runs on": Default, then each installed backend. Local lives on its own page, so it is not duplicated here.
  const backends = [{ id: null as BackendId | null, label: 'Default' }, ...snap.setup.backends.map((b) => ({ id: b.id as BackendId, label: b.name.replace(/ CLI$/, '') }))]

  return (
    <div className="props">
      <section className="props__stage" aria-label="Current look">
        <Ghost look={session.look} status="idle" costume={session.costume} hair={session.hair} size={72} float badge={false} />
      </section>

      <div className="props__sheet">
        <label className="props__row">
          <span className="props__key">Name</span>
          <input
            className="props__input"
            value={name}
            maxLength={MAX_NAME_LENGTH + 8}
            readOnly={session.primary}
            spellCheck={false}
            title={session.primary ? 'Klip keeps its name' : undefined}
            onChange={(e) => setName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        </label>

        <div className="props__row props__row--top">
          <span className="props__key">Color</span>
          <div className="props__swatches" role="radiogroup" aria-label="Color">
            {LOOKS.map((l) => {
              const taken = snap.sessions.find((o) => o.id !== session.id && o.look === l.id)
              return (
                <button
                  key={l.id}
                  type="button"
                  role="radio"
                  aria-checked={session.look === l.id}
                  aria-label={taken ? `${l.name} (used by ${taken.name})` : l.name}
                  className="props__swatch"
                  data-on={session.look === l.id || undefined}
                  disabled={Boolean(taken)}
                  title={taken ? `${l.name}: ${taken.name} has this color` : l.name}
                  style={{ background: `var(--look-${l.id})` }}
                  onClick={() => void window.kirogo.setGhostLook(session.id, l.id as LookId)}
                />
              )
            })}
          </div>
        </div>

        <label className="props__row">
          <span className="props__key">Runs on</span>
          <select
            className="props__select"
            value={session.local ? 'local' : (session.backend ?? '')}
            disabled={session.taskRunning}
            onChange={(e) => { if (e.target.value !== 'local') void window.kirogo.setGhostBackend(session.id, e.target.value === '' ? null : (e.target.value as BackendId)) }}
          >
            {backends.map((b) => (
              <option key={b.id ?? 'default'} value={b.id ?? ''}>
                {b.label}
              </option>
            ))}
            {session.local && <option value="local">Local</option>}
          </select>
        </label>

        <ItemSelect label="Costume" items={COSTUMES} worn={session.costume} owned={owned} onWear={(id) => void window.kirogo.equipCostume(session.id, id as CostumeId | null)} />
        <ItemSelect label="Hair" items={HAIRSTYLES} worn={session.hair} owned={owned} onWear={(id) => void window.kirogo.equipHair(session.id, id as HairId | null)} />
      </div>

      <p className="props__note">
        You earn costumes and hair as you and your agents get things done.{' '}
        <button type="button" className="btn btn--underline btn--small" onClick={onSeeAll}>
          See all {ITEMS.length} styles
        </button>
      </p>
    </div>
  )
}
