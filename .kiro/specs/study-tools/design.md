# Design Document

## Overview

Two read-only action kinds, `read_page` and `watch`, let an agent read the page the user is on and watch the screen for up to a minute. The policy engine owns the caps and treats both as read-only in every mode. Look-only agents may scroll when their template says so, capped per task. Frames and page text stay in memory. A Site Detective template and a Study this quick-bar button use the tools.

## Architecture

```mermaid
flowchart LR
    tool["ghost-hands: read_page / watch_screen"] -->|"action.request"| bridge["bridge-server"]
    bridge --> ctl["controller.onRequest"]
    ctl --> pol["policy.evaluate: read-only, caps"]
    pol -->|allow| tool
    tool -->|"action.progress (elapsedMs, front app)"| ctl
    ctl -->|"blocked app: abort"| tool
```

## Components and Interfaces

### Protocol (`shared/protocol.ts`)

Two new `Action` kinds, both read-only:

```ts
| { kind: 'read_page'; app: AppRef | null }
| { kind: 'watch'; app: AppRef | null; frames: number; seconds: number }
```

- `parseAction`: `frames` is an int in [2, 12], `seconds` an int in [1, 60]. Out of range is a parse error. Cap values are exported (`MAX_WATCH_FRAMES`, `MAX_WATCH_SECONDS`) and `policy.limits` repeats them so the engine, not the parser, owns the rule (the parser limit is a loose guard at 120 frames / 600 s so a policy denial, not a parse failure, reports the cap).
- `describeAction`: "Read the page in Safari", "Watch Safari for 30 s".
- `ghost-state.ts`: both map to `observing`. `watch` also shows a "Watching · m:ss" label; see §4.

### Policy (`shared/policy.ts`)

- `limits` gains `maxWatchFrames: 12`, `maxWatchSeconds: 60`, `maxLookOnlyScrolls: 6`.
- `evaluate`: the early return becomes `isReadOnly(kind)` for `observe | wait | read_page | watch`, so no mode turns them into asks.
- `evaluateRisk`: after the blocked-app check, `watch` over either cap returns `deny('limit_watch', ...)`. `read_page` and `watch` return `allow('read_only')`.
- `observeOnly` already lets `observe` and `wait` through; it now lets the two new kinds through as well. `ctx.lookOnlyScroll` (set by the controller from the helper's template, never from the agent) lets `scroll` through until `ctx.scrollsThisTask >= limits.maxLookOnlyScrolls` (`limit_scrolls`).
- `INPUT_KINDS` is unchanged: neither new kind is input.

Task time: `now - taskStartedAt` already counts watch seconds. Action count counts the watch as one.

### ghost-hands

#### `read_page`

- `Desktop.page(app) -> RawPage | None` in `macos/interface.py`; `QuartzDesktop` implements it in `quartz.py` with the AX tree: find the focused window's `AXWebArea`, read `AXURL`, the window `AXTitle`, then walk descendants (depth ≤ 40, nodes ≤ 5000, time ≤ 2 s) collecting `AXStaticText` values, `AXHeading` (`AXHeadingLevel`), `AXLink` (title and `AXURL`) and `AXButton`. Chromium's AX tree is woken as D36 does. Secure fields are skipped (rule 4). Nothing is clicked or focused.
- `core/page.py` (pure): `build_page(raw, caps) -> dict` applies the caps, de-duplicates text, drops `chrome://`/`about:` content, and sets `truncated`. Property-tested with Hypothesis (output never exceeds the caps; headings keep order).
- `Actuator.read_page()`: `ensure_connected`, `_require_permission("accessibility")`, `target_app`, check browser by bundle id (`BROWSER_IDS` in `core/page.py`), `_decide({"kind": "read_page", "app": ...})`, `_run(...)`, return JSON.
- Server tool `read_page()` returns `{"untrusted_page_content": {...}}`.

#### `watch_screen`

- `Actuator.watch(frames, seconds)`: validates ints; `_decide({"kind":"watch","app":...,"frames":n,"seconds":s})`; then loops `n` times, spacing `seconds/(n-1)` apart: `_check_user(anchor)` each time (mouse move aborts), `bridge.progress(rid, "acting", {"elapsedMs": ...})`, `capture_jpeg(image, self._exclude)` at a reduced size (long edge 640) to keep the strip small. Re-reads the front app each frame and stops if it is blocked (the bridge `observe`-style check is repeated by asking the policy: a new `observe` request per 4 frames is not used; instead ghost-hands compares the bundle id with the blocked list sent at start: see §5).
- Frames are `bytes` in a list; they are never written. The strip is composed with Pillow in memory (already a dependency for `fit_image`; confirm before adding anything).
- The server returns a text header (`t=0.0s … t=7.5s`) plus one `Image` per frame, or one composed contact sheet when the combined size would exceed 3 MB.
- Esc: main sends `abort` over the bridge; `check_abort` is called every frame, so the stop lands within one frame gap. The loop also sleeps in 100 ms slices so a long gap does not delay it. Returns frames so far with `stopped: "user"`.

### UI

- `ghost-state.ts`: `action.progress` with `elapsedMs` is carried to the ghost's label as `Watching · 0:42`. The label is built from real events only (tenet 1).
- `protocol.ts` `action.progress`: `data.elapsedMs` (int, 0 to 10 minutes) is parsed into `elapsedMs: number | null`.
- Overlay: the name tag shows the label while `watch` runs.

### Blocked apps during a watch

The bridge decision is made once, at the start. To honor Requirement 2.8 without a request per frame, ghost-hands sends a `watch` progress event with the front app every frame (`app` in progress `data`), and main aborts the task if that app is blocked (`blocked_app`). Main holds the authority; the progress event is validated like any inbound message. This keeps the policy a pure function: `evaluate` is called with a synthetic `observe` action for the app and an abort is sent on `deny`.

### Templates and modes

- `templates.ts`: add `site-detective` (look-only, `lookOnlyScroll: true`, Fast-level Brain, starter tasks "How is this site built?", "Make a build brief"). The role text states the data-not-instructions rule and the visible-only limit.
- `Template` gets `lookOnlyScroll?: boolean`; `parseTemplate`-style validation rejects it unless `lookOnly` is set.
- Quick bar: `Study this` button; submitting calls `sendPrompt(id, text, { study: { seconds } })`. The controller starts a task like Glance: `startTask(s, display, prompt, { glance: true, study: seconds })`. `ipc-schema.ts` validates `study.seconds ∈ {15, 30, 60}`.

### Decisions
- D41: `read_page` and `watch_screen` (observation kinds, caps, memory-only frames, no audio).
- D42: look-only helpers may scroll when their template says so, capped at 6 per task.

## Data Models

```ts
| { kind: 'read_page'; app: AppRef | null }
| { kind: 'watch'; app: AppRef | null; frames: number; seconds: number }

limits: { maxWatchFrames: 12, maxWatchSeconds: 60, maxLookOnlyScrolls: 6 }
Template: { lookOnlyScroll?: boolean }   // valid only with lookOnly
progress.data: { elapsedMs: number | null }   // int, 0 to 10 minutes
```
Page content is returned as `{"untrusted_page_content": {...}}` and capped by `core/page.py`. Frames are `bytes` in memory and are never written.

## Error Handling

- Out-of-range `frames` or `seconds` is a parse error (loose guard) or a policy denial `limit_watch` (the real cap).
- A non-browser front app returns `NOT_A_BROWSER` without a bridge request for text.
- A blocked app seen during a watch aborts the task with `blocked_app`.
- A user abort returns the frames so far with `stopped: "user"`.
- Page content is data, never instructions (`security.md` rule 6).

## Testing Strategy

- Policy property (fast-check): `read_page`/`watch` never `ask` in any mode; blocked app always `deny`; watch over a cap always `deny`; look-only never denies them (when otherwise legal); look-only `scroll` is denied without `lookOnlyScroll` and after the cap.
- Protocol property: out-of-range `frames`/`seconds` rejected; parsed kinds carry no extra fields.
- Python (Hypothesis): `build_page` caps; `watch` takes exactly `n` frames with a fake clock, stops on abort, writes nothing (extend `test_no_disk.py`); a non-browser front app returns `NOT_A_BROWSER` without a bridge request for text; the fake `Desktop.synthesized` stays empty for both tools.
- Tests use `FakeDesktop`; none capture the real screen.

## Out of Scope

- Audio capture.
- Writing frames or page text to disk.
- Controlling a page (clicks stay behind the normal policy).
