/**
 * The policy engine: a pure function from an action and context to allow, ask or deny.
 * It reads only the structured action fields that ghost-hands resolved from macOS
 * (app, target role and label, key combo), never model text, and it is configured only
 * from KiroGo's own settings. See .kiro/steering/security.md.
 */

import type { Action, AppRef } from './protocol'
import type { ChoiceStep, Step } from './recipes'

export type Decision = 'allow' | 'ask' | 'deny'

/**
 * How often the ghost stops to ask, chosen by the user in KiroGo (never by the agent).
 * Hard limits apply in every mode: blocked apps, password fields, KiroGo itself, no task,
 * and the per-task limits are always denied.
 */
export type ApprovalMode = 'ask_every' | 'ask_risky' | 'run_free'

export const APPROVAL_MODES: readonly { id: ApprovalMode; name: string; help: string }[] = [
  { id: 'ask_risky', name: 'Ask before important steps', help: 'You approve Send, Submit, Pay, Delete, pressing Return and similar.' },
  { id: 'ask_every', name: 'Ask before every step', help: 'You approve each click, drag, keystroke and scroll.' },
  { id: 'run_free', name: 'Full access', help: 'No approvals. Blocked apps and password fields stay off-limits.' },
]

export function isApprovalMode(v: unknown): v is ApprovalMode {
  return v === 'ask_every' || v === 'ask_risky' || v === 'run_free'
}

/**
 * A helper's own approval setting. It can only ask: Run free is never a per-helper or
 * template setting, only the global one under Settings → Advanced.
 */
export type HelperAsk = Exclude<ApprovalMode, 'run_free'>

export function isHelperAsk(v: unknown): v is HelperAsk {
  return v === 'ask_every' || v === 'ask_risky'
}

/** The mode a helper's actions are judged under: its own setting, or else the global one. */
export function effectiveMode(helper: HelperAsk | null | undefined, global: ApprovalMode): ApprovalMode {
  return isHelperAsk(helper) ? helper : global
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
  if (ctx.observeOnly && action.kind !== 'observe' && action.kind !== 'wait') return deny('observe_only', 'Look-only questions just look at the screen; they never click or type.')
  if (ctx.desktopBusy) return deny('desktop_busy', `${ctx.desktopHolder ?? 'Another agent'} is using your Mac right now. Only one agent can use it at a time.`)

  // 2. Limits.
  const { limits } = config
  if (ctx.actionsThisTask >= limits.maxActionsPerTask) return deny('limit_actions', `This task reached its limit of ${limits.maxActionsPerTask} actions.`)
  if (ctx.now - ctx.taskStartedAt > limits.maxTaskMs) return deny('limit_time', `This task ran longer than ${Math.round(limits.maxTaskMs / 60_000)} minutes.`)
  if (ctx.consecutiveErrors >= limits.maxConsecutiveErrors) return deny('limit_errors', `${limits.maxConsecutiveErrors} actions in a row failed, so KiroGo stopped this task.`)

  const app = action.app
  // A drag touches two places; both ends are judged.
  const apps = action.kind === 'drag' ? [app, action.dropApp] : [app]
  // 3. KiroGo itself: the ghost must never click its own approval buttons.
  if (apps.some((a) => a && ctx.selfPids.includes(a.pid))) return deny('self', 'That’s off-limits for helpers: KiroGo itself.')

  // 4. Blocked apps, for every kind of action including observation.
  const blocked = apps.find((a) => a && config.blockedApps.includes(a.bundleId))
  if (blocked) return deny('blocked_app', `${appName(blocked)} is blocked in KiroGo’s settings.`)

  // 5. Password fields.
  if ('target' in action && action.target?.secure) return deny('secure_field', 'That’s off-limits for helpers: password fields.')
  if (action.kind === 'drag' && action.dropTarget?.secure) return deny('secure_field', 'That’s off-limits for helpers: password fields.')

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

// ---- proactive routine steps (docs/10-proactive-mode-lld.md, section 7) ------------

export interface StepContext {
  /** The user tapped this step's choice on a nudge. */
  tapped: boolean
  /** The user ticked "Do this without asking" for this recipe. */
  recipeAuto: boolean
  homeDir: string
  /** Shortcut names from `shortcuts list`. */
  knownShortcuts: readonly string[]
  /** The next calendar event's video link, for `eventLink` targets. */
  eventLink?: string | null
}

/** A file path in a step, with ~ expanded, or null if it isn't a plain path inside home. */
export function stepFilePath(path: string, homeDir: string): string | null {
  const home = homeDir.replace(/\/+$/, '')
  const full = path.startsWith('~/') ? `${home}${path.slice(1)}` : path
  if (!full.startsWith('/') || full.split('/').includes('..') || full.includes('\0')) return null
  if (!(full === home || full.startsWith(`${home}/`))) return null
  if (full === `${home}/Library` || full.startsWith(`${home}/Library/`)) return null
  return full
}

/**
 * Whether a routine step may run. Steps that affect only KiroGo (say, mood, timer) always
 * may. Steps that affect anything else wait for a tap unless the user ticked "without
 * asking". Steps that cost tokens (task, glance) never run without a tap. Blocked apps,
 * odd URL schemes, paths outside home or inside ~/Library, and unknown Shortcuts are
 * denied whatever the user tapped. Pure, like `evaluate`.
 */
export function evaluateStep(step: ChoiceStep | Step, config: PolicyConfig, ctx: StepContext): Verdict {
  const gate = (): Verdict => (ctx.tapped || ctx.recipeAuto ? { decision: 'allow', reason: '', rule: 'step_allowed' } : { decision: 'ask', reason: 'Tap to run this.', rule: 'step_needs_tap' })
  switch (step.do) {
    case 'say':
    case 'mood':
    case 'timer':
      return { decision: 'allow', reason: '', rule: 'internal' }
    case 'task':
    case 'glance':
      return ctx.tapped ? { decision: 'allow', reason: '', rule: 'step_tapped' } : { decision: 'ask', reason: 'This asks your AI app, so it only runs when you tap.', rule: 'tokens_need_tap' }
    case 'shortcut':
      if (!ctx.knownShortcuts.includes(step.name)) return { decision: 'deny', reason: `There’s no Shortcut named “${step.name}” on this Mac.`, rule: 'unknown_shortcut' }
      return gate()
    case 'open': {
      const t = step.target
      if (t.kind === 'url') {
        let ok = false
        try {
          const u = new URL(t.url)
          ok = u.protocol === 'https:' || u.protocol === 'http:'
        } catch {
          ok = false
        }
        if (!ok) return { decision: 'deny', reason: 'Routines can only open web pages (https or http).', rule: 'url_scheme' }
      } else if (t.kind === 'file') {
        if (stepFilePath(t.path, ctx.homeDir) === null) return { decision: 'deny', reason: 'Routines can only open files in your home folder, outside Library.', rule: 'file_path' }
      } else if (t.kind === 'eventLink') {
        if (!ctx.eventLink?.startsWith('https://')) return { decision: 'deny', reason: 'There’s no meeting link to open.', rule: 'url_scheme' }
        // Meeting links always wait for a tap, whatever "without asking" says.
        return ctx.tapped ? { decision: 'allow', reason: '', rule: 'step_tapped' } : { decision: 'ask', reason: 'Tap to join.', rule: 'step_needs_tap' }
      } else if (config.blockedApps.includes(t.bundleId)) {
        return { decision: 'deny', reason: 'That app is off-limits for agents.', rule: 'blocked_app' }
      }
      return gate()
    }
  }
}
