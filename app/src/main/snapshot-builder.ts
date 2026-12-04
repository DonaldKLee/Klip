/**
 * Builds the app snapshot every window renders from. A pure function of what the controller
 * holds: the controller gathers those values and passes them in, and nothing here reads or
 * changes controller state.
 */
import type { ActivityItem, AppSnapshot, SentImageView, SessionView } from '@shared/ipc'
import { MAX_GHOSTS, onDesktop } from '@shared/ghosts'
import { liveSteps } from '@shared/steps'
import type { Point } from '@shared/ipc'
import type { Session } from './session'

/** The crew job as the snapshot shows it, plus the task that handed it out. */
export interface JobSource {
  id: string
  leadId: string
  helperId: string
  leadTaskId: string
  task: string
  status: 'running' | 'done' | 'failed'
  startedAt: number
}

export interface SnapshotSource {
  sessions: readonly Session[]
  jobs: readonly JobSource[]
  activity: readonly ActivityItem[]
  /** Approvals that offer "don't ask again for this task", by approval id. */
  allowOffers: ReadonlyMap<string, { label: string }>
  /** A sent image's copy or why it's gone, by message id; null when this session never held it. */
  sentImage?(messageId: string): SentImageView | null
  /** The ghost holding the desktop, if any. */
  holder: string | null
  /** Where the nth ghost on the desktop rests. */
  peekSpot(slot: number): Point
  peekEdge: AppSnapshot['peekEdge']
  approvalMode: AppSnapshot['approvalMode']
  allHidden: boolean
  selectedId: string | null
  chatOpenFor: string | null
  paused: AppSnapshot['paused']
  onBattery: boolean
  setup: AppSnapshot['setup']
  wardrobe: AppSnapshot['wardrobe']
  displays: AppSnapshot['displays']
  remoteNoticeSeen: boolean
  local: AppSnapshot['local']
  doodle: AppSnapshot['doodle']
  doodleCalls: boolean
  labs: AppSnapshot['labs']
  lookWhenVague: boolean
  login: AppSnapshot['login']
  skills: AppSnapshot['skills']
  notify: AppSnapshot['notify']
  hideFromCapture: AppSnapshot['hideFromCapture']
  voice: AppSnapshot['voice']
  models: AppSnapshot['models']
  usage: AppSnapshot['usage']
  usageSpend: AppSnapshot['usageSpend']
  connections: AppSnapshot['connections']
  shortcuts: AppSnapshot['shortcuts']
  proactive: AppSnapshot['proactive']
  actions: AppSnapshot['actions']
  /** Idle ghosts may stroll (calm everywhere, proven by a fresh read of the screen). */
  ambientAllowed: boolean
  abortMs: number[]
}

export function buildSnapshot(src: SnapshotSource): AppSnapshot {
  const { proactive } = src
  const sessionsById = new Map(src.sessions.map((s) => [s.id, s]))
  const views: SessionView[] = src.sessions.map((s) => {
    const job = s.task?.jobId ? src.jobs.find((j) => j.id === s.task!.jobId) : undefined
    const lead = job ? sessionsById.get(job.leadId) : undefined
    const leading = Boolean(s.task && src.jobs.some((j) => j.leadTaskId === s.task!.id))
    const base = s.view(src.approvalMode, s.id === src.holder, src.peekSpot(0), lead ? 'helper' : leading ? 'lead' : null, lead?.name ?? null)
    const offer = base.approval ? src.allowOffers.get(base.approval.id) : undefined
    // A sent image's copy, if this session still holds it (sent-image-preview).
    const messages = src.sentImage ? base.messages.map((m) => (m.sentImage ? { ...m, sentImage: src.sentImage!(m.id) ?? m.sentImage } : m)) : base.messages
    const view: SessionView = { ...base, messages, ...(offer && base.approval ? { approval: { ...base.approval, allowLabel: offer.label } } : {}), taskAllowed: s.task ? [...s.task.allowed].map(([key, label]) => ({ key, label })) : [] }
    if (!s.task) return view
    const live = liveSteps(src.activity.filter((a) => a.taskId === s.task!.id))
    return { ...view, steps: live.steps, stepsMore: live.more, plan: s.task.plan ?? null }
  })
  // Whoever is on the desktop lines up along the edge, so nobody sits on anybody. A hidden
  // helper out only for a nudge pops out of the same edge.
  let slot = 0
  const sessions = views.map((v) => {
    if (!onDesktop(v, src.allHidden, proactive.nudge?.helperId)) return v
    return { ...v, home: src.peekSpot(slot++) }
  })
  return {
    sessions,
    selectedId: src.selectedId,
    chatOpenFor: src.chatOpenFor,
    desktopHolderId: src.holder,
    paused: src.paused,
    onBattery: src.onBattery,
    setup: src.setup,
    wardrobe: src.wardrobe,
    approvalMode: src.approvalMode,
    maxGhosts: MAX_GHOSTS,
    displays: src.displays,
    peekEdge: src.peekEdge,
    remoteNoticeSeen: src.remoteNoticeSeen,
    local: src.local,
    allHidden: src.allHidden,
    doodle: src.doodle,
    doodleCalls: src.doodleCalls,
    labs: src.labs,
    lookWhenVague: src.lookWhenVague,
    login: src.login,
    skills: src.skills,
    notify: src.notify,
    hideFromCapture: src.hideFromCapture,
    voice: src.voice,
    models: src.models,
    usage: src.usage,
    usageSpend: src.usageSpend,
    connections: src.connections,
    crew: src.jobs.slice(-20).map(({ id, leadId, helperId, task, status, startedAt }) => ({ id, leadId, helperId, task, status, startedAt })),
    shortcuts: src.shortcuts,
    proactive,
    actions: src.actions,
    ambient: { allowed: src.ambientAllowed, level: proactive.settings.wander },
    abortMs: src.abortMs,
  }
}
