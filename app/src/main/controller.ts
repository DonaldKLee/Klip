/**
 * The controller owns task state and connects the pieces:
 * agent CLI (backend) -> ghost-hands -> bridge -> policy / approvals -> ghost state -> windows.
 */

import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { app, globalShortcut, shell } from 'electron'
import { newlyUnlocked, costume, type CostumeId } from '@shared/achievements'
import { INITIAL_GHOST, isPossessing, reduceGhost, type GhostEvent, type GhostState } from '@shared/ghost-state'
import type { ActivityItem, AppSnapshot, BackendId, ChatMessage, Permissions, Setup, WardrobeState } from '@shared/ipc'
import { DEFAULT_POLICY, evaluate } from '@shared/policy'
import type { Action, InboundMessage } from '@shared/protocol'
import { Approvals } from './approvals'
import { CodexBackend } from './backends/codex'
import { KiroBackend } from './backends/kiro'
import type { Backend } from './backends/types'
import { BridgeServer } from './bridge-server'
import { CH } from './channels'
import { childEnv } from './env'
import { locateUv, probe, serverSpec } from './ghost-hands'
import { Store } from './store'
import { Windows } from './windows'

const SETTLE_MS = 2600
const SETUP_MESSAGE = 'Finish setup in the panel to wake the ghost.'
const MAX_PROMPT_CHARS = 4000
const INPUT_KINDS = new Set<Action['kind']>(['click', 'type', 'keys', 'scroll'])

interface Task {
  id: string
  startedAt: number
  actions: number
  consecutiveErrors: number
  clicks: number
  apps: Set<string>
  declined: number
  /** Request ids KiroGo approved or allowed during this task. */
  requests: Map<string, ActivityItem>
  /** Esc presses the ghost itself sends must not count as the user's kill switch. */
  ownEscapeUntil: number
  aborted: boolean
}

const PERMISSION_URLS: Record<keyof Permissions, string> = {
  accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
  screenRecording: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
}

export class Controller {
  private store: Store
  private bridge: BridgeServer
  private windows: Windows
  private approvals: Approvals
  private backends: Record<BackendId, Backend> = { kiro: new KiroBackend(), codex: new CodexBackend() }
  private ghost: GhostState = INITIAL_GHOST
  private setup: Setup
  private messages: ChatMessage[]
  private activity: ActivityItem[]
  private task: Task | null = null
  private wardrobe: WardrobeState
  private uv: string | null = null
  private settleTimer: NodeJS.Timeout | null = null
  private emitQueued = false
  private workDir: string
  private setupPoll: NodeJS.Timeout | null = null

  constructor() {
    const data = app.getPath('userData')
    this.store = new Store(join(data, 'kirogo.db'))
    this.workDir = join(data, 'workspace')
    mkdirSync(this.workDir, { recursive: true, mode: 0o700 })
    this.messages = this.store.messages()
    this.activity = this.store.activity()
    this.setup = {
      checking: true,
      backends: [],
      selected: this.store.get<BackendId | null>('backend', null),
      permissions: null,
      ghostHandsProblem: null,
      disclosureAccepted: this.store.get('disclosureAccepted', false),
    }
    const unlocked = this.store.get<CostumeId[]>('unlocked', []).filter((id) => costume(id))
    this.wardrobe = { unlocked, equipped: this.store.get<CostumeId | null>('equipped', null), fresh: null }
    this.approvals = new Approvals(() => this.emit())
    this.windows = new Windows(() => this.store.get<{ x: number; y: number } | null>('ghostHome', null))
    this.bridge = new BridgeServer(join(data, 'run'), {
      onRequest: (msg) => this.onRequest(msg),
      onProgress: (msg) => this.onProgress(msg),
      onResult: (msg) => this.onResult(msg),
      onAbort: (reason) => this.abort(reason),
      onInvalid: () => {},
    })
  }

  async start(): Promise<void> {
    await this.bridge.listen()
    this.windows.createOverlay()
    this.windows.createPanel()
    globalShortcut.register('Alt+CommandOrControl+G', () => this.windows.togglePanel())
    await this.recheckSetup()
    const s = this.setup
    if (!this.isReady() || s.permissions === null) this.windows.showPanel(true)
    // Permissions granted in System Settings show up without pressing Check again.
    this.setupPoll = setInterval(() => {
      if (!this.isReady() && !this.setup.checking && this.task === null && this.windows.panel?.isVisible()) void this.recheckSetup()
    }, 5000)
  }

  shutdown(): void {
    if (this.setupPoll) clearInterval(this.setupPoll)
    this.abort('quit')
    for (const b of Object.values(this.backends)) b.dispose()
    this.bridge.close()
    this.store.close()
  }

  // ---- snapshot --------------------------------------------------------------

  snapshot(): AppSnapshot {
    return {
      ghost: this.ghost,
      setup: this.setup,
      messages: this.messages,
      activity: this.activity.slice(-200),
      approval: this.approvals.current,
      wardrobe: this.wardrobe,
      taskRunning: this.task !== null,
      ghostHome: this.windows.home(),
    }
  }

  private emit(): void {
    if (this.emitQueued) return
    this.emitQueued = true
    queueMicrotask(() => {
      this.emitQueued = false
      this.windows.broadcast(CH.snapshot, this.snapshot())
    })
  }

  private dispatch(event: GhostEvent): void {
    this.ghost = reduceGhost(this.ghost, event)
    this.windows.setForceClickThrough(isPossessing(this.ghost))
    if (this.settleTimer) clearTimeout(this.settleTimer)
    if (this.ghost.status === 'done' || this.ghost.status === 'error' || this.ghost.status === 'aborted') {
      this.settleTimer = setTimeout(() => this.dispatch({ type: 'settle' }), SETTLE_MS)
    }
    this.emit()
  }

  // ---- setup -----------------------------------------------------------------

  private isReady(): boolean {
    const s = this.setup
    const backend = s.backends.find((b) => b.id === s.selected)
    return Boolean(backend?.installed && !backend.problem && !s.ghostHandsProblem && s.permissions?.accessibility && s.permissions.screenRecording && s.disclosureAccepted)
  }

  async recheckSetup(promptForPermissions = false): Promise<void> {
    this.setup = { ...this.setup, checking: true }
    this.emit()
    const backends = await Promise.all(Object.values(this.backends).map((b) => b.detect()))
    let selected = this.setup.selected
    const usable = (id: BackendId | null) => backends.some((b) => b.id === id && b.installed && !b.problem)
    if (!usable(selected)) selected = backends.find((b) => b.installed && !b.problem)?.id ?? selected ?? backends.find((b) => b.installed)?.id ?? 'kiro'

    let permissions: Permissions | null = null
    let ghostHandsProblem: string | null = null
    const uv = locateUv()
    if ('problem' in uv) {
      ghostHandsProblem = uv.problem
      this.uv = null
    } else {
      this.uv = uv.path
      try {
        permissions = (await probe(uv.path, promptForPermissions)).permissions
      } catch (err) {
        ghostHandsProblem = `ghost-hands could not start: ${err instanceof Error ? err.message : String(err)}`
      }
    }
    this.setup = { ...this.setup, checking: false, backends, selected, permissions, ghostHandsProblem }
    this.store.set('backend', selected)
    this.syncReadiness()
    this.emit()
  }

  /** The ghost is awake only when every setup step is done. */
  private syncReadiness(): void {
    if (this.task !== null) return
    if (this.isReady()) this.dispatch({ type: 'backend.ready' })
    else if (this.ghost.status !== 'offline' || this.ghost.message !== SETUP_MESSAGE) this.dispatch({ type: 'backend.offline', message: SETUP_MESSAGE })
  }

  async openPermissionSettings(kind: keyof Permissions): Promise<void> {
    // Probing with prompt adds KiroGo to the list in System Settings, so the user only flips a switch.
    if (this.uv) await probe(this.uv, true).catch(() => undefined)
    await shell.openExternal(PERMISSION_URLS[kind])
  }

  selectBackend(id: BackendId): void {
    if (this.task || !(id in this.backends)) return
    this.setup = { ...this.setup, selected: id }
    this.store.set('backend', id)
    this.emit()
    void this.recheckSetup()
  }

  acceptDisclosure(): void {
    this.setup = { ...this.setup, disclosureAccepted: true }
    this.store.set('disclosureAccepted', true)
    this.syncReadiness()
    this.emit()
  }

  // ---- chat ------------------------------------------------------------------

  private addMessage(role: ChatMessage['role'], text: string, id: string = randomUUID()): ChatMessage {
    const m: ChatMessage = { id, role, text, at: Date.now() }
    this.messages = [...this.messages, m].slice(-300)
    this.store.saveMessage(m)
    this.emit()
    return m
  }

  private agentText(taskId: string, segment: string, text: string, append: boolean): void {
    const id = `${taskId}:${segment}`
    const i = this.messages.findIndex((m) => m.id === id)
    if (i < 0) {
      const m = this.addMessage('ghost', append ? text.replace(/^\s+/, '') : text, id)
      m.streaming = append
      return
    }
    const prev = this.messages[i]!
    const next = { ...prev, text: append ? prev.text + text : text, streaming: append }
    this.messages = [...this.messages.slice(0, i), next, ...this.messages.slice(i + 1)]
    this.store.saveMessage(next)
    this.emit()
  }

  sendPrompt(raw: unknown): void {
    if (typeof raw !== 'string') return
    const text = raw.trim().slice(0, MAX_PROMPT_CHARS)
    if (!text || this.task) return
    if (!this.isReady() || !this.uv) {
      this.addMessage('system', 'Finish setup first: the ghost needs an agent CLI and both macOS permissions.')
      return
    }
    const backend = this.backends[this.setup.selected!]
    this.addMessage('user', text)
    const task: Task = {
      id: randomUUID(),
      startedAt: Date.now(),
      actions: 0,
      consecutiveErrors: 0,
      clicks: 0,
      apps: new Set(),
      declined: 0,
      requests: new Map(),
      ownEscapeUntil: 0,
      aborted: false,
    }
    this.task = task
    this.bridge.broadcast({ type: 'abort.clear' })
    globalShortcut.register('Escape', () => {
      if (Date.now() < (this.task?.ownEscapeUntil ?? 0)) return
      this.abort('user_key')
    })
    this.dispatch({ type: 'task.started' })

    const mcp = serverSpec(this.uv, this.bridge.endpoint, this.selfPids())
    backend.prompt(text, { cwd: this.workDir, mcp }, {
      onAgentText: (segment, chunk, append) => this.agentText(task.id, segment, chunk, append),
      onNotice: (notice) => this.addMessage('system', notice),
      onEnd: (result) => this.endTask(task, result),
    })
  }

  private endTask(task: Task, result: { outcome: 'ok' | 'error' | 'cancelled'; message?: string }): void {
    if (this.task !== task) return
    this.task = null
    globalShortcut.unregister('Escape')
    this.approvals.cancelAll()
    this.messages = this.messages.map((m) => (m.streaming ? { ...m, streaming: false } : m))
    const outcome = task.aborted ? 'cancelled' : result.outcome
    if (outcome === 'error') this.addMessage('system', result.message ? `The agent stopped: ${result.message}` : 'The agent stopped unexpectedly.')

    const completedTotal = this.store.get('completedTotal', 0) + (outcome === 'ok' ? 1 : 0)
    this.store.set('completedTotal', completedTotal)
    const fresh = newlyUnlocked({ outcome, clicks: task.clicks, apps: [...task.apps], declined: task.declined, completedTotal }, new Set(this.wardrobe.unlocked))
    if (fresh.length) {
      const unlocked = [...this.wardrobe.unlocked, ...fresh]
      this.wardrobe = { ...this.wardrobe, unlocked, fresh: fresh.at(-1)! }
      this.store.set('unlocked', unlocked)
      for (const id of fresh) this.addMessage('system', `New costume: ${costume(id)!.name}. ${costume(id)!.unlocked} Find it in the Wardrobe.`)
    }
    if (!task.aborted) this.dispatch({ type: 'task.ended', outcome, message: outcome === 'ok' ? 'Done.' : undefined })
    this.emit()
  }

  stop(): void {
    this.abort('stop_button')
  }

  abort(reason: string): void {
    const task = this.task
    if (!task || task.aborted) return
    task.aborted = true
    this.bridge.broadcast({ type: 'abort', reason })
    this.approvals.cancelAll()
    this.backends[this.setup.selected!]?.cancel()
    this.dispatch({ type: 'aborted', reason })
    if (reason !== 'quit') this.addMessage('system', reason === 'user_mouse' ? 'You moved the mouse, so the ghost let go.' : reason === 'user_key' ? 'You pressed Esc, so the ghost let go.' : 'Stopped.')
  }

  clearHistory(): void {
    if (this.task) return
    this.store.clearHistory()
    this.messages = []
    this.activity = []
    for (const b of Object.values(this.backends)) b.reset()
    this.emit()
  }

  // ---- wardrobe & ghost position ---------------------------------------------

  equip(id: unknown): void {
    const valid = id === null || (typeof id === 'string' && this.wardrobe.unlocked.includes(id as CostumeId))
    if (!valid) return
    this.wardrobe = { ...this.wardrobe, equipped: id as CostumeId | null, fresh: null }
    this.store.set('equipped', id)
    this.emit()
  }

  setGhostHome(x: unknown, y: unknown): void {
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return
    this.store.set('ghostHome', { x: Math.round(x), y: Math.round(y) })
    this.emit()
  }

  togglePanel(): void {
    if (this.wardrobe.fresh) this.emit()
    this.windows.togglePanel()
  }

  setOverlayInteractive(v: unknown): void {
    this.windows.setInteractive(v === true)
  }

  resolveApproval(id: unknown, approved: unknown, viaPanel: boolean): void {
    if (typeof id !== 'string' || typeof approved !== 'boolean') return
    const pending = this.approvals.current
    if (!pending || pending.id !== id) return
    // Approving from the panel moved focus into KiroGo. Hand focus back to the app the
    // ghost is about to act in, or its keystrokes would land in KiroGo (and be denied).
    if (approved && viaPanel && pending.action.app?.bundleId) {
      execFile('open', ['-b', pending.action.app.bundleId], { env: childEnv() }, () => setTimeout(() => this.approvals.resolve(id, true), 250))
      return
    }
    this.approvals.resolve(id, approved)
  }

  // ---- bridge ----------------------------------------------------------------

  private selfPids(): number[] {
    return [process.pid, ...app.getAppMetrics().map((m) => m.pid)]
  }

  private record(item: ActivityItem): void {
    const i = this.activity.findIndex((a) => a.id === item.id)
    this.activity = i < 0 ? [...this.activity, item].slice(-300) : [...this.activity.slice(0, i), item, ...this.activity.slice(i + 1)]
    this.store.saveAction(item)
    this.emit()
  }

  private async onRequest(msg: Extract<InboundMessage, { type: 'action.request' }>): Promise<{ decision: 'allow' | 'deny'; reason: string }> {
    const task = this.task
    const verdict = evaluate(msg.action, DEFAULT_POLICY, {
      taskActive: task !== null && !task.aborted,
      actionsThisTask: task?.actions ?? 0,
      taskStartedAt: task?.startedAt ?? 0,
      now: Date.now(),
      consecutiveErrors: task?.consecutiveErrors ?? 0,
      selfPids: this.selfPids(),
    })
    const item: ActivityItem = {
      id: msg.id,
      at: Date.now(),
      action: msg.action,
      decision: verdict.decision,
      rule: verdict.rule,
      reason: verdict.reason,
      status: 'pending',
      summary: '',
    }
    if (!task || task.aborted) {
      this.record({ ...item, status: 'denied' })
      return { decision: 'deny', reason: verdict.reason || 'No task is running.' }
    }
    task.actions += 1
    task.requests.set(msg.id, item)
    this.dispatch({ type: 'action.requested', id: msg.id, kind: msg.action.kind })
    this.dispatch({ type: 'action.decided', id: msg.id, decision: verdict.decision })

    if (verdict.decision === 'deny') {
      task.consecutiveErrors += 1
      this.record({ ...item, status: 'denied' })
      return { decision: 'deny', reason: verdict.reason }
    }
    if (verdict.decision === 'ask') {
      this.record(item)
      this.windows.showPanel(false)
      const outcome = await this.approvals.request(msg.id, msg.action, verdict.reason)
      if (this.task !== task || task.aborted) return { decision: 'deny', reason: 'aborted' }
      this.dispatch({ type: 'approval.resolved', id: msg.id, approved: outcome === 'approved' })
      if (outcome !== 'approved') {
        task.declined += outcome === 'declined' ? 1 : 0
        task.consecutiveErrors += 1
        this.record({ ...item, status: 'declined', summary: outcome === 'expired' ? 'No answer within 60 seconds.' : 'You declined.' })
        return { decision: 'deny', reason: outcome === 'expired' ? 'The user did not answer within 60 seconds.' : 'The user declined this action.' }
      }
    }
    if (msg.action.kind === 'keys' && msg.action.keys.split('+').includes('escape')) task.ownEscapeUntil = Date.now() + 1500
    this.record({ ...item, status: 'running' })
    return { decision: 'allow', reason: '' }
  }

  private onProgress(msg: Extract<InboundMessage, { type: 'action.progress' }>): void {
    if (!this.task?.requests.has(msg.id)) return
    this.dispatch({ type: 'action.progress', id: msg.id, phase: msg.phase, to: msg.to, durationMs: msg.durationMs })
  }

  private onResult(msg: Extract<InboundMessage, { type: 'action.result' }>): void {
    const task = this.task
    const item = task?.requests.get(msg.id) ?? this.activity.find((a) => a.id === msg.id)
    if (!item) return
    this.record({ ...item, status: msg.ok ? 'ok' : 'failed', summary: msg.ok ? msg.summary : `${msg.error ?? 'Failed'}: ${msg.summary}` })
    if (task?.requests.has(msg.id)) {
      if (msg.ok) {
        task.consecutiveErrors = 0
        if (item.action.kind === 'click') task.clicks += 1
        if (INPUT_KINDS.has(item.action.kind) && item.action.app) task.apps.add(item.action.app.bundleId)
      } else {
        task.consecutiveErrors += 1
      }
      this.dispatch({ type: 'action.finished', id: msg.id, ok: msg.ok })
    }
  }
}

