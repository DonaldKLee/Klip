/**
 * The gate for calls to the user's own MCP servers (HLD D65). Every call an agent CLI asks
 * permission for comes here: Kiro CLI's ACP permission request, and Claude Code's permission
 * prompt over the bridge. Codex is never given these servers, so it never asks.
 *
 * Order, like an action request: no task, no call; Pause holds it (D63); the Connections rule
 * decides (shared/mcp-connections.ts); an ask shows a card that only a click answers and that
 * expires after 60 s (rule 5); every call is logged with its arguments' length only (rule 8).
 * Esc and Stop end the task, which cancels the card and denies the call.
 */

import { randomUUID } from 'node:crypto'
import type { ActivityItem } from '@shared/ipc'
import { argsPreview, decideMcpCall, isToolName, type McpServerConfig } from '@shared/mcp-connections'
import { DEFAULT_POLICY, type ApprovalMode } from '@shared/policy'
import type { Action } from '@shared/protocol'
import type { ApprovalOutcome } from './approvals'

/** The running task, as the gate needs it. The controller passes its own Task object. */
export interface GateTask {
  id: string
  title: string
  sends: number
  aborted: boolean
  glance?: boolean
  breakdown?: boolean
  offRecord?: boolean
}

export interface McpGateHost {
  servers(): readonly McpServerConfig[]
  task(sessionId: string): GateTask | null
  /** The agent has Remote control off: it only looks and points, so it can't use these tools either. */
  lookOnly(sessionId: string): boolean
  /** The approval mode this agent's task runs under. */
  mode(sessionId: string): ApprovalMode
  paused(): boolean
  /** Resolves when the pause ends, the task stops, or after 60 s. */
  holdWhilePaused(sessionId: string): Promise<void>
  /** A firm card: a click answers it, never a spoken yes. */
  ask(sessionId: string, id: string, action: Action, reason: string, preview: string): Promise<ApprovalOutcome>
  record(item: ActivityItem): void
}

export interface McpCall {
  /** The Klip name of the server (not the launch name). */
  server: string
  tool: string
  /** The arguments, for the card only. Never stored. */
  args: unknown
  /** Their length in characters: the only thing about them that is logged. */
  argChars: number
  /** The card's text when the arguments arrived cut short (Claude Code's permission prompt). */
  previewText?: string
}

export type GateAnswer = { allow: boolean; reason: string }

const PAUSED = 'PAUSED: the user paused all agents. Wait a moment, then try the same step again. Do not look for another way.'

export async function gateMcpCall(host: McpGateHost, sessionId: string, call: McpCall, now: () => number = Date.now): Promise<GateAnswer> {
  const id = randomUUID()
  const tool = isToolName(call.tool) ? call.tool : 'an unnamed tool'
  const base = (task: GateTask | null, decision: ActivityItem['decision'], rule: string, reason: string, send: boolean): ActivityItem => ({
    id,
    sessionId,
    ...(task ? { taskId: task.id, taskTitle: task.title } : {}),
    at: now(),
    action: { kind: 'mcp', app: null, server: call.server, tool, argBytes: Math.max(0, Math.floor(call.argChars)), send },
    decision,
    rule,
    reason,
    status: 'pending',
    summary: '',
  })
  const refuse = (task: GateTask | null, rule: string, reason: string, send = false): GateAnswer => {
    host.record({ ...base(task, 'deny', rule, reason, send), status: 'denied' })
    return { allow: false, reason }
  }

  const task = host.task(sessionId)
  if (!task || task.aborted) return refuse(task, 'no_task', 'No task is running in Klip.')
  if (task.glance || task.breakdown || task.offRecord || host.lookOnly(sessionId)) return refuse(task, 'mcp_look_only', 'This kind of task can’t use your other tools.')
  if (host.paused()) {
    await host.holdWhilePaused(sessionId)
    if (host.task(sessionId) !== task || task.aborted) return refuse(task, 'aborted', 'aborted')
    if (host.paused()) return refuse(task, 'paused', PAUSED)
  }

  const server = host.servers().find((s) => s.name === call.server)
  const verdict = decideMcpCall({ server, tool: call.tool, mode: host.mode(sessionId), sendsThisTask: task.sends, maxSends: DEFAULT_POLICY.limits.maxSendsPerTask })
  const item = base(task, verdict.decision, verdict.rule, verdict.reason, verdict.send)
  if (verdict.decision === 'deny') {
    host.record({ ...item, status: 'denied' })
    return { allow: false, reason: verdict.reason }
  }
  if (verdict.decision === 'ask') {
    host.record(item)
    const outcome = await host.ask(sessionId, id, item.action, verdict.reason, call.previewText ?? argsPreview(call.args))
    if (host.task(sessionId) !== task || task.aborted) {
      host.record({ ...item, status: 'declined', ...(outcome === 'expired' ? { outcome: 'expired' as const } : {}), summary: 'Stopped.' })
      return { allow: false, reason: 'aborted' }
    }
    if (outcome !== 'approved') {
      host.record({ ...item, status: 'declined', summary: outcome === 'expired' ? 'No answer within 60 seconds.' : 'You declined.' })
      return { allow: false, reason: outcome === 'expired' ? 'The user did not answer within 60 seconds.' : 'The user declined this tool call.' }
    }
    // The limit is checked again: another call may have sent while this card was up.
    if (verdict.send && task.sends >= DEFAULT_POLICY.limits.maxSendsPerTask) return refuse(task, 'limit_sends', `This task already sent ${DEFAULT_POLICY.limits.maxSendsPerTask} things. Start a new task to send more.`, true)
  }
  if (verdict.send) task.sends += 1
  // Klip doesn't see the result: the CLI runs the call on the user's server.
  host.record({ ...item, status: 'ok', summary: verdict.decision === 'ask' ? 'You approved it. Sent to the server.' : 'Allowed by your rule. Sent to the server.' })
  return { allow: true, reason: '' }
}
