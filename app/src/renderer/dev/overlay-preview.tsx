/**
 * Development only: `overlay.html#preview/<scene>` renders the real overlay on a fixture, for
 * looking at its states in a browser (approval bubble, control pill, paused bar, caption,
 * speech). Never part of a build: loaded only behind `import.meta.env.DEV`.
 */
import type { ReactElement } from 'react'
import type { AppSnapshot, SessionView } from '@shared/ipc'
import { Overlay } from '../overlay/Overlay'
import { message, session, snapshot } from './fixture'

const NOW = Date.now()

function scene(name: string): AppSnapshot {
  const w = window.innerWidth
  const h = window.innerHeight
  const at = { x: w - 140, y: h - 140 }
  const working = (over: Partial<SessionView>): SessionView => session({ home: at, taskRunning: true, hasDesktop: true, ghost: { status: 'acting', taskActive: true, actionId: 'a', target: null, perch: null, glideMs: null, actionKind: 'click', actionDetail: null, scan: null, message: 'Clicking “Amount” in Safari' }, ...over })
  const base = { displays: [{ x: 0, y: 0, width: w, height: h }] }
  switch (name) {
    case 'approval':
      return snapshot({ ...base, desktopHolderId: 'g1', sessions: [working({ approval: { id: 'a1', action: { kind: 'click', app: { bundleId: 'y', name: 'Safari' }, target: { label: 'Submit', role: 'AXButton', secure: false } } as never, reason: '“Submit” sounds like it could submit something.', expiresAt: NOW + 42_000 }, ghost: { status: 'asking', taskActive: true, actionId: 'a', target: null, perch: null, glideMs: null, actionKind: 'click', actionDetail: null, scan: null, message: 'Needs you' } })] })
    case 'paused':
      return snapshot({ ...base, paused: true, sessions: [working({})] })
    case 'doodle':
      return snapshot({
        ...base,
        sessions: [session({ home: at })],
        doodle: {
          windowId: 'w1',
          window: { x: 80, y: 80, width: 760, height: 460 },
          marks: [
            { id: 'm1', kind: 'highlight', rect: { x: 40, y: 60, width: 250, height: 22 } },
            { id: 'm2', kind: 'circle', rect: { x: 40, y: 140, width: 110, height: 34 } },
            { id: 'm3', kind: 'underline', rect: { x: 220, y: 146, width: 180, height: 22 } },
            { id: 'm4', kind: 'arrow', rect: { x: 450, y: 240, width: 60, height: 30 }, to: { x: 330, y: 300 } },
            { id: 'm5', kind: 'badge', n: 1, rect: { x: 60, y: 300, width: 120, height: 30 } },
            { id: 'm6', kind: 'box', rect: { x: 300, y: 290, width: 140, height: 40 } },
          ],
        },
      })
    case 'saylong':
      return snapshot({ ...base, sessions: [working({ home: { x: w / 2, y: h / 2 }, messages: [message('user', 'Copy the totals'), message('ghost', 'I found the receipt in Preview. The subtotal is $171.40, tax is $12.80 and the total is $184.20. I am now typing the total into the Amount field of the expense form in Safari, and after that I will file the PDF into Receipts/2026 so it is easy to find next month when you do your taxes.', { streaming: true })] })] })
    case 'say':
      return snapshot({ ...base, sessions: [session({ home: { x: w / 2, y: h / 2 }, ghost: { status: 'done', taskActive: false, actionId: null, target: null, perch: null, glideMs: null, actionKind: null, actionDetail: null, scan: null, message: 'Done. The form shows $184.20 and the receipt is in Receipts/2026. I did not press Return because you said no.' } })] })
    case 'hey-waiting':
    case 'hey-hearing': {
      const s = snapshot({ ...base, sessions: [session({ home: at })] })
      const hearing = name === 'hey-hearing'
      return { ...s, voice: { ...s.voice!, hey: { on: true, phase: hearing ? 'hearing' : 'waiting', problem: null, ...(hearing ? { heard: 'open my email and reply to Sam saying I will be ten minutes late' } : {}) } } }
    }
    default:
      return snapshot({ ...base, desktopHolderId: 'g1', sessions: [working({ queued: ['File the PDF in Receipts'], taskAllowed: [{ key: 'ask_app|slack', label: 'Not asking in Slack' }] })] })
  }
}

export function previewOverlay(hash: string): ReactElement | null {
  if (!hash.startsWith('#preview')) return null
  const snap = scene(hash.split('/')[1] ?? 'control')
  ;(window as unknown as { kirogo: unknown }).kirogo = new Proxy(
    {},
    {
      get: (_t, prop: string) => {
        if (prop === 'onSnapshot') return (cb: (s: AppSnapshot) => void) => (setTimeout(() => cb(snap), 0), () => undefined)
        if (prop === 'getSnapshot') return () => Promise.resolve(snap)
        if (prop.startsWith('on')) return () => () => undefined
        return () => Promise.resolve(undefined)
      },
    },
  )
  document.body.style.background = hash.includes('clear') ? 'transparent' : hash.includes('white') ? '#ffffff' : '#000000'
  return <Overlay />
}
