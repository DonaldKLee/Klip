/**
 * Tasks: what each helper did, grouped under the task you gave it, newest task first.
 * One line per step; a second line only when something went wrong or needs you.
 * Waits are left out. Steps logged before tasks were recorded group by helper.
 */

import type { ActivityItem, AppSnapshot, SessionView } from '@shared/ipc'
import alertIcon from '../assets/icons/alert.png'
import checkIcon from '../assets/icons/check.png'
import cyanDot from '../assets/icons/dot-cyan.png'
import liveIcon from '../assets/icons/live.png'
import pauseIcon from '../assets/icons/pause.png'
import violetDot from '../assets/icons/dot-violet.png'
import { describeAction, formatTime } from '../shared/describe'

const STATUS: Record<ActivityItem['status'], { icon: string; label: string }> = {
  pending: { icon: violetDot, label: 'Waiting for you' },
  running: { icon: liveIcon, label: 'Running' },
  ok: { icon: checkIcon, label: 'Done' },
  failed: { icon: alertIcon, label: 'Didn’t work' },
  denied: { icon: alertIcon, label: 'Off-limits' },
  declined: { icon: pauseIcon, label: 'You said no' },
}

/** The second line, only for steps that went wrong or wait on you. */
function problem(a: ActivityItem): string | null {
  if (a.status === 'denied') return a.reason || 'That’s off-limits for agents.'
  if (a.status === 'declined') return 'You said no.'
  if (a.status === 'failed') return a.summary || 'It didn’t work.'
  if (a.status === 'pending') return 'Waiting for your OK.'
  return null
}

interface TaskGroup {
  key: string
  sessionId: string
  title: string | null
  steps: ActivityItem[]
}

/**
 * Oldest-first items into task groups, newest task first. Steps with a task id join
 * their task; older steps without one join the run of steps by the same helper.
 */
function groupTasks(items: readonly ActivityItem[]): TaskGroup[] {
  const groups: TaskGroup[] = []
  const byTask = new Map<string, TaskGroup>()
  let legacy: TaskGroup | undefined
  for (const a of items) {
    if (a.action.kind === 'wait') continue
    let g = a.taskId ? byTask.get(a.taskId) : legacy?.sessionId === a.sessionId ? legacy : undefined
    if (!g) {
      g = { key: a.taskId ?? `before:${a.id}`, sessionId: a.sessionId, title: a.taskTitle ?? null, steps: [] }
      groups.push(g)
      if (a.taskId) byTask.set(a.taskId, g)
    }
    legacy = a.taskId ? undefined : g
    g.steps.push(a)
  }
  return groups.reverse()
}

function summary(steps: readonly ActivityItem[]): string {
  const n = steps.length
  const off = steps.filter((s) => s.status === 'denied').length
  const no = steps.filter((s) => s.status === 'declined').length
  const failed = steps.filter((s) => s.status === 'failed').length
  const parts = [`${n} step${n === 1 ? '' : 's'}`]
  if (failed) parts.push(`${failed} didn’t work`)
  if (off) parts.push(`${off} off-limits`)
  if (no) parts.push(`${no} declined`)
  return parts.join(' · ')
}

export function Tasks({ snap }: { snap: AppSnapshot | null }) {
  if (!snap) {
    return (
      <div className="tasks" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="row">
            <span className="skeleton skeleton--icon" />
            <span className="skeleton skeleton--line" style={{ width: `${70 - i * 8}%` }} />
          </div>
        ))}
      </div>
    )
  }

  const groups = groupTasks(snap.activity)
  const byId = new Map<string, SessionView>(snap.sessions.map((s) => [s.id, s]))
  if (groups.length === 0) {
    return (
      <div className="empty empty--compact">
        <img src={cyanDot} width={32} height={32} alt="" />
        <h2 className="empty__title">No tasks yet</h2>
        <p className="empty__text">When an agent uses your Mac, each step shows up here under the task, including steps that were off-limits or that you said no to.</p>
      </div>
    )
  }

  return (
    <div className="tasks">
      {groups.map((g) => {
        const who = byId.get(g.sessionId)
        const first = g.steps[0]!
        return (
          <section key={g.key} className="task" aria-label={g.title ?? 'Earlier steps'}>
            <header className="task__head">
              <p className="task__title" title={g.title ?? undefined}>
                {g.title ?? 'Earlier steps'}
              </p>
              <p className="task__meta">
                {who && (
                  <span className="row__who" data-look={who.look}>
                    {who.name}
                  </span>
                )}
                <time dateTime={new Date(first.at).toISOString()}>{formatTime(first.at)}</time>
                <span aria-hidden="true">·</span>
                <span>{summary(g.steps)}</span>
              </p>
            </header>
            <ol className="task__steps">
              {g.steps.map((a) => {
                const s = STATUS[a.status]
                const text = describeAction(a.action)
                const more = problem(a)
                return (
                  <li key={a.id} className="row" data-status={a.status}>
                    <img className="row__icon" src={s.icon} width={16} height={16} alt={s.label} title={s.label} />
                    <div className="row__main">
                      <p className="row__title" title={text}>
                        {text}
                      </p>
                      {more && (
                        <p className="row__detail" title={more}>
                          {more}
                        </p>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          </section>
        )
      })}
    </div>
  )
}
