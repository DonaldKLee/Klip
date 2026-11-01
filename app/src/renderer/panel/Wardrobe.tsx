import { useEffect, useState } from 'react'
import { COSTUMES, HAIRSTYLES, formatTokens, type CostumeId, type HairId, type Item } from '@shared/achievements'
import type { AppSnapshot, SessionView } from '@shared/ipc'
import { Ghost } from '../ghost/Ghost'
import { CheckIcon, LockIcon, TokenIcon } from '../shared/icons'

type Tab = 'costume' | 'hair'

export function Wardrobe({ snap, session }: { snap: AppSnapshot | null; session: SessionView | null }) {
  const [tab, setTab] = useState<Tab>('costume')
  const [confirm, setConfirm] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!confirm) return
    const t = setTimeout(() => setConfirm(null), 4000)
    return () => clearTimeout(t)
  }, [confirm])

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
  const usesKiro = snap.sessions.some((s) => (s.backend ?? snap.setup.selected) === 'kiro')

  const wear = (id: string | null) => {
    if (tab === 'costume') void window.kirogo.equipCostume(session.id, id as CostumeId | null)
    else void window.kirogo.equipHair(session.id, id as HairId | null)
  }
  const choose = async (it: Item) => {
    setError(null)
    if (w.owned.includes(it.id)) return wear(it.id)
    if (confirm !== it.id) return setConfirm(it.id)
    setConfirm(null)
    const r = await window.kirogo.buyItem(it.id)
    if (r.ok) wear(it.id)
    else setError(r.error)
  }

  return (
    <div className="wardrobe">
      <section className="wardrobe__stage" aria-label="Current look">
        <Ghost look={session.look} status="idle" costume={session.costume} hair={session.hair} agent={session.backend} size={104} float badge={false} />
        <div className="bank">
          <p className="bank__balance">
            <TokenIcon />
            <span>
              <strong>{formatTokens(w.balance)}</strong> tokens to spend
            </span>
          </p>
          <p className="bank__earned">
            {formatTokens(w.earned)} earned by your ghosts{w.spent > 0 ? ` · ${formatTokens(w.spent)} spent` : ''}
          </p>
        </div>
      </section>

      <div className="segmented segmented--tabs" role="tablist" aria-label="Wardrobe">
        {(['costume', 'hair'] as const).map((t) => (
          <button key={t} type="button" role="tab" className="segmented__opt" aria-selected={tab === t} onClick={() => setTab(t)}>
            <span>{t === 'costume' ? 'Costumes' : 'Hair'}</span>
          </button>
        ))}
      </div>

      {error && (
        <p className="wardrobe__error" role="alert">
          {error}
        </p>
      )}

      <ul className="wardrobe__grid" aria-label={tab === 'costume' ? 'Costumes' : 'Hairstyles'}>
        <li>
          <button type="button" className="item" aria-pressed={worn === null} onClick={() => wear(null)}>
            <Ghost look={session.look} status="idle" costume={tab === 'costume' ? null : session.costume} hair={tab === 'hair' ? null : session.hair} agent={session.backend} size={56} badge={false} />
            <span className="item__name">{tab === 'costume' ? 'No costume' : 'No hair'}</span>
            <span className="item__price">Free</span>
          </button>
        </li>
        {items.map((it) => {
          const owned = w.owned.includes(it.id)
          const affordable = w.balance >= it.price
          const asking = confirm === it.id
          return (
            <li key={it.id}>
              <button
                type="button"
                className="item"
                aria-pressed={worn === it.id}
                data-state={owned ? 'owned' : asking ? 'confirm' : affordable ? 'buy' : 'locked'}
                onClick={() => void choose(it)}
                aria-label={owned ? `Wear ${it.name}` : asking ? `Confirm: buy ${it.name} for ${formatTokens(it.price)} tokens` : `${it.name}, ${formatTokens(it.price)} tokens${affordable ? '' : `, ${formatTokens(it.price - w.balance)} more needed`}`}
                title={it.blurb}
              >
                <Ghost
                  look={session.look}
                  status="idle"
                  costume={it.kind === 'costume' ? (it.id as CostumeId) : session.costume}
                  hair={it.kind === 'hair' ? (it.id as HairId) : session.hair}
                  agent={session.backend}
                  size={56}
                  locked={!owned && !affordable}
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
                      'Owned'
                    )
                  ) : asking ? (
                    `Buy for ${formatTokens(it.price)}?`
                  ) : (
                    <>
                      {!affordable && <LockIcon />}
                      {formatTokens(it.price)}
                    </>
                  )}
                </span>
                {!owned && !affordable && <span className="item__meter" style={{ '--p': Math.min(1, w.balance / it.price) } as React.CSSProperties} aria-hidden="true" />}
              </button>
            </li>
          )
        })}
      </ul>

      <p className="wardrobe__note">
        Every token your ghosts use goes into the bank, as each agent CLI reports it (new input plus output; cached input doesn’t count).
        {usesKiro && ' Kiro CLI may not report tokens; then KiroGo estimates about four characters per token.'} Wardrobe items are cosmetic and stay on this Mac.
      </p>
    </div>
  )
}
