import { LOOKS } from '@shared/ghosts'
import { describeAction } from '@shared/describe-action'
import type { Waiting } from '@shared/waiting'
import { useCountdown } from './useSnapshot'

/**
 * "Wisp needs you: Click "Send" in Mail? 38 s +1 more [Show]". One button, Show: it selects that
 * agent so its full card, with the reason and the preview, is on screen. There is no Approve here.
 */
export function WaitingBanner({ waiting, onShow }: { waiting: Waiting; onShow: (sessionId: string) => void }) {
  const seconds = useCountdown(waiting.approval.expiresAt)
  const action = `${describeAction(waiting.approval.action)}?`
  const hue = LOOKS.find((l) => l.id === waiting.look)?.hue
  return (
    <div className="waiting" role="status" aria-label={`${waiting.name} needs you: ${action} Show.`}>
      <span className="waiting__dot" style={hue ? { background: hue } : undefined} aria-hidden="true" />
      <span className="waiting__text" aria-hidden="true">
        <span className="waiting__action">
          {waiting.name} needs you: {action}
        </span>
        <span className="waiting__meta">
          <span className="waiting__time">{seconds} s</span>
          {waiting.others > 0 && <span className="waiting__more"> +{waiting.others} more</span>}
        </span>
      </span>
      <button type="button" className="btn btn--primary btn--small" onClick={() => onShow(waiting.sessionId)}>
        Show
      </button>
    </div>
  )
}
