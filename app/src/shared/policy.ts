/**
 * The policy engine: a pure function from an action and context to allow, ask or deny.
 * It reads only the structured action fields that ghost-hands resolved from macOS
 * (app, target role and label, key combo), never model text, and it is configured only
 * from KiroGo's own settings. See .kiro/steering/security.md.
 */

import type { Action, AppRef } from './protocol'

export type Decision = 'allow' | 'ask' | 'deny'

/**
 * How often the ghost stops to ask, chosen by the user in KiroGo (never by the agent).
 * Hard limits apply in every mode: blocked apps, password fields, KiroGo itself, no task,
 * and the per-task limits are always denied.
 */
export type ApprovalMode = 'ask_every' | 'ask_risky' | 'run_free'

export const APPROVAL_MODES: readonly { id: ApprovalMode; name: string; help: string }[] = [
  { id: 'ask_every', name: 'Ask every time', help: 'Approve each click, drag, keystroke and scroll.' },
  { id: 'ask_risky', name: 'Ask when risky', help: 'Approve Send, Submit, Delete, Return and similar.' },
  { id: 'run_free', name: 'Run free', help: 'No approvals. Blocked apps and password fields stay off-limits.' },
]

export function isApprovalMode(v: unknown): v is ApprovalMode {
  return v === 'ask_every' || v === 'ask_risky' || v === 'run_free'
}

export interface Verdict {
  decision: Decision
  /** Shown to the user on approval cards and returned to the agent on denial. */
  reason: string
  /** Stable rule id, for the audit log and tests. */
  rule: string
}

export interface PolicyConfig {
  /** Bundle ids the ghost may not observe or act in. */
  blockedApps: string[]
  /** Bundle ids where every input action needs approval. */
  askApps: string[]
  /** Words in a target's label that make a click need approval. */
  riskyWords: string[]
  /** Canonical key combos that need approval. */
  askKeys: string[]
  limits: {
    maxActionsPerTask: number
    maxTaskMs: number
    maxConsecutiveErrors: number
  }
}

export interface PolicyContext {
  /** Whether a task (agent turn started from KiroGo) is running. */
  taskActive: boolean
  actionsThisTask: number
  taskStartedAt: number
  now: number
  consecutiveErrors: number
  /** KiroGo's own process ids: the ghost may never act on KiroGo itself. */
  selfPids: number[]
  mode: ApprovalMode
  /** Another ghost holds the desktop. Only one ghost may observe or control it at a time. */
  desktopBusy: boolean
  /** Name of the ghost holding the desktop, for the denial message. */
  desktopHolder?: string
  /** A Glance task: it may look at the screen, never act. */
  observeOnly?: boolean
}

export const DEFAULT_POLICY: PolicyConfig = {
  blockedApps: [
    'com.apple.Terminal',
    'com.googlecode.iterm2',
    'dev.warp.Warp-Stable',
    'com.mitchellh.ghostty',
    'com.apple.keychainaccess',
    'com.apple.systempreferences',
    'com.apple.SystemSettings',
    'com.apple.Passwords',
    'com.1password.1password',
    'com.bitwarden.desktop',
  ],
  askApps: ['com.apple.mail', 'com.apple.MobileSMS', 'com.tinyspeck.slackmacgap', 'com.microsoft.teams2', 'com.hnc.Discord'],
  riskyWords: [
    'send', 'submit', 'pay', 'buy', 'purchase', 'place order', 'checkout', 'check out', 'delete', 'remove', 'erase',
    'trash', 'confirm', 'transfer', 'publish', 'post', 'sign out', 'log out', 'unsubscribe', 'uninstall', 'quit',
    'reply all', 'empty', 'reset', 'merge', 'deploy', 'donate', 'subscribe',
  ],
  askKeys: ['return', 'cmd+return', 'cmd+q', 'cmd+delete', 'cmd+shift+delete', 'cmd+alt+escape', 'cmd+alt+delete', 'cmd+w', 'cmd+shift+w'],
  limits: { maxActionsPerTask: 120, maxTaskMs: 10 * 60_000, maxConsecutiveErrors: 5 },
}

const INPUT_KINDS = new Set<Action['kind']>(['click', 'type', 'keys', 'scroll', 'drag'])

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function matchRiskyWord(label: string, words: readonly string[]): string | null {
  const normalized = label.toLowerCase().replace(/\s+/g, ' ')
  for (const word of words) {
    const w = word.trim().toLowerCase()
    if (!w) continue
    if (new RegExp(`(^|[^a-z0-9])${escapeRegExp(w)}($|[^a-z0-9])`).test(normalized)) return word
  }
  return null
}

function appName(app: AppRef | null): string {
  return app?.name || 'this app'
}

const allow = (rule: string, reason = ''): Verdict => ({ decision: 'allow', reason, rule })
const ask = (rule: string, reason: string): Verdict => ({ decision: 'ask', reason, rule })
const deny = (rule: string, reason: string): Verdict => ({ decision: 'deny', reason, rule })

export function evaluate(action: Action, config: PolicyConfig, ctx: PolicyContext): Verdict {
  const verdict = evaluateRisk(action, config, ctx)
  if (verdict.decision === 'deny' || action.kind === 'observe' || action.kind === 'wait') return verdict
  switch (ctx.mode) {
    case 'ask_risky':
      return verdict
    case 'run_free':
      return verdict.decision === 'ask' ? allow(`run_free:${verdict.rule}`) : verdict
    case 'ask_every':
      return verdict.decision === 'allow' ? ask(`ask_every:${verdict.rule}`, 'You asked to approve every action.') : verdict
  }
}

/**
 * The ask-when-risky verdict, which the approval mode then relaxes or tightens.
 * An ask's reason says why it is risky; the approval card already names the action.
 */
function evaluateRisk(action: Action, config: PolicyConfig, ctx: PolicyContext): Verdict {
  // 1. No task, no action. ghost-hands only acts on behalf of a task the user started.
  if (!ctx.taskActive) return deny('no_task', 'No task is running in KiroGo.')
  if (ctx.observeOnly && action.kind !== 'observe' && action.kind !== 'wait') return deny('observe_only', 'Glance only looks at the screen; it never clicks or types.')
  if (ctx.desktopBusy) return deny('desktop_busy', `${ctx.desktopHolder ?? 'Another ghost'} is using the desktop right now. Only one ghost can use it at a time.`)

  // 2. Limits.
  const { limits } = config
  if (ctx.actionsThisTask >= limits.maxActionsPerTask) return deny('limit_actions', `This task reached its limit of ${limits.maxActionsPerTask} actions.`)
  if (ctx.now - ctx.taskStartedAt > limits.maxTaskMs) return deny('limit_time', `This task ran longer than ${Math.round(limits.maxTaskMs / 60_000)} minutes.`)
  if (ctx.consecutiveErrors >= limits.maxConsecutiveErrors) return deny('limit_errors', `${limits.maxConsecutiveErrors} actions in a row failed, so KiroGo stopped this task.`)

  const app = action.app
  // A drag touches two places; both ends are judged.
  const apps = action.kind === 'drag' ? [app, action.dropApp] : [app]
  // 3. KiroGo itself: the ghost must never click its own approval buttons.
  if (apps.some((a) => a && ctx.selfPids.includes(a.pid))) return deny('self', 'The ghost can’t operate KiroGo itself.')

  // 4. Blocked apps, for every kind of action including observation.
  const blocked = apps.find((a) => a && config.blockedApps.includes(a.bundleId))
  if (blocked) return deny('blocked_app', `${appName(blocked)} is blocked in KiroGo’s settings.`)

  // 5. Password fields.
  if ('target' in action && action.target?.secure) return deny('secure_field', 'The ghost never touches password fields.')
  if (action.kind === 'drag' && action.dropTarget?.secure) return deny('secure_field', 'The ghost never touches password fields.')

  switch (action.kind) {
    case 'observe':
    case 'wait':
      return allow('read_only')
    case 'open_app':
      return config.askApps.includes(action.app.bundleId) ? ask('ask_app', `You asked to approve everything in ${appName(action.app)}.`) : allow('open_app')
    default:
      break
  }

  const askApp = INPUT_KINDS.has(action.kind) ? apps.find((a) => a && config.askApps.includes(a.bundleId)) : undefined
  if (askApp) return ask('ask_app', `Every action in ${appName(askApp)} needs your approval.`)

  switch (action.kind) {
    case 'click': {
      const label = action.target?.label ?? ''
      const word = matchRiskyWord(label, config.riskyWords)
      if (word) return ask('risky_label', `“${label.trim()}” sounds like it could ${word.toLowerCase()} something.`)
      return allow('click')
    }
    case 'type':
      if (action.hasNewline) return ask('type_newline', 'It ends in Return, which can submit a form.')
      return allow('type')
    case 'keys':
      if (config.askKeys.includes(action.keys)) return ask('risky_keys', `${formatKeys(action.keys)} can submit, close or quit things.`)
      return allow('keys')
    case 'scroll':
      return allow('scroll')
    case 'drag': {
      for (const t of [action.target, action.dropTarget]) {
        const label = t?.label ?? ''
        const word = matchRiskyWord(label, config.riskyWords)
        if (word) return ask('risky_label', `“${label.trim()}” sounds like it could ${word.toLowerCase()} something.`)
      }
      return allow('drag')
    }
  }
}

const KEY_LABELS: Record<string, string> = { cmd: '⌘', ctrl: '⌃', alt: '⌥', shift: '⇧', return: 'Return', delete: 'Delete', escape: 'Esc', tab: 'Tab', space: 'Space' }

export function formatKeys(keys: string): string {
  return keys
    .split('+')
    .map((k) => KEY_LABELS[k] ?? (k.length === 1 ? k.toUpperCase() : k[0]!.toUpperCase() + k.slice(1)))
    .join('')
}
