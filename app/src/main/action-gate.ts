/**
 * Where an agent's step meets the policy: ghost-hands asks over the bridge, the policy engine
 * decides, the user answers a card if it asks, and the result is logged. Moved out of the
 * controller unchanged: the call into `evaluate` and the context it gets are exactly as before
 * (a test pins that context). The controller passes in what only it can do through `GateDeps`.
 */

import { randomUUID } from 'node:crypto'
import { approvalPreview } from '@shared/approval-preview'
import type { ActivityItem, ChatMessage } from '@shared/ipc'
import { DEFAULT_POLICY, effectiveModeForTask, evaluate, formatKeys, isSendLike, taskAllowKey, type ApprovalMode } from '@shared/policy'
import { declinedNotice } from '@shared/retry'
import { allowChip, allowPhrase, isAllowKey } from '@shared/task-allow'
import { template } from '@shared/templates'
import { newActivityItem } from './activity-item'
import { OWN_ESCAPE_INFLIGHT_MS, OWN_ESCAPE_MS, pressesEscape } from './lease'
import { writeNote } from './notes'
import type { GhostEvent } from '@shared/ghost-state'
import type { Action, InboundMessage } from '@shared/protocol'

const INPUT_KINDS = new Set<Action['kind']>(['click', 'type', 'keys', 'scroll', 'drag'])
import type { Session, Task } from './session'

export interface GateDeps {
  sessions: ReadonlyMap<string, Session>
  workDir: string
  approvalMode(): ApprovalMode
  paused(): boolean
  desktopHolder(): string | null
  selfPids(): number[]
  /** Hold a step while everything is paused; resolves when the pause ends. */
  holdWhilePaused(): Promise<void>
  waitForCrewDesktop(s: Session, task: Task): Promise<void>
  takeDesktop(s: Session): boolean
  emit(urgent?: boolean): void
  dispatch(s: Session, event: GhostEvent): void
  addMessage(s: Session, role: ChatMessage['role'], text: string, id?: string, files?: string[], extra?: Partial<ChatMessage>): ChatMessage
  notifyNeedsYou(s: Session, action: Action): void
  hideQuickBar(): void
  saveAction(item: ActivityItem): void
  /** The interrupted action's result came back: the time from Stop to the hands stopping. */
  takeoverEnded(sessionId: string): void
  /** An agent looked at the screen: a chat waiting to open after the look may open now. */
  looked(sessionId: string): void
  /** An allowed look sent this image to the agent CLI: show the user a copy (sent-image-preview). */
  sentImage?(s: Session, task: Task, jpegBase64: string): void
}

export class ActionGate {
  /** The audit log, newest last, the newest 300. */
  activity: ActivityItem[]
  /** Approvals that may be allowed for the task, by approval id (D81). Set by Klip from the policy, never from a renderer. */
  private allowOffers = new Map<string, { key: string; label: string; chip: string }>()
  /** The user ticked "don't ask again" on this card. Only counts when the card was offered it and the answer is yes. */
  private forTask = new Set<string>()

  constructor(
    private readonly d: GateDeps,
    activity: ActivityItem[],
  ) {
    this.activity = activity
  }

  /** The "don't ask again" line for an approval that offers it. */
  allowLabelFor(approvalId: string): string | undefined {
    return this.allowOffers.get(approvalId)?.label
  }

  /** What the snapshot needs to show an approval's offer. */
  get offers(): ReadonlyMap<string, { label: string }> {
    return this.allowOffers
  }

  resolveApproval(id: unknown, approved: unknown, forTask?: unknown): void {
    if (typeof id !== 'string' || typeof approved !== 'boolean') return
    const owner = [...this.d.sessions.values()].find((s) => s.approvals.current?.id === id)
    if (!owner) return
    // A yes with the box ticked counts only for the card on screen, and only when Klip itself offered it there;
    // the renderer's word is not enough (D81).
    if (forTask === true && approved && this.allowOffers.has(id)) this.forTask.add(id)
    // ghost-hands brings the target app back to the front itself before it acts, and
    // waits for the user's hand to leave the mouse after clicking Approve.
    owner.approvals.resolve(id, approved)
  }

  /** "Ask again": drop one allowance of the running task at once. A key that is not set does nothing. */
  clearTaskAllowance(sessionId: unknown, key: unknown): void {
    if (typeof sessionId !== 'string' || !isAllowKey(key)) return
    const s = this.d.sessions.get(sessionId)
    if (s?.task?.allowed.delete(key)) this.d.emit(true)
  }

  record(item: ActivityItem): void {
    const i = this.activity.findIndex((a) => a.id === item.id)
    this.activity = i < 0 ? [...this.activity, item].slice(-300) : [...this.activity.slice(0, i), item, ...this.activity.slice(i + 1)]
    // Off the record, looking isn't logged to disk; input actions still are, for the audit trail.
    const offRecordLook = this.d.sessions.get(item.sessionId)?.task?.offRecord === true && item.action.kind === 'observe'
    if (!offRecordLook) this.d.saveAction(item)
    this.d.emit()
  }

  async onRequest(sessionId: string, msg: Extract<InboundMessage, { type: 'action.request' }>): Promise<{ decision: 'allow' | 'deny'; reason: string; detail?: string }> {
    const s = this.d.sessions.get(sessionId)
    const task = s?.task ?? null
    // Paused: hold the step. Nothing is decided, shown or done until the user resumes (or stops).
    if (this.d.paused() && s && task && !task.aborted) {
      task.idle?.pause()
      await this.d.holdWhilePaused()
      task.idle?.resume()
      if (s.task !== task || task.aborted) return { decision: 'deny', reason: 'aborted' }
      if (this.d.paused()) return { decision: 'deny', reason: 'PAUSED: the user paused all agents. Wait a moment, then try the same step again. Do not look for another way.' }
    }
    // A note touches nothing on the desktop: it neither waits for the lease nor takes it.
    const needsDesktop = msg.action.kind !== 'save'
    if (s && task && !task.aborted && needsDesktop) await this.d.waitForCrewDesktop(s, task)
    const active = Boolean(s && task && !task.aborted)
    // Claim the desktop if it is free; the policy then judges with the lease known.
    const holds = active && s && needsDesktop ? this.d.takeDesktop(s) : false
    const holderId = this.d.desktopHolder()
    const holder = holderId ? this.d.sessions.get(holderId) : undefined
    const mode = effectiveModeForTask(s ? s.mode(this.d.approvalMode()) : this.d.approvalMode(), task?.escapeOk ?? true)
    const verdict = evaluate(msg.action, DEFAULT_POLICY, {
      taskActive: active,
      actionsThisTask: task?.actions ?? 0,
      taskStartedAt: task?.startedAt ?? 0,
      now: Date.now(),
      consecutiveErrors: task?.consecutiveErrors ?? 0,
      selfPids: this.d.selfPids(),
      mode,
      taskAllowed: task ? [...task.allowed.keys()] : [],
      sendsThisTask: task?.sends ?? 0,
      desktopBusy: active && !holds,
      desktopHolder: holder?.name,
      observeOnly: task?.glance === true || s?.record.lookOnly === true,
      // Only a look-only helper whose template says so, or a Break this down task the user started, may scroll (D42, D54); never a Glance, never on the agent's word.
      lookOnlyScroll: task?.glance !== true && (task?.breakdown === true || template(s?.record.template)?.lookOnlyScroll === true),
      scrollsThisTask: task?.scrolls ?? 0,
      notesThisTask: task?.notesSaved ?? 0,
      notesApproved: task?.notesApproved === true,
      // A look the user started themselves already says yes to an image; otherwise the first image in a task asks (D70).
      // A glance Klip chose from the wording (autoGlance) isn't the user's yes: its first image asks, as D70 says.
      screenshotsOk: task?.screenshotsOk === true || (task?.glance === true && task.autoGlance !== true) || task?.breakdown === true || task?.local === true,
      offRecord: task?.offRecord === true,
    })
    const item = newActivityItem(msg, verdict, { sessionId, taskId: task?.id, taskTitle: task?.title }, Date.now())
    if (!s || !task || task.aborted) {
      this.record({ ...item, status: 'denied' })
      return { decision: 'deny', reason: verdict.reason || 'No task is running.' }
    }
    task.actions += 1
    task.requests.set(msg.id, item)
    const detail = msg.action.kind === 'keys' ? formatKeys(msg.action.keys) : msg.action.kind === 'scroll' ? msg.action.direction : msg.action.kind === 'point' ? msg.action.caption || null : null
    this.d.dispatch(s, { type: 'action.requested', id: msg.id, kind: msg.action.kind, detail })
    this.d.dispatch(s, { type: 'action.decided', id: msg.id, decision: verdict.decision })

    if (verdict.decision === 'deny') {
      task.consecutiveErrors += 1
      this.record({ ...item, status: 'denied' })
      if (verdict.rule === 'observe_only' && !task.toldLookOnly) {
        task.toldLookOnly = true
        this.d.addMessage(s, 'system', task.glance ? `About my screen only looks. Turn it off to let ${s.name} click and type.` : `${s.name} can only look right now. Turn on Remote control next to the message box, then ask again.`)
      }
      return { decision: 'deny', reason: verdict.reason }
    }
    if (verdict.decision === 'ask') {
      this.record(item)
      task.idle?.pause()
      this.d.notifyNeedsYou(s, msg.action)
      // "Don't ask again for this task" is offered only for the narrow asks the policy lists, and never in ask-every mode (D81).
      const allowKey = mode === 'ask_risky' ? taskAllowKey(msg.action, verdict, DEFAULT_POLICY) : null
      if (allowKey) {
        const rule = allowKey.split('|')[0]!
        const app = ('app' in msg.action && msg.action.app?.name) || 'this app'
        this.allowOffers.set(msg.id, { key: allowKey, label: allowPhrase(rule, app), chip: allowChip(rule, app) })
        this.d.emit(true)
      }
      const outcome = await s.approvals.request(msg.id, msg.action, verdict.reason, approvalPreview(msg.action, verdict, msg.preview), Date.now(), verdict.firm === true)
      task.idle?.resume()
      const offer = this.allowOffers.get(msg.id)
      this.allowOffers.delete(msg.id)
      const forTask = this.forTask.delete(msg.id)
      if (outcome === 'approved' && offer && forTask && s.task === task && !task.aborted) task.allowed.set(offer.key, offer.chip)
      if (s.task !== task || task.aborted) return { decision: 'deny', reason: 'aborted' }
      this.d.dispatch(s, { type: 'approval.resolved', id: msg.id, approved: outcome === 'approved' })
      if (outcome === 'approved') task.approved += 1
      if (outcome !== 'approved') {
        task.declined += outcome === 'declined' ? 1 : 0
        task.consecutiveErrors += 1
        this.record({ ...item, status: 'declined', ...(outcome === 'expired' ? { outcome: 'expired' as const } : {}), summary: outcome === 'expired' ? 'No answer within 60 seconds.' : 'You declined.' })
        if (outcome === 'expired' || outcome === 'declined') {
          const notice = declinedNotice(outcome)
          this.d.addMessage(s, 'system', notice.text, randomUUID(), [], notice.retry ? { retry: true } : {})
        }
        return { decision: 'deny', reason: outcome === 'expired' ? 'The user did not answer within 60 seconds.' : 'The user declined this action.' }
      }
    }
    // The user said yes to an image of the screen: later ones in this task do not ask again.
    if (msg.action.kind === 'observe' && msg.action.screenshot) {
      task.screenshotsOk = true
      // Only this request may bring a copy of its image back to the chat (sent-image-preview).
      ;(task.imageLooks ??= new Set()).add(msg.id)
    }
    if (msg.action.kind === 'save') return this.saveNote(s, task, msg, item)
    if (msg.action.kind === 'scroll') task.scrolls = (task.scrolls ?? 0) + 1
    // The agent is about to press Esc itself: until the press is done, an Esc is not the user's.
    if (msg.action.kind === 'keys' && pressesEscape(msg.action.keys)) task.ownEscapeUntil = Date.now() + OWN_ESCAPE_INFLIGHT_MS
    // The quick bar takes keystrokes while it's open: put it away so the agent's typing lands in the user's app.
    if (msg.action.kind === 'keys' || msg.action.kind === 'type') this.d.hideQuickBar()
    this.record({ ...item, status: 'running' })
    // The hands are working now; the CLI is waiting on them, not gone quiet.
    task.idle?.pause()
    return { decision: 'allow', reason: '' }
  }

  /**
   * Write an approved note. Main writes it, not the agent CLI and not ghost-hands: the policy
   * has said yes, and the path is built from ids Klip made (D43). The decision carries the
   * file name back as `detail`; the text goes nowhere but the file.
   */
  private saveNote(s: Session, task: Task, msg: Extract<InboundMessage, { type: 'action.request' }>, item: ActivityItem): { decision: 'allow' | 'deny'; reason: string; detail?: string } {
    const action = msg.action
    if (action.kind !== 'save') return { decision: 'deny', reason: 'Not a note.' }
    const fail = (reason: string) => {
      task.consecutiveErrors += 1
      this.record({ ...item, status: 'failed', summary: reason })
      return { decision: 'deny' as const, reason }
    }
    if (msg.preview === undefined) return fail('The note’s text didn’t arrive, so nothing was saved.')
    const r = writeNote(this.d.workDir, s.id, task.id, action.name, action.format, msg.preview)
    if (!r.ok) return fail(r.error)
    task.notesSaved = (task.notesSaved ?? 0) + 1
    task.notesApproved = true
    this.record({ ...item, status: 'running' })
    this.d.addMessage(s, 'system', `${s.name} saved a note: ${r.name}`, randomUUID(), [], { note: { taskId: task.id, name: r.name, bytes: r.bytes } })
    return { decision: 'allow', reason: '', detail: r.name }
  }

  onProgress(sessionId: string, msg: Extract<InboundMessage, { type: 'action.progress' }>): void {
    const s = this.d.sessions.get(sessionId)
    if (!s?.task?.requests.has(msg.id)) return
    this.d.dispatch(s, { type: 'action.progress', id: msg.id, phase: msg.phase, to: msg.to, durationMs: msg.durationMs, ...(msg.scan ? { scan: msg.scan } : {}) })
  }

  /**
   * A copy of the image a look sent. Taken only for a request of the running task that Klip allowed
   * as a look with an image, once per request. Anything else is dropped unseen.
   */
  onImage(sessionId: string, msg: Extract<InboundMessage, { type: 'action.image' }>): void {
    const s = this.d.sessions.get(sessionId)
    const task = s?.task
    if (!s || !task || task.aborted || !task.imageLooks?.has(msg.id)) return
    // Once per request: the set forgets it as it is shown.
    task.imageLooks.delete(msg.id)
    this.d.sentImage?.(s, task, msg.data)
  }

  onResult(sessionId: string, msg: Extract<InboundMessage, { type: 'action.result' }>): void {
    const s = this.d.sessions.get(sessionId)
    const task = s?.task
    const item = task?.requests.get(msg.id) ?? this.activity.find((a) => a.id === msg.id && a.sessionId === sessionId)
    // The interrupted action's result is the hands stopping: that is the takeover time.
    this.d.takeoverEnded(sessionId)
    if (!s || !item) return
    if (item.action.kind === 'observe' || item.action.kind === 'watch') this.d.looked(sessionId)
    if (task?.requests.has(msg.id)) task.idle?.resume()
    // The agent's Esc has been sent: a short grace for the key event to reach the shortcut, then Esc is the user's again.
    if (task && item.action.kind === 'keys' && pressesEscape(item.action.keys)) task.ownEscapeUntil = Date.now() + OWN_ESCAPE_MS
    this.record({ ...item, status: msg.ok ? 'ok' : 'failed', summary: msg.ok ? msg.summary : `${msg.error ?? 'Failed'}: ${msg.summary}` })
    if (task?.requests.has(msg.id)) {
      if (msg.ok) {
        task.consecutiveErrors = 0
        if (item.action.kind === 'click' || item.action.kind === 'drag') task.clicks += 1
        if (item.action.kind === 'type' || item.action.kind === 'keys') task.typed = true
        if (INPUT_KINDS.has(item.action.kind) && item.action.app) task.apps.add(item.action.app.bundleId)
        if (isSendLike(item.action, DEFAULT_POLICY)) task.sends += 1
      } else {
        task.consecutiveErrors += 1
      }
      this.d.dispatch(s, { type: 'action.finished', id: msg.id, ok: msg.ok })
    }
  }
}
