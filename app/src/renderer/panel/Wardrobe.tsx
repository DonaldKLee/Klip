import { COSTUMES, costume, type CostumeId } from '@shared/achievements'
import type { AppSnapshot, SessionView } from '@shared/ipc'
import { Ghost } from '../ghost/Ghost'
import { LockIcon } from '../shared/icons'

export function Wardrobe({ snap, session }: { snap: AppSnapshot | null; session: SessionView | null }) {
  if (!snap || !session) {
    return (
      <div className="wardrobe" aria-busy="true">
        <span className="skeleton skeleton--hero" />
      </div>
    )
  }
  const { unlocked, fresh } = snap.wardrobe
  const equipped = session.costume
  const current = equipped ? costume(equipped) : null
  const equip = (id: CostumeId | null) => void window.kirogo.equipCostume(session.id, id)

  return (
    <div className="wardrobe">
      <section className="wardrobe__stage" aria-label="Current look">
        <Ghost look={session.look} status="idle" costume={equipped} size={112} float badge={false} />
        <div>
          <h2 className="wardrobe__name">
            {session.name}: {current?.name ?? 'no costume'}
          </h2>
          <p className="wardrobe__count">
            {unlocked.length} of {COSTUMES.length} unlocked
          </p>
        </div>
      </section>

      <ul className="wardrobe__grid" aria-label="Costumes">
        <li>
          <button type="button" className="costume" aria-pressed={equipped === null} onClick={() => equip(null)}>
            <Ghost look={session.look} status="idle" costume={null} size={56} badge={false} />
            <span className="costume__name">No costume</span>
            <span className="costume__hint">Just the ghost.</span>
          </button>
        </li>
        {COSTUMES.map((c) => {
          const owned = unlocked.includes(c.id)
          return (
            <li key={c.id}>
              <button type="button" className="costume" aria-pressed={equipped === c.id} disabled={!owned} onClick={() => equip(c.id)} aria-describedby={`hint-${c.id}`}>
                <Ghost look={session.look} status="idle" costume={c.id} size={56} locked={!owned} badge={false} />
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
