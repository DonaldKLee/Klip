# Design Document

## Overview

Approval cards show the exact text a `type` action will type, and keep it only while the card is open. ghost-hands sends the text in a new `preview` field on the `type` request. A pure rule in `app/src/shared/approval-preview.ts` decides whether main keeps it. The three approval cards render it with one shared component. The audit log, activity items and store keep only the length (`security.md` rule 8).

## Architecture

```
type_text(text)  --(ghost-hands)-->  action.request { id, action: {kind:'type', textLength, hasNewline, ...}, preview: text }
                                          |
                                  parseInbound (strict)
                                          |
                           Controller.onRequest: evaluate(action) -> verdict
                                          |
              approvalPreview(action, verdict, preview)  -> string | null   (pure, shared)
                                          |
                  s.approvals.request(id, action, reason, preview)   (memory only)
                                          |
                  SessionView.approval = { id, action, reason, expiresAt, preview? }
```

The `ActivityItem` is built from `msg.action` only. `preview` is never copied to it, to `task.requests`, to `dispatch`, or to `store.saveAction`.

## Components and Interfaces

### Protocol (`app/src/shared/protocol.ts`)

- `InboundMessage` `action.request` gains `preview: string | null`. It lives beside `action`, so `Action` (which is stored) stays text-free.
- `parseInbound`: `preview` is optional. If present it must be a string of 1 to `MAX_PREVIEW_CHARS` (2000) characters, and the action kind must be `type`; otherwise the whole message is rejected. A preview whose length differs from `textLength` is dropped to `null`, not rejected, so a ghost-hands that counts differently cannot break typing.
- `MAX_LINE_BYTES` is 64 KiB. 2000 characters of JSON-escaped text (worst case 6 bytes each) is 12 KB, so it fits.

### Pure rule (`app/src/shared/approval-preview.ts`, new)

```ts
export function approvalPreview(action: Action, verdict: Verdict, preview: string | null): string | null
```

Returns `preview` only when all hold: the action is `type`; `verdict.decision === 'ask'`; `action.target?.secure !== true`; `action.target?.terminal !== true`; the preview length equals `action.textLength`. Otherwise `null`. Pure, no side effects.

Also exports `PREVIEW_LIMITS = { chars: 280, lines: 8 }` and `truncatePreview(text)` returning `{ shown, truncated }`, used by all three cards so the rule exists once.

### Main process

- `approvals.ts`: `request(id, action, reason, preview = null)` stores `preview` on `Pending`; `ApprovalRequest` (in `shared/ipc.ts`) gets `preview?: string`. `finish` deletes the entry, which drops the text.
- `controller.ts` `onRequest`: pass `approvalPreview(msg.action, verdict, msg.preview)` to `approvals.request`. Nothing else reads `msg.preview`.
- `bridge-server.ts`: unchanged apart from the type; it must not log a message body. A test asserts no `console.*` call receives the message (see Testing).

### ghost-hands

- `Bridge.request(action, preview=None)` adds `"preview": preview` to the message only when not `None`.
- `Actuator._decide(action, preview=None)` passes it through.
- `type_text`: after the secure-field refusal and before `_decide`, pass `text`. Only `type_text` passes a preview.
- `FakeBridge` records `previews` so tests can assert.

### Renderer

A shared component `ApprovalPreview` in `renderer/shared/ApprovalPreview.tsx`:
- Props: `{ text: string; compact?: boolean }`. Renders `<pre>` with `aria-label="Text to be typed"`, uses `truncatePreview`, "Show all" / "Show less" toggle, and a line "N characters".
- Used by `ApprovalCard`, `ApprovalBubble` (compact, max height with scroll) and `QuickApproval` (compact).
- Text is a React text child, so it is escaped by React.
- Styles: `.approval__preview` in the shared stylesheet; monospace; `white-space: pre-wrap`; `overflow-wrap: anywhere`.

### Decision D40 (HLD)

"Typed text is shown on approval cards. Before: the text never left ghost-hands, and approval cards said 'Type N characters'. Now: ghost-hands sends the text in a `preview` field of the `type` request; main keeps it only when the verdict is ask and the target is not secure or a terminal, only in the pending approval; it is never stored or logged; the audit log keeps the length (rule 8). Why: approving what you cannot see is the weakest moment. Two-way."

## Data Models

```ts
// action.request (inbound), type requests only
{ preview?: string }   // 1..MAX_PREVIEW_CHARS (2000); dropped if length != textLength

// ApprovalRequest (shared/ipc.ts)
{ preview?: string }   // memory only, removed when the approval finishes

export const PREVIEW_LIMITS = { chars: 280, lines: 8 }
```
`Action` itself stays text-free, so anything stored from it carries no typed text.

## Error Handling

- A `preview` that is not a string, is too long, or is attached to a non-`type` request rejects the whole message.
- A `preview` whose length differs from `textLength` is dropped to `null`; typing is not blocked.
- A secure or terminal target, or a verdict that is not `ask`, yields `null` from `approvalPreview`, so the card shows only the length.
- `bridge-server.ts` never logs a message body.

## Testing Strategy

- Property (fast-check, `approval-preview.test.ts`): for any action, verdict and text, the result is `null` unless the action is `type`, the verdict is ask, the target is neither secure nor terminal, and the lengths match; when non-null it equals the text.
- Property (fast-check, `protocol.test.ts`): a `preview` on a non-`type` request, over-long, or non-string is rejected whole; the parsed `action` never has a `text` or `preview` key.
- Property (fast-check, `approvals.test.ts`): after `request` with a preview and any outcome (approved, declined, expired, cancelled), nothing the Approvals object exposes still holds the text.
- Controller-level test (`approval-preview-store.test.ts`): drive `onRequest`-equivalent wiring with a real in-memory `Store` and a unique sentinel text; after the approval resolves, `JSON.stringify` of `store` rows, `activity`, and captured console output contains no sentinel. If `Controller` cannot be built without Electron, extract the item-building step into a pure function and test that instead (note this in the task).
- Python: `type_text` sends `preview == text`; a secure focus sends no request at all; other tools send no preview.
- Renderer: `truncatePreview` property test (never longer than the limit plus the ellipsis; `truncated` false iff the text fits).

## Out of Scope

- Storing or logging preview text anywhere.
- Previews for actions other than `type` (see `task-notes` for `save`).
- Editing the text from the card.
