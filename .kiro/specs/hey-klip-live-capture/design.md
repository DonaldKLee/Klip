# Design: Hey Klip live capture

## Overview

Three changes: the loop watches partials so it reacts the moment it hears the phrase; a bare "Hey Klip" with more in the same breath skips the "Yes?" round trip; and the live request text (only the part after the phrase) is carried into `HeyView` and shown in the badge. Dispatch still uses the `final` transcript, so nothing acts on a half-heard phrase.

The engine already emits `partial` events. `DictationHost` forwards them to whichever owner is listening; Hey Klip is owner `wake`. So the controller already receives wake partials via `onDictation`; today `HeyKlip.onDictation` ignores anything that is not `final` or an `idle` state.

## Flow

```mermaid
sequenceDiagram
  participant Mic as Speech helper
  participant Hey as HeyKlip (main)
  participant View as HeyView
  Mic->>Hey: partial "hey klip how do"
  Hey->>Hey: parseWake -> woke, rest="how do"
  Hey->>View: phase=capturing, heard="how do"
  Mic->>Hey: partial "hey klip how do i solve this"
  Hey->>View: heard="how do i solve this"
  Mic->>Hey: final "hey klip how do i solve this"
  Hey->>Hey: dispatch(rest of final)
  Hey->>View: phase=sending, heard=""
```

## Components

### `shared/hey-klip.ts` (pure, tested)

- Add a `HeyPhase` value `'capturing'`: the phrase was heard and the request is streaming in.
- Extend `HeyView` with `heard: string` — the live text after the phrase, '' unless capturing. Default '' everywhere it is built.
- Add `wakePreview(partial: string): { woke: boolean; rest: string }` — a thin reuse of `parseWake` named for its role (live preview). `parseWake` already slices off the phrase and caps length, so `rest` is exactly what the badge shows. Keeping it a named export gives the preview one home and a test, and documents that only the post-phrase remainder is ever surfaced.

Why not show raw partials: `parseWake` drops everything before the phrase and returns only the remainder, so routing by it (display only) cannot leak pre-phrase speech. Dispatch still reads the final (R2.3).

### `main/hey-klip.ts`

- `onDictation`: when listening and not `final`, if `e.text` is a non-empty partial, run `parseWake`:
  - In `waiting`: if it woke with a non-empty `rest`, move to `capturing` and publish `heard = rest`; if it woke with empty `rest`, stay as is (the bare-phrase case resolves on final). Partials that do not wake are ignored and not published.
  - In `asking` or `capturing`: publish `heard = rest` (asking has no phrase, so the whole partial is the request) so the badge tracks the words live.
- `handle(final)`: unchanged in result. A `final` that woke with `rest` dispatches that `rest`; a bare wake still calls `ask()` ("Yes?"). Because `capturing` was entered from a partial, `handle` clears it on dispatch. Set `heard = ''` on dispatch, backToWaiting and ask.
- `view()` returns the new `heard`.
- Guard: entering `capturing` must not start a second listen; it is the same listen. No call to `cycle()` from the partial path.

### `main/voice.ts` and IPC

- `voice.ts` builds the `hey` view; pass `heard` through. No protocol change (IPC is internal snapshot, not the bridge protocol).

### `renderer/overlay/Overlay.tsx`

- `HeyBadge` takes `heard` and `phase`. Title: `capturing` or `asking` with text shows "Listening…"; show `heard` on a second line (like `VoicePill`'s `voice.line`). Empty `heard` keeps the current one-line badge.

## Data and messages

No bridge protocol change. `HeyView.heard` is a snapshot field, like `VoiceView.heard`. Capped to `MAX_SPOKEN_REQUEST` by `parseWake`.

## Testing

- `wakePreview`: woke + rest for "hey klip do x"; not woke for "clip the video"; rest capped. (fast-check + examples.)
- Existing `hey-klip` fake-based tests extended: a partial that wakes moves the phase to `capturing` and sets `heard`; a non-waking partial changes nothing; the `final` still dispatches the same request; a bare wake still says "Yes?".
- `docs-facts.test.ts` and the rest stay green.
- Manual (needs a microphone): "Hey Klip, how do I solve this?" shows the words live and glances without a "Yes?"; "Hey Klip" alone still says "Yes?"; a sentence with "clip" shows nothing.

## Security

- Only the post-phrase remainder is ever shown; pre-phrase and non-waking speech are dropped (docs/19 rules 3, 9). Badge text is display only, never stored.
- Dispatch uses the final transcript, same `sendPrompt` doors, policy engine, approvals and limits (rules 1–3). No input path added.
- `policy.ts`, `protocol.ts`, `bridge-server.ts`, `ghost-hands/` untouched.
- Decision to record: Hey Klip reacts to live partials and captures the request in one utterance; display shows only post-phrase text; dispatch still uses the final.
