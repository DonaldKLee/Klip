import type { ActivityItem, AppSnapshot } from '@shared/ipc'
import alertIcon from '../assets/icons/alert.png'
import checkIcon from '../assets/icons/check.png'
import cyanDot from '../assets/icons/dot-cyan.png'
import liveIcon from '../assets/icons/live.png'
import pauseIcon from '../assets/icons/pause.png'
import violetDot from '../assets/icons/dot-violet.png'
import { describeAction, formatTime } from '../shared/describe'

const STATUS: Record<ActivityItem['status'], { icon: string; label: string }> = {
  pending: { icon: violetDot, label: 'Waiting for approval' },
  running: { icon: liveIcon, label: 'Running' },
  ok: { icon: checkIcon, label: 'Done' },
  failed: { icon: alertIcon, label: 'Failed' },
  denied: { icon: alertIcon, label: 'Blocked' },
  declined: { icon: pauseIcon, label: 'Declined' },
}

function detail(a: ActivityItem): string {
  if (a.status === 'denied') return a.reason
  if (a.status === 'declined') return a.summary || 'You declined.'
  if (a.status === 'pending') return a.reason
  const approved = a.decision === 'ask' ? 'You approved it. ' : ''
  return approved + (a.summary || '')
}

export function Activity({ snap }: { snap: AppSnapshot | null }) {
  if (!snap) {
    return (
      <div className="activity" aria-busy="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="row">
            <span className="skeleton skeleton--icon" />
            <span className="skeleton skeleton--line" style={{ width: `${70 - i * 8}%` }} />
          </div>
        ))}
      </div>
    )
  }

  const items = [...snap.activity].reverse().filter((a) => a.action.kind !== 'wait')
  const byId = new Map(snap.sessions.map((s) => [s.id, s]))
  if (items.length === 0) {
    return (
      <div className="empty empty--compact">
        <img src={cyanDot} width={32} height={32} alt="" />
        <h2 className="empty__title">No actions yet</h2>
        <p className="empty__text">Every look, click and keystroke your ghosts make shows up here, including the ones KiroGo blocked or you declined.</p>
      </div>
    )
  }

  return (
    <ol className="activity" aria-label="Actions, newest first">
      {items.map((a) => {
        const s = STATUS[a.status]
        const text = describeAction(a.action)
        const more = detail(a)
        const who = byId.get(a.sessionId)
        return (
          <li key={a.id} className="row" data-status={a.status}>
            <img className="row__icon" src={s.icon} width={20} height={20} alt={s.label} title={s.label} />
            <div className="row__main">
              <p className="row__title" title={text}>
                {who && (
                  <span className="row__who" data-look={who.look}>
                    {who.name}
                  </span>
                )}
                {text}
              </p>
              {more && (
                <p className="row__detail" title={more}>
                  {more}
                </p>
              )}
            </div>
            <time className="row__time" dateTime={new Date(a.at).toISOString()}>
              {formatTime(a.at)}
            </time>
          </li>
        )
      })}
    </ol>
  )
}
