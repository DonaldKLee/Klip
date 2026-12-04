# Tasks: Hey Klip live capture

Status reflects the shipped code (uncommitted in the working tree, per C1).

- [x] 1. (R1) `shared/hey-klip.ts`: add the `hearing` phase and optional `heard` to `HeyView`; add pure `heyBadgeShows(phase)` and `heardTail(heard, max)`. fast-check + example tests.
- [x] 2. (R1, R2, R3) `main/hey-klip.ts`: `onPartial` reacts to live partials — in `waiting`/`hearing` run `parseWake` and publish `heard = rest` on a match (ignore and never publish a non-match); in `asking` publish the whole partial. `handle(final)` still dispatches from the final; a bare wake still says "Yes?"; a final that disagrees with the partial goes back to waiting and sends nothing.
- [x] 3. (R3) `cancelRequest()` (Stop on the pill) and `dropRequest()` (preempt / mic loss) clear `heard` and return to waiting; wired from the controller `hushVoice` IPC.
- [x] 4. (R3) `Overlay.tsx`: the pill renders only when `heyBadgeShows`, shows `heardTail(heard)` and a Stop button, replacing the old always-visible "Listening for Hey Klip" / "Turn off" badge. `VoicePage.tsx` copy updated (shows words only after the phrase).
- [x] 5. (R4, R5) No bridge/policy/protocol/ghost-hands change; dispatch still through `sendPrompt`; nothing before the phrase is shown, kept or logged.
- [x] 6. Docs in sync: `docs/19-hey-klip.md` (§1, §2, §3.4, §4, §5) and HLD decision **D92**.
- [ ] 7. Verify on a real Mac with a microphone (R-done): live words appear while speaking, no "Yes?" when words follow the phrase, Stop drops the request, a "clip" sentence shows nothing. Needs hardware.

## Done when

The pill appears only once the phrase is heard and shows the live post-phrase words with a Stop; dispatch still uses the final; typecheck and all tests (incl. `docs-facts.test.ts`) pass. Live-mic checks (task 7) need the user's Mac.
