import { useEffect, useState } from 'react'
import { COSTUMES, HAIRSTYLES, ITEMS, towards, type CostumeId, type HairId, type Item, type Progress } from '@shared/achievements'
import type { AppSnapshot, SessionView } from '@shared/ipc'
import { Ghost } from '../ghost/Ghost'
import { CheckIcon, LockIcon } from '../shared/icons'

type Tab = 'costume' | 'hair'

/** The locked item closest to unlocking, to show what to aim for next. */
function nextUp(owned: readonly string[], progress: Progress): Item | undefined {
  let best: { it: Item; left: number } | undefined
  for (const it of ITEMS) {
    if (owned.includes(it.id)) continue
    const t = towards(it, progress)
    const left = (t.need - t.have) / t.need
    if (!best || left < best.left) best = { it, left }
  }
  return best?.it
}

export function Wardrobe({ snap, session }: { snap: AppSnapshot | null; session: SessionView | null }) {
  const [tab, setTab] = useState<Tab>('costume')
  const fresh = snap?.wardrobe.fresh ?? null
  // Opening Style clears the new-item dot everywhere else; keep it on its card for this visit.
  const [newHere, setNewHere] = useState<string | null>(null)
  useEffect(() => {
    if (!fresh) return
    setNewHere(fresh)
    void window.kirogo.seenStyle()
  }, [fresh])

  if (!snap || !session) {
    return (
      <div className="wardrobe" aria-busy="true">
        <span className="skeleton skeleton--hero" />
      </div>
    )
  }
  const w = snap.wardrobe
  const items: readonly Item[] = tab === 'costume' ? COSTUMES : HAIRSTYLES
  const worn = tab === 'costume' ? session.costume : session.hair
  const unlocked = ITEMS.filter((i) => w.owned.includes(i.id)).length
  const next = nextUp(w.owned, w.progress)
  const nextAt = next ? towards(next, w.progress) : null

  const wear = (id: string | null) => {
    if (tab === 'costume') void window.kirogo.equipCostume(session.id, id as CostumeId | null)
    else void window.kirogo.equipHair(session.id, id as HairId | null)
  }

  return (
    <div className="wardrobe">
      <section className="wardrobe__stage" aria-label="Current look">
        <Ghost look={session.look} status="idle" costume={session.costume} hair={session.hair} size={104} float badge={false} />
        <div className="bank">
          <p className="bank__balance">
            <span>
              <strong>{unlocked}</strong> of {ITEMS.length} styles unlocked
            </span>
          </p>
          <p className="bank__earned">
            {next && nextAt ? `Next: ${next.name}. ${next.hint} (${nextAt.have} of ${nextAt.need}).` : 'You’ve unlocked everything.'}
          </p>
        </div>
      </section>

      <div className="segmented segmented--tabs" role="tablist" aria-label="Style">
        {(['costume', 'hair'] as const).map((t) => (
          <button key={t} type="button" role="tab" className="segmented__opt" aria-selected={tab === t} onClick={() => setTab(t)}>
            <span>{t === 'costume' ? 'Costumes' : 'Hair'}</span>
          </button>
        ))}
      </div>

      <ul className="wardrobe__grid" aria-label={tab === 'costume' ? 'Costumes' : 'Hairstyles'}>
        <li>
          <button type="button" className="item" aria-pressed={worn === null} onClick={() => wear(null)}>
            <Ghost look={session.look} status="idle" costume={tab === 'costume' ? null : session.costume} hair={tab === 'hair' ? null : session.hair} size={56} badge={false} />
            <span className="item__name">{tab === 'costume' ? 'No costume' : 'No hair'}</span>
            <span className="item__price">{worn === null ? 'Wearing' : 'Plain'}</span>
          </button>
        </li>
        {items.map((it) => {
          const owned = w.owned.includes(it.id)
          const t = towards(it, w.progress)
          return (
            <li key={it.id}>
              <button
                type="button"
                className="item"
                aria-pressed={owned ? worn === it.id : undefined}
                aria-disabled={!owned || undefined}
                data-state={owned ? 'owned' : 'locked'}
                data-fresh={newHere === it.id || undefined}
                onClick={() => owned && wear(it.id)}
                aria-label={owned ? `Wear ${it.name}` : `${it.name}, locked. ${it.hint}: ${t.have} of ${t.need}.`}
                title={owned ? it.blurb : it.hint}
              >
                <Ghost
                  look={session.look}
                  status="idle"
                  costume={it.kind === 'costume' ? (it.id as CostumeId) : session.costume}
                  hair={it.kind === 'hair' ? (it.id as HairId) : session.hair}
                  size={56}
                  locked={!owned}
                  badge={false}
                />
                <span className="item__name">{it.name}</span>
                <span className="item__price">
                  {owned ? (
                    worn === it.id ? (
                      <>
                        <CheckIcon /> Wearing
                      </>
                    ) : (
                      'Unlocked'
                    )
                  ) : (
                    <>
                      <LockIcon />
                      {it.hint}
                      {t.need > 1 && (
                        <span className="item__count">
                          {Math.min(t.have, t.need)} of {t.need}
                        </span>
                      )}
                    </>
                  )}
                </span>
                {!owned && t.need > 1 && <span className="item__meter" style={{ '--p': t.have / t.need } as React.CSSProperties} aria-hidden="true" />}
              </button>
            </li>
          )
        })}
      </ul>

      <p className="wardrobe__note">Styles unlock as you and your agents get things done. They’re free and stay on this Mac.</p>
    </div>
  )
}
