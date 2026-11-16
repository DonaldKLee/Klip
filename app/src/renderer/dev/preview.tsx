/**
 * Development only: `panel.html#preview/<scene>` renders the real panel against a fixture
 * snapshot and a stubbed `window.kirogo`, so a UI change can be looked at (headless Chrome) with
 * no Electron, no Mac permissions and no real data. Never part of a build: it is imported only
 * behind `import.meta.env.DEV`.
 */
import type { ReactElement } from 'react'
import type { AppSnapshot, ActivityItem } from '@shared/ipc'
import { buildReceipt } from '@shared/receipt'
import type { HistoryTask } from '@shared/history'
import { Panel } from '../panel/Panel'
import { History } from '../panel/History'
import { Receipt, ReceiptBody } from '../panel/Receipt'
import { message, session, snapshot } from './fixture'

const NOW = Date.now()

const ITEMS: ActivityItem[] = [
  { id: 'i1', sessionId: 'g1', at: NOW - 80_000, action: { kind: 'observe', app: { bundleId: 'x', name: 'Preview' } } as never, decision: 'allow', rule: 'r', reason: '', status: 'ok', summary: '', taskId: 't1', taskTitle: 'Copy the totals into the expense form' },
  { id: 'i2', sessionId: 'g1', at: NOW - 70_000, action: { kind: 'click', app: { bundleId: 'y', name: 'Safari' }, target: { label: 'Amount' } } as never, decision: 'allow', rule: 'r', reason: '', status: 'ok', summary: '', taskId: 't1' },
  { id: 'i3', sessionId: 'g1', at: NOW - 60_000, action: { kind: 'type', app: { bundleId: 'y', name: 'Safari' }, textLength: 6 } as never, decision: 'ask', rule: 'r', reason: '', status: 'ok', summary: '', taskId: 't1' },
  { id: 'i4', sessionId: 'g1', at: NOW - 50_000, action: { kind: 'keys', app: { bundleId: 'y', name: 'Safari' }, keys: 'return' } as never, decision: 'ask', rule: 'r', reason: '', status: 'declined', summary: 'You declined.', taskId: 't1' },
  { id: 'i5', sessionId: 'g1', at: NOW - 40_000, action: { kind: 'click', app: { bundleId: 'z', name: 'Finder' }, target: { label: 'Delete' } } as never, decision: 'deny', rule: 'blocked_app', reason: 'That app is off-limits for agents.', status: 'denied', summary: '', taskId: 't1' },
]
const receipt = buildReceipt(ITEMS, { id: 't1', startedAt: NOW - 85_000, endedAt: NOW - 5000, outcome: 'done', plan: { goal: 'Copy the receipt totals into the expense form', doneWhen: 'The form shows Total $184.20' } })!

const usage = (used: number): Partial<AppSnapshot> => ({ usage: { kiro: { agent: 'kiro', windows: [{ id: 'credits', label: 'Monthly credits', minutes: null, usedPercent: used, resetsAt: NOW + 3 * 86_400_000, resetsText: null }], limited: false, plan: null, fetchedAt: NOW, error: null } } })

function scene(name: string): AppSnapshot {
  const klip = session({ messages: [message('user', 'Copy the totals from the receipt into the expense form'), message('ghost', 'Done. The form now shows **$184.20**.'), message('system', 'Done · 5 steps', { id: 'receipt:t1', receipt })] })
  switch (name) {
    case 'empty':
      return snapshot({ sessions: [session()], setup: { ...snapshot().setup, practice: 'offered' } })
    case 'chat':
      return snapshot({ sessions: [klip], ...usage(58) })
    case 'low':
      return snapshot({ sessions: [klip], ...usage(94) })
    case 'approval':
      return snapshot({ sessions: [session({ ...klip, taskRunning: true, approval: { id: 'a1', action: { kind: 'click', app: { bundleId: 'y', name: 'Safari' }, target: { label: 'Submit' } } as never, reason: '“Submit” sounds like it could submit something.', expiresAt: NOW + 42_000 } })] })
    case 'question':
      return snapshot({
        sessions: [
          session({
            ...klip,
            taskRunning: true,
            messages: [message('user', 'File the receipt from my Downloads'), message('ghost', 'There are two receipts from this week. Which one should I file?')],
            question: { id: 'q1', question: 'There are two receipts from this week. Which one should I file?', options: ['Receipt-1042.pdf (Nov 12, $184.20)', 'Receipt-1043.pdf (Nov 14, $36.00)', 'Both of them'], late: false },
          }),
        ],
      })
    case 'waiting':
      return snapshot({ sessions: [klip, session({ id: 'g2', name: 'Wisp', look: 'frost', primary: false, taskRunning: true, approval: { id: 'a2', action: { kind: 'click', app: { bundleId: 'm', name: 'Mail' }, target: { label: 'Send' } } as never, reason: 'Sends need your OK.', expiresAt: NOW + 38_000 } })] })
    case 'setup-ai':
      return snapshot({ setup: { ...snapshot().setup, backends: snapshot().setup.backends.map((b) => ({ ...b, installed: false })), permissions: null, disclosureAccepted: false } })
    case 'setup-signin':
      return snapshot({ setup: { ...snapshot().setup, backends: snapshot().setup.backends.map((b) => (b.id === 'kiro' ? { ...b, problem: 'Kiro CLI needs you to sign in.' } : b)), disclosureAccepted: false } })
    case 'setup-tools':
      return snapshot({ setup: { ...snapshot().setup, ghostHandsProgress: { phase: 'install', done: 14, total: 31, startedAt: NOW - 30_000 }, disclosureAccepted: false } })
    case 'setup-failed':
      return snapshot({ setup: { ...snapshot().setup, ghostHandsProblem: 'Klip couldn’t download its desktop tools. Check your internet connection.', ghostHandsCause: 'network', disclosureAccepted: false } })
    case 'setup-data':
      return snapshot({ setup: { ...snapshot().setup, disclosureAccepted: false } })
    case 'finale':
      return snapshot({ setup: { ...snapshot().setup, practice: 'offered' } })
    default:
      return snapshot()
  }
}

function history(): HistoryTask[] {
  const mk = (id: string, minsAgo: number, title: string, skipped: boolean): HistoryTask => ({ taskId: id, sessionId: 'g1', agent: { name: 'Klip', look: 'mist' }, title, chatId: 'c1', startedAt: NOW - minsAgo * 60_000, receipt: { ...receipt, taskId: id, counts: skipped ? receipt.counts : { ...receipt.counts, declined: 0, blocked: 0 } } })
  return [mk('t1', 12, 'Copy the receipt totals into the expense form', true), mk('t2', 90, 'What is this error?', false), mk('t3', 26 * 60, 'Send the weekly report to Katie', true)]
}

/** Installs the stub and returns what to render, or null when the hash is not a preview. */
export function previewPanel(hash: string): ReactElement | null {
  if (!hash.startsWith('#preview')) return null
  const name = hash.split('/')[1] ?? 'chat'
  const snap = scene(name)
  const stub = new Proxy(
    {},
    {
      get: (_t, prop: string) => {
        if (prop === 'onSnapshot') return (cb: (s: AppSnapshot) => void) => { setTimeout(() => cb(snap), 0); return () => undefined }
        if (prop === 'getSnapshot') return () => Promise.resolve(snap)
        if (prop === 'listHistory') return () => Promise.resolve({ tasks: history(), nextBefore: null })
        if (prop === 'getSetupLog') return () => Promise.resolve('error: Failed to fetch `https://pypi.org/simple/mcp/`\n  Caused by: error sending request')
        if (prop.startsWith('on')) return () => () => undefined
        return () => Promise.resolve(undefined)
      },
    },
  )
  ;(window as unknown as { kirogo: unknown }).kirogo = stub
  // The panel starts at the chat; History and the other views open from the sidebar in the page.
  if (name === 'history') return <div className="panel" style={{ display: 'block', height: '100vh', overflow: 'auto' }}><History snap={snap} focusTask="t1" onGoChat={() => undefined} /></div>
  if (name === 'receipt') return <div className="chat" style={{ padding: 24, maxWidth: 520 }}><Receipt receipt={receipt} /><div className="receipt" style={{ marginTop: 16 }}><ReceiptBody receipt={receipt} /></div></div>
  // #preview/<scene>/<view> opens a sidebar view after the first paint, for looking at it.
  const view = hash.split('/')[2]
  // A view that starts with "q:" is a CSS selector to click instead (#preview/chat/q:.who).
  if (view) setTimeout(() => (view.startsWith('q:') ? document.querySelector<HTMLElement>(decodeURIComponent(view.slice(2)))?.click() : [...document.querySelectorAll<HTMLElement>('.sidenav__item')].find((b) => b.textContent?.toLowerCase().includes(view))?.click()), 400)
  return <Panel />
}
