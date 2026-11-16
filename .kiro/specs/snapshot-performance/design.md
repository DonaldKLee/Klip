# Design Document

## Overview

Measure, then three steps in order of cost-to-benefit:

1. **Throttle** streaming emits (small, high value).
2. **Project** the snapshot per window kind (medium, high value with several displays).
3. **Bound** the things that can grow (small).

A fourth step, sending only the changed session over per-session channels, is out of scope until the numbers say it is needed.

Facts from the code:

- `Controller.emit()` sets `emitQueued`, then on a microtask calls `snapshot()`, `windows.broadcast(CH.snapshot, snap)` and `menuBar.update(snap)`.
- `Windows.broadcast` sends the same payload to every overlay, the panel and the quick bar.
- `snapshot()` builds a `SessionView` per session (`Session.view`), which includes `messages` (up to 300), `activity`, `queued`, the ghost state, and more.
- `overlay/narration.ts` reads messages from the end back to the last user message. `Overlay.tsx` uses ghost state, `home`, `approval`, `messages` (narration only), `look`, `costume`, `hair`, `queued[0]` for the control pill, and `proactive` for the nudge, cue and focus caption. It never reads `activity`.
- The quick bar's `Feed` reads the watched session's `messages` filtered by a timestamp, `queued`, `approval`, and `ghost`.
- Streaming updates reach `emit()` through `addMessage` and the backend handlers `onAgentText`.

## Architecture

```mermaid
flowchart TD
    change["state change"] --> kind{"urgent?"}
    kind -- yes --> now["flush now"]
    kind -- "no (streaming)" --> thr["trailing throttle 60 ms"]
    thr --> now
    now --> build["snapshot() once"]
    build --> p1["project(overlay)"] --> o["each overlay"]
    build --> p2["project(quickbar)"] --> q["quick bar"]
    build --> p3["full"] --> p["panel"]
    build --> m["menu bar update"]
```

One `snapshot()` call per flush, then cheap projections.

## Components and Interfaces

### 1. Measurement

`app/src/main/debug-snapshot.ts`, loaded only when `!app.isPackaged && process.env.KIROGO_DEBUG_SNAPSHOT`:

```ts
export function measure(kind: WindowKind, snap: AppSnapshot, ms: number): void  // counts, JSON.stringify length, time
```

JSON length is the structured-clone proxy; Electron IPC uses structured clone, so the measure is approximate and the doc says so. It logs a table every 10 seconds. It reads no message text.

The three cases to record, in this file:

| Case | Snapshots/s | Bytes each (overlay / quick bar / panel) | `snapshot()` ms |
|---|---|---|---|
| Idle, 5 agents with 300 messages each | 0 (sends only on change) | n/a | n/a |
| Streaming reply, same five agents | about 16.5/s per window (the 60 ms throttle) | before: 35 KB / 102 KB / 398 KB. After: 10 KB / 8 KB / 9.5 KB | 0.1 |
| Mouse task (a click, four progress events and a result, repeated) | about 16/s per window | after: 10 KB / 7 KB / 9 KB | 0.1 |

Measured on Nov 15 and 16, 2026 with `app/src/main/snapshot-cost.test.ts`, which runs the real controller with a fake agent CLI, feeds it the bridge messages ghost-hands would send (no real mouse, no real screen), and measures the payload the real send builds for each kind of window (JSON length). Per second while streaming:

- **Panel:** 5,364 KB/s before, about 155 KB/s after. The changes were the panel projection (other agents keep their current turn only), chat tails (only a chat's changed end is sent) and leaving out unchanged parts (skills, proactive state and others).
- **Quick bar:** about 1,685 KB/s before, about 125 KB/s after. It now gets tails and unchanged parts the same way; it is one window, like the panel.
- **Overlay:** about 584 KB/s before, about 165 KB/s after. Most of its 35 KB was the "/" skill list, which it never reads; its projection now sends the skill switch only (`project-reads.test.ts` pins that). Overlays still get whole projections, because there is one per display and a shared tail base would make them refetch each other's.

The test fails if any window climbs past 1,000 KB/s while streaming, or past 18 sends a second. On the real Mac, `KIROGO_DEBUG_SNAPSHOT=1` prints the same numbers from the running app.

**Decision (task 0.3):** the projection was needed. Before it, the streaming case sent 398 KB to the panel 13 to 16 times a second, well over the 150 KB limit below.

If the streaming case is already under 20 snapshots per second and under 150 KB each, skip step 2 and ship only steps 1 and 3.

### 2. Throttle

```ts
private emit(urgent = false): void
```

`emit(true)` flushes at once (still coalesced to one per microtask). `emit()` (the default, used by every existing call) schedules a flush at most every 60 ms with a trailing call. Mark urgent in these places only: approval opened, approval resolved, abort, `task.ended`, nudge shown or closed, permissions changed, settings changed by the user, window show or hide. Everything else keeps the default.

A pure helper makes it testable:

```ts
// app/src/shared/throttle.ts
export function makeThrottle(ms: number, now: () => number, setTimer: (fn: () => void, ms: number) => unknown): { call(): void; flush(): void }
```

`Controller` owns one `Throttle` and passes `flush` as the emit function.

Why 60 ms and not a frame: streaming text at 16 ms would still send 60 snapshots a second; 60 ms is under 17 per second, and still reads as continuous.

### 3. Projection

`app/src/shared/project.ts` (pure, no DOM or Node):

```ts
export type WindowKind = 'overlay' | 'quickbar' | 'panel'
export function project(snap: AppSnapshot, kind: WindowKind): AppSnapshot
```

- `panel`: returns `snap` unchanged.
- `overlay`: for each session, `messages` becomes the messages from the last user message on, capped to the last 6; `activity` is `[]` (check that `SessionView` carries activity; if it does not, nothing to do); everything else is kept. `proactive.offRecord` (per-helper off-the-record messages) is replaced with `{}`, and `proactive.recent`, `learned` and `recipes` with `[]`, because the overlay reads none of them (verify by grep before shipping; a Vitest test imports the overlay's field list as a constant, see below).
- `quickbar`: sessions that are the selected one, hold the desktop, have an approval or run a task keep `messages`; the rest get `[]`. `recipes` and `learned` are emptied.

Windows must know their kind. `Windows.broadcast` becomes `broadcast(channel, make: (kind) => payload)` and the controller passes `(kind) => project(snap, kind)`. `getSnapshot` (the pull on window load) takes the kind from the sender's URL.

To keep projections honest, each renderer declares the fields it reads in a constant (`OVERLAY_READS`, `QUICKBAR_READS`) next to its code, and the test asserts that `project(snap, kind)` keeps all of those paths equal to the full snapshot's. A renderer that starts reading a new field fails the test until it adds the path, which is the point.

### 4. Bounds

- `this.jobs` in `controller.ts`: after each job ends, prune to the newest 50, finished ones first.
- Ledger: a test that 10,000 `recordOutcome` calls leave at most 500 entries (the code already slices to 500).
- Setup poll: the interval callback returns early and clears itself when `isReady()` and `screenAllowed()` and `Date.now() >= watchPermissionsUntil`; `recheckSetup`, `openPermissionSettings`, and the panel-shown event restart it. Keep one function `ensureSetupPoll()` that is idempotent.

## Data Models

No stored data. `WindowKind` is new in `shared/`. `AppSnapshot` keeps its shape in every projection, so renderers need no change.

## Error Handling

- A window whose kind cannot be told (unknown URL) gets the panel projection (the full snapshot), which is the safe choice.
- A throttle timer that fires after `dispose()` does nothing.
- If `project` throws, log a code and send the full snapshot.

## Testing Strategy

Property tests (fast-check, with a snapshot generator built from `INITIAL_GHOST` and random messages):

1. `project(s, 'panel')` deep-equals `s`.
2. `project(s, 'overlay')` keeps, for every session, `narration(messages)` equal to the full snapshot's narration.
3. The projection never mutates its input (freeze the input).
4. The projection is idempotent.
5. Throttle: for any sequence of calls with random gaps, the number of flushes is at most `ceil(duration / ms) + 1`, and the last call's state is flushed within `ms` of the last call.
6. `emit(true)` flushes in the same turn even with a pending throttle.

Example tests: field-read tests for the overlay and quick bar; `jobs` pruning; the ledger cap; the setup poll stops and restarts.

Manual: record the three cases before and after; watch a 300-message chat stream on two displays; check approval cards still appear at once.

## Out of Scope

- Per-session or patch-based snapshot channels.
- Changing what the panel renders or virtualizing the message list (a UI change, separate).
- Compressing IPC payloads.
