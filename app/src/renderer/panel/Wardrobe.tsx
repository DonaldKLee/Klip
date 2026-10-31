import { COSTUMES, costume, type CostumeId } from '@shared/achievements'
import type { AppSnapshot } from '@shared/ipc'
import { Ghost } from '../ghost/Ghost'
import { LockIcon } from '../shared/icons'

export function Wardrobe({ snap }: { snap: AppSnapshot | null }) {
  if (!snap) {
    return (
      <div className="wardrobe" aria-busy="true">
        <span className="skeleton skeleton--hero" />
      </div>
    )
  }
  const { unlocked, equipped, fresh } = snap.wardrobe
  const current = equipped ? costume(equipped) : null
  const equip = (id: CostumeId | null) => void window.kirogo.equipCostume(id)

  return (
    <div className="wardrobe">
      <section className="wardrobe__stage" aria-label="Current look">
        <Ghost status="idle" costume={equipped} size={112} float />
        <div>
          <h2 className="wardrobe__name">{current?.name ?? 'No costume'}</h2>
          <p className="wardrobe__count">
            {unlocked.length} of {COSTUMES.length} unlocked
          </p>
        </div>
      </section>

      <ul className="wardrobe__grid" aria-label="Costumes">
        <li>
          <button type="button" className="costume" aria-pressed={equipped === null} onClick={() => equip(null)}>
            <Ghost status="idle" costume={null} size={56} />
            <span className="costume__name">No costume</span>
            <span className="costume__hint">Just the ghost.</span>
          </button>
        </li>
        {COSTUMES.map((c) => {
          const owned = unlocked.includes(c.id)
          return (
            <li key={c.id}>
              <button type="button" className="costume" aria-pressed={equipped === c.id} disabled={!owned} onClick={() => equip(c.id)} aria-describedby={`hint-${c.id}`}>
                <Ghost status="idle" costume={c.id} size={56} locked={!owned} />
                <span className="costume__name">
                  {!owned && <LockIcon />}
                  {c.name}
                  {fresh === c.id && <span className="chip chip--new">New</span>}
                </span>
                <span className="costume__hint" id={`hint-${c.id}`}>
                  {owned ? c.unlocked : c.hint}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
