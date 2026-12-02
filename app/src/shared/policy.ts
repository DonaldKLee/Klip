/**
 * The policy engine: a pure function from an action and context to allow, ask or deny.
 * It reads only the structured action fields that ghost-hands resolved from macOS
 * (app, target role and label, key combo), never model text, and it is configured only
 * from Klip's own settings. See .kiro/steering/security.md.
 */

import { MAX_NOTE_BYTES, MAX_NOTES_PER_TASK } from './notes'
import type { Action, AppRef } from './protocol'
import type { ChoiceStep, Step } from './recipes'

export type Decision = 'allow' | 'ask' | 'deny'

/**
 * How often the ghost stops to ask, chosen by the user in Klip (never by the agent).
 * Hard limits apply in every mode: blocked apps, terminals, password fields, Klip itself,
 * no task, and the per-task limits are always denied. A firm ask stays an ask in every mode.
 */
export type ApprovalMode = 'ask_every' | 'ask_risky' | 'run_free'

export const APPROVAL_MODES: readonly { id: ApprovalMode; name: string; help: string }[] = [
  { id: 'ask_risky', name: 'Ask before important steps', help: 'You approve Send, Submit, Pay, Delete, pressing Return and similar.' },
  { id: 'ask_every', name: 'Ask before every step', help: 'You approve each click, drag, keystroke and scroll.' },
  { id: 'run_free', name: 'Full access', help: 'Almost no approvals. Blocked apps, terminals and password fields stay off-limits.' },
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
  /** An ask that Full access doesn't waive. */
  firm?: boolean
}

export interface PolicyConfig {
  /** Bundle ids the ghost may not observe or act in. */
  blockedApps: string[]
  /** Apps an agent may never quit: the parts of macOS that hold the desktop together. */
  noQuitApps: string[]
  /** Code editors, which have a terminal inside them. Bundle ids, plus prefixes for whole families. */
  editorApps: string[]
  editorAppPrefixes: string[]
  /** Bundle ids where every input action needs approval. */
  askApps: string[]
  /** Apps that expose no accessibility tree by design (iPhone Mirroring), where an unknown target is normal. */
  noAxApps: string[]
  /** Words in a target's label that make a click need approval. */
  riskyWords: string[]
  /** Canonical key combos that need approval. */
  askKeys: string[]
  limits: {
    maxActionsPerTask: number
    maxTaskMs: number
    maxConsecutiveErrors: number
    /** Approved send-like steps (Send, Submit, Post, Publish, Reply all, ⌘Return in a messaging app) per task. */
    maxSendsPerTask: number
    /** Scrolls a look-only helper may make in one task, when its template allows scrolling. */
    maxLookOnlyScrolls: number
    /** Notes (files an agent saves for the user) one task may save, and the size of each. */
    maxNotesPerTask: number
    maxNoteBytes: number
    /** A watch (frames sampled over time, kept in memory). */
    maxWatchFrames: number
    maxWatchSeconds: number
  }
}

export interface PolicyContext {
  /** Whether a task (agent turn started from Klip) is running. */
  taskActive: boolean
  actionsThisTask: number
  taskStartedAt: number
  now: number
  consecutiveErrors: number
  /** Send-like steps this task has already done. */
  sendsThisTask: number
  /** Klip's own process ids: the ghost may never act on Klip itself. */
  selfPids: number[]
  mode: ApprovalMode
  /** Another ghost holds the desktop. Only one ghost may observe or control it at a time. */
  desktopBusy: boolean
  /** Name of the ghost holding the desktop, for the denial message. */
  desktopHolder?: string
  /** A Glance task: it may look at the screen, never act. */
  observeOnly?: boolean
  /**
   * A look-only helper whose template allows scrolling (Site Detective), never a Glance task.
   * Set by Klip from the template, never by the agent. Scrolling is the only input it gets.
   */
  lookOnlyScroll?: boolean
  /**
   * The user already agreed to an image of their screen going to the AI app for this task: they started
   * a look themselves (About my screen, Break this down), or approved the first image. Set by Klip, never by the agent (D70).
   */
  screenshotsOk?: boolean
  /** Scrolls this task has already made, for the look-only cap. */
  scrollsThisTask?: number
  /** Notes this task has saved, and whether the user approved the first one (later ones then just save). */
  notesThisTask?: number
  notesApproved?: boolean
  /** An off-the-record task: it saves nothing. */
  offRecord?: boolean
  /**
   * Asks the user already allowed for this task, as `${rule}|${bundleId}` (D81). Set by Klip from the
   * user's click on a card, never by the agent. It can only turn an eligible ask into an allow: never a deny.
   */
  taskAllowed?: readonly string[]
}

/**
 * Apps a ghost may never look at or act in. The name is what Settings, the README and the
 * website say; several ids can share one (System Settings has two). Terminals inside code
 * editors are a separate rule. Other terminals, password managers and script runners were
 * added after the review in docs/13.
 */
export const BLOCKED_APPS: readonly { id: string; name: string }[] = [
  { id: 'com.apple.Terminal', name: 'Terminal' },
  { id: 'com.googlecode.iterm2', name: 'iTerm' },
  { id: 'dev.warp.Warp-Stable', name: 'Warp' },
  { id: 'com.mitchellh.ghostty', name: 'Ghostty' },
  { id: 'org.alacritty', name: 'Alacritty' },
  { id: 'net.kovidgoyal.kitty', name: 'kitty' },
  { id: 'com.github.wez.wezterm', name: 'WezTerm' },
  { id: 'co.zeit.hyper', name: 'Hyper' },
  { id: 'org.tabby', name: 'Tabby' },
  { id: 'com.apple.keychainaccess', name: 'Keychain Access' },
  { id: 'com.apple.systempreferences', name: 'System Settings' },
  { id: 'com.apple.SystemSettings', name: 'System Settings' },
  { id: 'com.apple.Passwords', name: 'Passwords' },
  { id: 'com.1password.1password', name: '1Password' },
  { id: 'com.bitwarden.desktop', name: 'Bitwarden' },
  { id: 'com.lastpass.LastPass', name: 'LastPass' },
  { id: 'com.dashlane.dashlanephonefinal', name: 'Dashlane' },
  { id: 'in.sinew.Enpass-Desktop', name: 'Enpass' },
  { id: 'org.keepassxc.keepassxc', name: 'KeePassXC' },
  { id: 'com.apple.ScriptEditor2', name: 'Script Editor' },
  { id: 'com.apple.Automator', name: 'Automator' },
  { id: 'com.apple.Console', name: 'Console' },
  { id: 'com.apple.ActivityMonitor', name: 'Activity Monitor' },
  { id: 'com.apple.shortcuts', name: 'Shortcuts' },
]

export const DEFAULT_POLICY: PolicyConfig = {
  blockedApps: BLOCKED_APPS.map((a) => a.id),
  noQuitApps: ['com.apple.finder', 'com.apple.dock', 'com.apple.systemuiserver', 'com.apple.loginwindow', 'com.apple.controlcenter', 'com.apple.notificationcenterui'],
  editorApps: [
    'com.microsoft.VSCode',
    'com.microsoft.VSCodeInsiders',
    'com.vscodium',
    'com.todesktop.230313mzl4w4u92', // Cursor
    'dev.kiro.desktop',
    'com.exafunction.windsurf',
    'dev.zed.Zed',
    'com.snowflake.coco', // Cortex Code
    'com.google.android.studio',
  ],
  editorAppPrefixes: ['com.jetbrains.'],
  noAxApps: ['com.apple.ScreenContinuity'],
  askApps: ['com.apple.mail', 'com.apple.MobileSMS', 'com.tinyspeck.slackmacgap', 'com.microsoft.teams2', 'com.hnc.Discord'],
  riskyWords: [
    'send', 'submit', 'pay', 'buy', 'purchase', 'place order', 'checkout', 'check out', 'delete', 'remove', 'erase',
    'trash', 'confirm', 'transfer', 'publish', 'post', 'sign out', 'log out', 'unsubscribe', 'uninstall', 'quit',
    'reply all', 'empty', 'reset', 'merge', 'deploy', 'donate', 'subscribe',
  ],
  askKeys: ['return', 'cmd+return', 'cmd+q', 'cmd+delete', 'cmd+shift+delete', 'cmd+alt+escape', 'cmd+alt+delete', 'cmd+w', 'cmd+shift+w'],
  limits: { maxActionsPerTask: 200, maxTaskMs: 15 * 60_000, maxConsecutiveErrors: 8, maxSendsPerTask: 10, maxLookOnlyScrolls: 6, maxNotesPerTask: MAX_NOTES_PER_TASK, maxNoteBytes: MAX_NOTE_BYTES, maxWatchFrames: 12, maxWatchSeconds: 60 },
}

const INPUT_KINDS = new Set<Action['kind']>(['click', 'type', 'keys', 'scroll', 'drag'])
/** Actions that only look. No approval mode turns them into asks, and look-only helpers may use them. */
export const READ_ONLY_KINDS = new Set<Action['kind']>(['observe', 'read_page', 'read_document', 'watch', 'point', 'wait'])
/** What an editor reports for a place where typing just edits text. Anything else isn't identified. */
const TEXT_ROLES = new Set(['AXTextArea', 'AXTextField', 'AXComboBox', 'AXSearchField'])
/** An editor's terminal label: "Terminal" or "Terminal 1, zsh", but not a file called terminal.ts. */
const TERMINAL_LABEL = /^\s*terminal(\s+\d+)?\s*(,|$)/i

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

/** Words that make a click a "send": the ones a task may do only so many times. */
export const SEND_WORDS: readonly string[] = ['send', 'submit', 'post', 'publish', 'reply all']

/**
 * Whether this action sends something: a click or drag on a Send-like label, or ⌘Return in
 * an app that always asks (Mail, Messages, Slack, Teams, Discord). Pure; used for the limit.
 */
export function isSendLike(action: Action, config: PolicyConfig): boolean {
  const sends = (t: { label: string } | null | undefined) => Boolean(t && matchRiskyWord(t.label, SEND_WORDS))
  switch (action.kind) {
    case 'click':
      return sends(action.target)
    case 'drag':
      return sends(action.target) || sends(action.dropTarget)
    case 'keys':
      return action.keys === 'cmd+return' && Boolean(action.app && config.askApps.includes(action.app.bundleId))
    case 'mcp':
      return action.send
    default:
      return false
  }
}

/** A task without a working Esc asks before every step, whatever it was set to (tenets 2 and 4). */
export function effectiveModeForTask(mode: ApprovalMode, escapeOk: boolean): ApprovalMode {
  return escapeOk || mode === 'ask_every' ? mode : 'ask_every'
}

function appName(app: AppRef | null): string {
  return app?.name || 'this app'
}

function isEditor(app: AppRef | null, config: PolicyConfig): boolean {
  return Boolean(app) && (config.editorApps.includes(app!.bundleId) || config.editorAppPrefixes.some((p) => app!.bundleId.startsWith(p)))
}

/** Whether these keys could run a command in a terminal: Return, its control-key forms, or paste. */
function keysCouldRun(keys: string): boolean {
  const parts = keys.split('+')
  const key = parts.at(-1)
  return key === 'return' || (key === 'v' && parts.includes('cmd')) || (parts.includes('ctrl') && (key === 'm' || key === 'j'))
}

const allow = (rule: string, reason = ''): Verdict => ({ decision: 'allow', reason, rule })
const ask = (rule: string, reason: string): Verdict => ({ decision: 'ask', reason, rule })
const deny = (rule: string, reason: string): Verdict => ({ decision: 'deny', reason, rule })

/** The rules a task allowance may cover. Anything else always asks. */
export const TASK_ALLOW_RULES: ReadonlySet<string> = new Set(['ask_app', 'type_newline', 'risky_keys', 'unknown_target'])

/**
 * The key an "allow for this task" covers for this ask, or null when it can never be allowed
 * for a task (D81). The key is the rule that would apply without the app's always-ask setting,
 * plus the app: so a plain click in Slack is covered, but a click on "Delete" or a Send never is,
 * even though Slack's always-ask rule is the one that fired. Pure; built from structured fields only.
 */
export function taskAllowKey(action: Action, verdict: Verdict, config: PolicyConfig): string | null {
  if (verdict.decision !== 'ask' || verdict.firm) return null
  if (action.kind === 'drag' || action.kind === 'mcp' || action.kind === 'quit_app' || action.kind === 'save') return null
  if (READ_ONLY_KINDS.has(action.kind)) return null
  if (isSendLike(action, config)) return null
  const app = 'app' in action ? action.app : null
  if (!app) return null
  let rule = verdict.rule
  if (rule === 'ask_app') {
    // Judge the action as if the app were not always-ask: what remains is the real risk.
    const plain = evaluateRisk(action, { ...config, askApps: [] }, { taskActive: true, actionsThisTask: 0, taskStartedAt: 0, now: 0, consecutiveErrors: 0, sendsThisTask: 0, selfPids: [], mode: 'ask_risky', desktopBusy: false, screenshotsOk: true })
    if (plain.decision === 'deny' || plain.firm) return null
    rule = plain.decision === 'allow' ? 'ask_app' : plain.rule
  }
  if (!TASK_ALLOW_RULES.has(rule)) return null
  if (rule === 'risky_keys' && !(action.kind === 'keys' && action.keys === 'return')) return null
  // In Mail, Messages, Slack, Teams and Discord, Return or a typed newline sends the message, so it is never covered.
  if ((rule === 'risky_keys' || rule === 'type_newline') && config.askApps.includes(app.bundleId)) return null
  return `${rule}|${app.bundleId}`
}

export function evaluate(action: Action, config: PolicyConfig, ctx: PolicyContext): Verdict {
  const verdict = evaluateRisk(action, config, ctx)
  if (verdict.decision === 'deny' || READ_ONLY_KINDS.has(action.kind)) return verdict
  // The user said "don't ask again" for this kind of step in this app, for this task. Every deny was returned above.
  if (ctx.mode === 'ask_risky' && verdict.decision === 'ask' && ctx.taskAllowed && ctx.taskAllowed.length > 0) {
    const key = taskAllowKey(action, verdict, config)
    if (key && ctx.taskAllowed.includes(key)) return allow(`task_allow:${key.split('|')[0]}`)
  }
  switch (ctx.mode) {
    case 'ask_risky':
      return verdict
    case 'run_free':
      return verdict.decision === 'ask' && !verdict.firm ? allow(`run_free:${verdict.rule}`) : verdict
    case 'ask_every':
      return verdict.decision === 'allow' ? ask(`ask_every:${verdict.rule}`, 'You asked to approve every action.') : verdict
  }
}

/**
 * The ask-when-risky verdict, which the approval mode then relaxes or tightens.
 * An ask's reason says why it is risky; the approval card already names the action.
 */
function evaluateRisk(action: Action, config: PolicyConfig, ctx: PolicyContext): Verdict {
  // A call to the user's own MCP server is judged by its Connections rule (shared/mcp-connections.ts), never on this path.
  if (action.kind === 'mcp') return deny('mcp_elsewhere', 'MCP tools are judged by their Connections rule.')
  // 1. No task, no action. ghost-hands only acts on behalf of a task the user started.
  if (!ctx.taskActive) return deny('no_task', 'No task is running in Klip.')
  // A note touches nothing on the desktop, so a look-only task may save one (it asks first).
  if (ctx.observeOnly && !READ_ONLY_KINDS.has(action.kind) && action.kind !== 'save') {
    // The one input a look-only helper may have is a few scrolls, when its template says so.
    if (action.kind === 'scroll' && ctx.lookOnlyScroll) {
      if ((ctx.scrollsThisTask ?? 0) >= config.limits.maxLookOnlyScrolls) return deny('limit_scrolls', `This look-only task already scrolled ${config.limits.maxLookOnlyScrolls} times.`)
    } else {
      return deny('observe_only', 'Look-only questions just look at the screen; they never click or type.')
    }
  }
  // A note needs no desktop, so another ghost's lease doesn't stop it.
  if (ctx.desktopBusy && action.kind !== 'save') return deny('desktop_busy', `${ctx.desktopHolder ?? 'Another agent'} is using your Mac right now. Only one agent can use it at a time.`)

  // 2. Limits.
  const { limits } = config
  if (ctx.actionsThisTask >= limits.maxActionsPerTask) return deny('limit_actions', `This task reached its limit of ${limits.maxActionsPerTask} actions.`)
  if (ctx.now - ctx.taskStartedAt > limits.maxTaskMs) return deny('limit_time', `This task ran longer than ${Math.round(limits.maxTaskMs / 60_000)} minutes.`)
  if (ctx.consecutiveErrors >= limits.maxConsecutiveErrors) return deny('limit_errors', `${limits.maxConsecutiveErrors} actions in a row failed, so Klip stopped this task.`)

  if (ctx.sendsThisTask >= limits.maxSendsPerTask && isSendLike(action, config)) return deny('limit_sends', `This task already sent ${limits.maxSendsPerTask} things. Start a new task to send more.`)
  // Notes: ask the first time in each task, then save the rest. Judged by the action's own fields only.
  if (action.kind === 'save') {
    if (ctx.offRecord) return deny('note_off_record', 'Notes aren’t saved from incognito tasks.')
    if (action.bytes > limits.maxNoteBytes) return deny('limit_note_size', `A note can be at most ${Math.round(limits.maxNoteBytes / 1024)} KB.`)
    if ((ctx.notesThisTask ?? 0) >= limits.maxNotesPerTask) return deny('limit_notes', `This task already saved ${limits.maxNotesPerTask} notes.`)
    return ctx.notesApproved ? allow('save') : ask('save_first', 'Klip wants to save a file for you.')
  }
  const app = action.app
  // A drag touches two places; both ends are judged.
  const apps = action.kind === 'drag' ? [app, action.dropApp] : [app]
  // 3. Klip itself: the ghost must never click its own approval buttons.
  if (apps.some((a) => a && ctx.selfPids.includes(a.pid))) return deny('self', 'That’s off-limits for helpers: Klip itself.')

  // 4. Blocked apps, for every kind of action including observation.
  const blocked = apps.find((a) => a && config.blockedApps.includes(a.bundleId))
  if (blocked) return deny('blocked_app', `${appName(blocked)} is blocked in Klip’s settings.`)

  // 5. Password fields.
  if ('target' in action && action.target?.secure) return deny('secure_field', 'That’s off-limits for helpers: password fields.')
  if (action.kind === 'drag' && action.dropTarget?.secure) return deny('secure_field', 'That’s off-limits for helpers: password fields.')

  // 6. Terminals, here or inside a code editor. A blocked app can't cover these: the editor
  // is allowed, and only one panel in it isn't. Paste counts, since it can run a command with
  // no Return key. If focus can't be identified, what could run a command waits for the user.
  if (action.kind === 'type' || action.kind === 'keys') {
    const editor = isEditor(action.app, config)
    if (action.target?.terminal || (editor && TERMINAL_LABEL.test(action.target?.label ?? ''))) {
      return deny('editor_terminal', 'That’s off-limits for helpers: terminals, even inside an editor. Click somewhere else to move focus.')
    }
    const couldRun = action.kind === 'type' ? action.hasNewline : keysCouldRun(action.keys)
    if (editor && couldRun && !TEXT_ROLES.has(action.target?.role ?? '')) {
      return { ...ask('editor_unknown_focus', `Klip can’t tell what has focus in ${appName(action.app)}, and this could run a command.`), firm: true }
    }
  }

  switch (action.kind) {
    case 'observe':
      // A text-only look sends no image. An image goes to the AI app's company, so the first one in a task asks (D70).
      if (action.screenshot && !ctx.screenshotsOk) return ask('screenshot_first', 'An image of your screen goes to your AI app, and from there to its company. Text-only looks do not need this.')
      return allow('read_only')
    case 'read_page':
    case 'read_document':
    case 'point':
    case 'wait':
      return allow('read_only')
    case 'watch':
      // Over a cap is a denial in every mode. The watch also has to fit in what is left of the task's time.
      if (action.frames > limits.maxWatchFrames) return deny('limit_watch', `A watch can take at most ${limits.maxWatchFrames} frames.`)
      if (action.seconds > limits.maxWatchSeconds) return deny('limit_watch', `A watch can last at most ${limits.maxWatchSeconds} seconds.`)
      if (ctx.now - ctx.taskStartedAt + action.seconds * 1000 > limits.maxTaskMs) return deny('limit_time', 'There isn’t enough time left in this task to watch that long.')
      return allow('read_only')
    case 'open_app':
      return config.askApps.includes(action.app.bundleId) ? ask('ask_app', `You asked to approve everything in ${appName(action.app)}.`) : allow('open_app')
    case 'quit_app':
      // Closing an app can lose what is not saved: it asks, as the quit shortcut does. Forcing it to quit asks in every mode.
      if (config.noQuitApps.includes(action.app.bundleId)) return deny('no_quit', `${appName(action.app)} is part of macOS, so an agent can’t quit it.`)
      if (action.force) return { ...ask('force_quit', `${appName(action.app)} will be ended without a chance to save. Anything unsaved in it is lost.`), firm: true }
      return ask('quit_app', `Quitting ${appName(action.app)} can lose anything that isn’t saved.`)
    default:
      break
  }

  const askApp = INPUT_KINDS.has(action.kind) ? apps.find((a) => a && config.askApps.includes(a.bundleId)) : undefined
  if (askApp) return ask('ask_app', `Every action in ${appName(askApp)} needs your approval.`)

  switch (action.kind) {
    case 'click': {
      // Klip couldn't read what is under the pointer, so it can't check the label either.
      if (action.target === null && !(app && config.noAxApps.includes(app.bundleId))) return ask('unknown_target', 'Klip couldn’t read what is under the pointer.')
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
      const unknown = (t: unknown, a: AppRef | null) => t === null && !(a && config.noAxApps.includes(a.bundleId))
      if (unknown(action.target, app) || unknown(action.dropTarget, action.dropApp)) return ask('unknown_target', 'Klip couldn’t read what is under the pointer.')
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
 * Whether a routine step may run. Steps that affect only Klip (say, mood, timer) always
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
    case 'show':
    case 'routine':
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
