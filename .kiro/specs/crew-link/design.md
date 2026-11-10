# Design Document

## Overview

Crew Link is a second Unix-socket server in Klip's main process, built the same way as the ghost bridge (`main/bridge-server.ts`) but with a much smaller vocabulary. Pure parts (schema, sanitizing, coalescing, policy cap) live in `shared/`, effects in `main/`. The Crew app is the only expected client (`.kiro/specs/crew-app`); anything that speaks the protocol with the token can be a client.

Read first, before building: `main/bridge-server.ts` (hello, token, line limits), `shared/protocol.ts` (`parseLine`, `tokensEqual`), `main/proactive/service.ts` (how a tip is queued and gated), `main/voice.ts` (the speaker queue and priorities), `shared/policy.ts` (`PolicyContext`, `observeOnly`). This spec names the seams, and the tasks begin by confirming each one still has the shape described here.

## Architecture

```
Kiro Crew app backend ----NDJSON----> main/crew-link.ts (CrewLinkServer)
                                         | parseCrewLine (shared/crew-link.ts, zod-free like protocol.ts)
                                         v
                         +---------------+-----------------+----------------------+
                         | event         | say / ask       | delegate             |
                         v               v                 v                      v
                  proactive tip     bubble + VoiceHost   approval card (firm)   status.request
                  (source 'crew')   queue               -> Controller.startTask  -> status
                                                          with crewOrigin=true
```

The ghost bridge, ghost-hands and the policy engine's existing rules are unchanged. The only change to `evaluate` is the `crewOrigin` cap.

## Components and Interfaces

### Protocol (`shared/crew-link.ts`, new, no Node imports)

Version `CREW_LINK_VERSION = 1`, `MAX_CREW_LINE_BYTES = 64 * 1024`. One JSON object per line.

Inbound (Crew to Klip):

| kind | fields | notes |
|---|---|---|
| `hello` | `v`, `token`, `app` (`"klip"`), `appVersion` | First line, within 3 s |
| `event` | `id`, `type` (`run.done`, `run.failed`, `needs.you`, `approval.pending`), `session` (optional id), `title`, `summary`, `tool` (optional, for approvals) | Sanitized, capped |
| `say` | `id`, `text` | |
| `ask` | `id`, `question`, `choices` (0 to 4) | |
| `delegate` | `id`, `task`, `ghost` (optional name) | |
| `status.request` | `id` | |
| `bye` | | |

Outbound (Klip to Crew):

| kind | fields |
|---|---|
| `welcome` | `v`, `klipVersion` |
| `refused` | `reason`: `token`, `version`, `busy`, `off` |
| `ack` | `id`, `result`: `queued`, `shown`, `gated`, `busy`, `rate_limited`, `invalid` |
| `approval.answer` | `id`, `decision`: `allow`, `deny`, `dismissed` |
| `ask.answer` | `id`, `choice`, `text`, `none` |
| `delegate.result` | `id`, `status`: `done`, `failed`, `stopped`, `declined`, `text` |
| `status` | `id`, `klipVersion`, `talk`, `ghosts` (`[{name, color}]`) |

```ts
export type CrewInbound = /* discriminated union of the kinds above */
export function parseCrewLine(line: string): ParseResult<CrewInbound>   // length check, JSON.parse, shape check, caps; never throws
export function plainText(s: string, max: number): string               // strips controls and bidi overrides, collapses whitespace, truncates
export function sessionUrl(id: string | undefined): string              // kirocrew:// built from a validated id, never from the event
export function coalesce(queue: CrewEvent[], next: CrewEvent): CrewEvent[]
```

`parseCrewLine` returns `{ ok: false, error }` for anything off-schema, including unknown kinds. There is no default branch that applies a partial message.

`coalesce` keeps one queued event per `session`. A newer `run.done` replaces an older unshown `run.done` or `run.failed`. An unanswered `approval.pending` is never replaced by anything except its own `id`.

### Policy (`shared/policy.ts`)

`PolicyContext` gains `crewOrigin?: boolean` and `crewMayAct?: boolean`. Klip sets them from the delegate card, never the agent.

- WHEN `crewOrigin` is set and `crewMayAct` is not, `evaluate` treats the task as look-only: input actions are denied with `crew_look_only`. This reuses the `observeOnly` branch so the same tests cover it.
- WHEN `crewOrigin` is set, a `run_free` mode is treated as `ask_risky` before the free-run step, so `run_free:*` is never produced.
- Neither flag can relax anything; with both unset, behavior is exactly today's.

### Server (`main/crew-link.ts`, new)

```ts
export interface CrewLinkHandlers {
  onEvent(e: CrewEvent): 'queued' | 'gated'
  onSay(text: string): 'queued' | 'gated' | 'rate_limited'
  onAsk(q: { question: string; choices: string[] }): Promise<AskAnswer>        // resolves with the answer or { none: true }
  onDelegate(t: { task: string; ghost?: string }): Promise<DelegateResult>     // resolves when the task ends
  status(): StatusInfo
}
export class CrewLinkServer {
  constructor(opts: { dir: string; handlers: CrewLinkHandlers; now?: () => number })
  start(): { socketPath: string }     // creates dir 0700, socket 0600, token file 0600
  stop(): void                        // closes peers, removes socket and token
  sendApprovalAnswer(id: string, decision: 'allow' | 'deny' | 'dismissed'): void
}
```

It reuses the hello-timeout, token and line-buffer pattern from `BridgeServer`. It does not import or share state with it. Rate limits are counted in main with a small sliding window helper in `shared/throttle.ts` (already exists).

### Wiring

- `Controller`: `startDelegatedTask(task, ghost, mayAct)` creates the turn with `crewOrigin: true`, `crewMayAct`, the chat label `From Kiro Crew`, and the cap from Requirement 7. The existing task lifecycle resolves the `delegate.result` when the turn ends.
- Proactive: events enter as tips with `source: 'crew'`, using the existing gate checks. `needs.you` and `approval.pending` use the separate cap in Requirement 4.3.
- Voice: `say` and `run.done` lines use the existing speaker. Relayed approvals are never spoken in v1.
- Settings: a **Kiro Crew** page with the switch, status, Disconnect, and a one-sentence explanation of what the link can and cannot do. Text through `ui-words` like the rest of Settings.
- IPC: `getCrewLink`, `setCrewLink`, `answerCrewCard`. All validated in `shared/ipc-schema.ts`.

### Approval cards

The card kinds `crew_event`, `crew_approval`, `crew_task` reuse the approval-preview card with a new header line. `crew_task` is firm (`ApprovalRequest.firm = true`) and has the **Let it click and type** switch. The 60-second expiry and the one-per-ghost queue are the existing mechanism (security rule 5).

## Data Models

Nothing is persisted except the setting `crewLink.enabled` (boolean) in the existing store. The token lives only in the 0600 file for as long as the link is on. Event ids already shown are kept in a bounded in-memory set (500).

## Error Handling

| Case | Behavior |
|---|---|
| Bad line | `ack { invalid }` if it had an id, otherwise dropped. The connection stays open for the next line. After 5 bad lines in a minute the peer is dropped. |
| Wrong token or no hello in 3 s | Socket closed. Audit entry. |
| Link turned off mid-task | Task stopped, `delegate.result { stopped }` if the peer is still connected, then the socket closes. |
| Klip quits | Socket removed on `before-quit`. A stale socket from a crash is removed on next start. |
| Peer disconnects with a card open | Card stays until it expires; the answer is dropped. |

## Testing Strategy

As in Requirement 9. Property tests in `shared/crew-link.test.ts` and `shared/policy.test.ts`; the server over a real socket in `main/crew-link.test.ts` with fake handlers, using the temp-dir pattern from `bridge-server.test.ts`. Policy tests extend the existing generators with `crewOrigin` and `crewMayAct`. No test starts Electron, the mic or ghost-hands.

## Alternatives considered

| Option | Why not |
|---|---|
| Reuse the ghost bridge with a new message type | The bridge carries `action.request`. Adding Crew messages there would put an untrusted sender next to the path that turns a decision into input (security rule 1). Separate socket, separate token. |
| Klip connects out to the Crew gateway (WebSocket + app token) | Klip would hold a Crew credential and need to know the gateway's port. The Crew side already runs next to the socket. Also awkward for a remote gateway. |
| Localhost HTTP | A web page could reach it. A Unix socket in a 0700 directory cannot be reached from a browser. |
| Let `delegate` start a task without a card | A prompt-injected Crew agent could then drive the desktop. The firm card is the control. |
| Voice answers for relayed approvals | Crew tool requests include shell commands and edits. v1 keeps those on a click. |
