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
  Hey->>View: phase=hearing, heard="how do"
  Mic->>Hey: partial "hey klip how do i solve this"
  Hey->>View: heard="how do i solve this"
  Mic->>Hey: final "hey klip how do i solve this"
  Hey->>Hey: dispatch(rest of final)
  Hey->>View: phase=sending, heard=""
```

## Components

### `shared/hey-klip.ts` (pure, tested)

**As built:** the new phase is named `'hearing'` (not `capturing`), and the preview reuses `parseWake` inline rather than a `wakePreview` wrapper; two small pure helpers carry the display logic instead.

- `HeyPhase` gains `'hearing'`: the phrase was heard and the request is streaming in.
- `HeyView` gains optional `heard?: string` — the live text after the phrase, set only in `hearing`/`asking`/`sending`. Omitted otherwise.
- `heyBadgeShows(phase)` — whether the pill shows at all: true only for `hearing`/`asking`/`sending`, so nothing shows while merely waiting for the phrase.
- `heardTail(heard, max=60)` — the newest words of a long request, so the one-line pill tracks what is being said now rather than the start.

Why not show raw partials: `parseWake` drops everything before the phrase and returns only the remainder, so what the pill shows (post-phrase only) cannot leak pre-phrase speech. Dispatch still reads the final (R2.3).

### `main/hey-klip.ts`

- `onDictation`: an `idle` state in `asking` or `hearing` goes `backToWaiting`; otherwise a non-empty `e.text` partial goes to `onPartial`.
- `onPartial(text)`:
  - In `waiting` or `hearing`: run `parseWake`; if it woke, move to `hearing` and publish `heard = rest`. A partial that does not wake is ignored and never published.
  - In `asking`: the whole partial is the request (no phrase), so publish `heard = text`.
- `handle(final)`: unchanged in result. A `final` that woke with `rest` dispatches that `rest`; a bare wake still calls `ask()` ("Yes?"); a final that does **not** wake while in `hearing` (the partial was a mishearing) goes `backToWaiting` and sends nothing. `heard` is cleared on dispatch, `ask`, `backToWaiting` and `dropRequest`.
- `cancelRequest()`: the user pressed **Stop** on the pill while `hearing` or `asking` — cancel the listen, hush, and go back to waiting. Wired from the controller's `hushVoice` IPC.
- `preempted()`/microphone loss while `hearing` or `asking`: `dropRequest()` → back to `waiting`, `heard=''`, nothing kept.
- `view()` adds `heard` only in `hearing`/`asking`/`sending`.
- Guard: entering `hearing` must not start a second listen; it is the same listen.

### `main/voice.ts` and IPC

- `voice.ts` builds the `hey` view; pass `heard` through. No protocol change (IPC is internal snapshot, not the bridge protocol).

### `renderer/overlay/Overlay.tsx`

- The pill renders only when `heyBadgeShows(phase)`. It shows "Listening…" (or "Got it" while `sending`), `heardTail(heard)` on a second line, a pulse ring while not sending, and a **Stop** button (→ `hushVoice` → `cancelRequest`) while not sending. The old always-visible "Listening for Hey Klip" / "Turn off" badge is gone.

## Data and messages

No bridge protocol change. `HeyView.heard` is a snapshot field, like `VoiceView.heard`. Capped to `MAX_SPOKEN_REQUEST` by `parseWake`.

## Testing

- `heyBadgeShows`: false for `off`/`waiting`, true for `hearing`/`asking`/`sending`. `heardTail`: short text unchanged, a long request shows its tail with a leading ellipsis. (examples + fast-check.)
- Existing `hey-klip` fake-based tests extended: a partial that wakes moves the phase to `hearing` and sets `heard`, updating as more partials arrive; a non-waking partial changes nothing and is never shown; the `final` still dispatches the same request; a final that disagrees with the partial hides the words and sends nothing; a bare wake still says "Yes?"; **Stop** (`cancelRequest`) drops the request and keeps listening for the phrase.
- `docs-facts.test.ts` and the rest stay green.
- Manual (needs a microphone): "Hey Klip, how do I solve this?" shows the words live and glances without a "Yes?"; "Hey Klip" alone still says "Yes?"; a sentence with "clip" shows nothing.

## Security

- Only the post-phrase remainder is ever shown; pre-phrase and non-waking speech are dropped (docs/19 rules 3, 9). Badge text is display only, never stored.
- Dispatch uses the final transcript, same `sendPrompt` doors, policy engine, approvals and limits (rules 1–3). No input path added.
- `policy.ts`, `protocol.ts`, `bridge-server.ts`, `ghost-hands/` untouched.
- Decision recorded: **D92** in `docs/02-high-level-design.md` — Hey Klip reacts to live partials and captures the request in one utterance; the pill appears only once the phrase is heard and shows only post-phrase text; dispatch still uses the final; Stop drops the request.
