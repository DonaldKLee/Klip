# Requirements: Hey Klip starts capturing the moment it hears the phrase

## Introduction

"Hey Klip" (docs/19-hey-klip.md) today waits for a whole spoken utterance to end before it checks for the wake phrase, and a bare "Hey Klip" adds a spoken "Yes?" and a second listen. The speech helper already streams partial transcripts, but the loop ignores them, so the user waits and sees nothing on screen while they speak.

This change makes Hey Klip react the moment it recognizes the phrase in a live partial, capture the rest of the same utterance as the request without a second round trip, and show the live transcript (the part after the phrase) in the always-visible badge, so the user sees their words appear as they speak.

## Terminology

Use the project's terms: wake phrase, partial, final, dictation owner (`wake`), glance, study, Remote control, policy engine.

## Constraints

- C1. Do not commit. Leave changes in the working tree.
- C2. Do not touch `app/src/shared/protocol.ts`, `app/src/shared/policy.ts`, `app/src/main/bridge-server.ts` or `ghost-hands/**`.
- C3. Read `.kiro/steering/` first and follow it. Ask before adding a dependency. No new model, engine or network call.
- C4. The documented Hey Klip rules in `docs/19-hey-klip.md` section 3 stay true. A change to that flow is recorded as a decision in `docs/02-high-level-design.md`.
- C5. Keep `docs-facts.test.ts` and all tests passing. Pure logic goes in `shared/` with a test.

## Requirements

### R1. Detect the wake phrase from a live partial
1. WHEN a partial transcript begins with the wake phrase (per `parseWake`) THEN Hey Klip SHALL recognize it without waiting for the utterance to end.
2. WHEN a partial does not begin with the wake phrase THEN Hey Klip SHALL keep waiting and SHALL NOT surface or keep that text.

### R2. Capture the request in the same utterance, no second round trip
1. WHEN the wake phrase and more words arrive in one utterance ("Hey Klip, do X") THEN Hey Klip SHALL take the words after the phrase as the request from the same listen, with no spoken "Yes?" and no second listen.
2. WHEN only the wake phrase is heard and the utterance ends with nothing after it THEN Hey Klip SHALL fall back to the existing behavior: say "Yes?" and listen for the request.
3. The request that is dispatched SHALL be taken from the final transcript, not a partial, so a half-heard phrase never sends a half-heard request.

### R3. Show the live transcript in the badge
1. WHILE Hey Klip is capturing a request THEN the overlay badge SHALL show the live text spoken after the wake phrase, updating as partials arrive.
2. The badge SHALL only ever show text that follows a matched wake phrase. Text before a match, and text from an utterance that never matched, SHALL NOT be shown.
3. WHEN the request is sent THEN the badge SHALL stop showing the live text.

### R4. Nothing heard before the phrase is kept
1. Audio SHALL stay in memory (no change).
2. Only the request after the phrase SHALL be stored, as a normal chat message (docs/19 rule 9). Partials shown in the badge SHALL NOT be stored or logged.

### R5. No new power, same doors
1. A request SHALL still go through `sendPrompt`, the policy engine, approvals, limits and look-only rules unchanged (docs/19 rules 1–3).
2. This change SHALL NOT create any code path that synthesizes input or widens what voice can do. `policy.ts`, `protocol.ts`, `bridge-server.ts` and `ghost-hands/` SHALL be untouched.
3. Klip still SHALL NOT wake itself: listening pauses while Klip speaks (docs/19 rule 5), unchanged.

## Done means

- Typecheck and all tests pass, including `docs-facts.test.ts`.
- A pure helper (live wake preview) has a test; the loop's partial handling is covered by the existing fake-based tests.
- Each behavior checked in the running app where possible, with a list of what was verified and what could not be (a real microphone is needed).
- `docs/19-hey-klip.md` and a decision in `docs/02-high-level-design.md` updated.
- A summary of files changed, grouped by requirement.
