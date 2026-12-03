/**
 * Crew work: a lead ghost hands parts of a task to other ghosts, waits for them, and the
 * crewmates take turns on the desktop. The controller owns the ghosts; this owns the jobs, and
 * asks the controller (through `CrewDeps`) for the few things only it can do.
 */

import { randomUUID } from 'node:crypto'
import { delegationRefusal, helperPrompt, jobResult, pickHelper } from '@shared/crew'
import { MAX_GHOSTS } from '@shared/ghosts'
import type { CrewJobView } from '@shared/ipc'
import type { InboundMessage } from '@shared/protocol'
import type { Session, Task } from './session'

/** How long a crew member waits for a crewmate to finish with the desktop before giving up. */
export const CREW_DESKTOP_WAIT_MS = 90_000

export interface CrewJob extends CrewJobView {
  /** The lead's task that handed out this job. */
  leadTaskId: string
  /** The helper's task doing it. */
  taskId: string
  result: string
}

export interface CrewDeps {
  sessions(): ReadonlyMap<string, Session>
  /** Open a new helper ghost, or null if there is no room. */
  createGhost(): Session | null
  /** Start a task for a helper; null when it could not start. */
  startTask(helper: Session, display: string, prompt: string, kind: { jobId: string; skills?: boolean }): Task | null
  notice(s: Session, text: string): void
  abort(sessionId: string, reason: string): void
  releaseDesktop(sessionId: string): void
  desktopHolder(): string | null
}

export type CrewReply = { ok: boolean; data: unknown; error: string | null }

function squash(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}

export class CrewJobs {
  private jobs = new Map<string, CrewJob>()
  private listeners = new Set<() => void>()

  constructor(private readonly d: CrewDeps) {}

  /** The jobs, oldest first, for the snapshot. */
  list(): CrewJob[] {
    return [...this.jobs.values()]
  }

  /** Whether this ghost leads a crew that has jobs at all. */
  leads(sessionId: string): boolean {
    return this.jobs.size > 0 && [...this.jobs.values()].some((j) => j.leadId === sessionId)
  }

  /** A crew request from the agent over the bridge: hand out work, or wait for it. */
  async handle(sessionId: string, msg: Extract<InboundMessage, { type: 'crew.request' }>): Promise<CrewReply> {
    const fail = (error: string): CrewReply => ({ ok: false, data: null, error })
    const sessions = this.d.sessions()
    const s = sessions.get(sessionId)
    const task = s?.task
    if (!s || !task || task.aborted) return fail('No task is running.')
    const r = msg.request

    if (r.op === 'delegate') {
      if (task.glance) return fail('Glance only looks; it never hands out work.')
      const running = [...this.jobs.values()].filter((j) => j.leadTaskId === task.id && j.status === 'running').length
      const refusal = delegationRefusal({ crewMode: task.crew, isHelper: task.jobId !== null, running, delegated: task.delegated })
      if (refusal) return fail(refusal)
      const members = [...sessions.values()].map((m) => ({ id: m.id, name: m.name, busy: m.task !== null }))
      const pick = pickHelper(s.id, members, r.helper, sessions.size < MAX_GHOSTS)
      if (pick.kind === 'error') return fail(pick.message)
      const helper = pick.kind === 'new' ? this.d.createGhost() : (sessions.get(pick.id) ?? null)
      if (!helper) return fail('Klip could not open a helper ghost.')
      const job: CrewJob = { id: `j${randomUUID().slice(0, 8)}`, leadId: s.id, helperId: helper.id, leadTaskId: task.id, taskId: '', task: r.task, status: 'running', result: '', startedAt: Date.now() }
      this.jobs.set(job.id, job)
      task.delegated += 1
      // A helper's part is a plain task, so it may use the user's skills (a design skill for the designer, say),
      // under the same Settings switch as a task asked from the chat.
      const started = this.d.startTask(helper, `From ${s.name}: ${r.task}`, helperPrompt(s.name, r.task), { jobId: job.id, skills: true })
      if (!started) {
        this.jobs.delete(job.id)
        task.delegated -= 1
        return fail(`${helper.name} could not start.`)
      }
      job.taskId = started.id
      this.d.notice(s, `Handed to ${helper.name}: ${squash(r.task, 140)}`)
      return { ok: true, data: { job_id: job.id, helper: helper.name }, error: null }
    }

    const mine = [...this.jobs.values()].filter((j) => j.leadTaskId === task.id && (r.jobs === null || r.jobs.includes(j.id)))
    if (r.jobs && mine.length !== r.jobs.length) return fail('One of those job ids is not from this task.')
    if (mine.length === 0) return fail('There are no jobs to wait for. Hand some out with crew_delegate first.')
    // The lead lets go of the desktop while it waits, so its helpers can take turns on it.
    this.d.releaseDesktop(s.id)
    await this.waitForJobs(mine, r.timeoutS * 1000, task)
    if (task.aborted) return fail('The user stopped the task.')
    return {
      ok: true,
      data: {
        all_done: mine.every((j) => j.status !== 'running'),
        jobs: mine.map((j) => ({ job_id: j.id, helper: sessions.get(j.helperId)?.name ?? 'a closed ghost', status: j.status, result: j.status === 'running' ? null : j.result })),
      },
      error: null,
    }
  }

  private waitForJobs(jobs: CrewJob[], ms: number, task: Task): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer)
        this.listeners.delete(check)
        resolve()
      }
      const check = () => {
        if (task.aborted || jobs.every((j) => j.status !== 'running')) done()
      }
      const timer = setTimeout(done, ms)
      this.listeners.add(check)
      check()
    })
  }

  /** Something changed that a waiting lead may be waiting for (a job ended, a task was stopped). */
  notify(): void {
    for (const listener of [...this.listeners]) listener()
  }

  /** When a helper's task ends, report back to its lead; when a lead's ends, stop its helpers. */
  finish(s: Session, task: Task, outcome: 'ok' | 'error' | 'cancelled'): void {
    const job = task.jobId ? this.jobs.get(task.jobId) : undefined
    if (job && job.status === 'running') {
      job.status = outcome === 'ok' ? 'done' : 'failed'
      job.result = jobResult(s.messages.filter((m) => m.role === 'ghost' && m.at >= job.startedAt).map((m) => m.text))
      const lead = this.d.sessions().get(job.leadId)
      if (lead) this.d.notice(lead, `${s.name} ${job.status === 'done' ? 'finished' : 'stopped'}: ${squash(job.result, 160)}`)
    }
    for (const j of this.jobs.values()) {
      if (j.leadTaskId === task.id && j.status === 'running') this.d.abort(j.helperId, 'stop_button')
    }
    const ids = [...this.jobs.keys()]
    for (const id of ids.slice(0, Math.max(0, ids.length - 30))) this.jobs.delete(id)
    this.notify()
  }

  /** The job a helper's task is doing, if any. */
  jobOf(task: Task): CrewJob | undefined {
    return task.jobId ? this.jobs.get(task.jobId) : undefined
  }

  /** The lead of the crew this ghost works in right now, or null. */
  leadOf(sessionId: string): string | null {
    for (const j of this.jobs.values()) {
      if (j.status !== 'running') continue
      if (j.helperId === sessionId || j.leadId === sessionId) return j.leadId
    }
    return null
  }

  /** Crewmates take turns on the desktop instead of being turned away. */
  async waitForDesktop(s: Session, task: Task): Promise<void> {
    const crew = this.leadOf(s.id)
    if (!crew) return
    const deadline = Date.now() + CREW_DESKTOP_WAIT_MS
    for (let holder = this.d.desktopHolder(); holder && holder !== s.id && this.leadOf(holder) === crew && Date.now() < deadline; holder = this.d.desktopHolder()) {
      if (s.task !== task || task.aborted) return
      await new Promise((r) => setTimeout(r, 200))
    }
  }
}
