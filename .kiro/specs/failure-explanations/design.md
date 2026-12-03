# Design: failure-explanations

## 4.1 (done): the screen-permission offer never appeared

**Bug:** `screenOfferInstruction()` was injected whenever `!screenAllowed()` (any helper), but `endTask` only turned the marker into `offerRemote: true` when `s.record.lookOnly === true`. A normal helper (Remote control on) missing Screen Recording got the marker injected, then stripped with no button.

**Fix:**
- `Task.screenMissing` (new, `session.ts`): set at task start from `!screenAllowed()` in `startTask`.
- `endTask` extraction now fires on `s.record.lookOnly === true || task.screenMissing === true`.
- The renderer already picks the label from the live permission snapshot (`offerLabel(session.lookOnly, missingPermissions(snap) > 0)` in `Chat.tsx`), so "Let Klip see your screen and do it" shows for the screen-missing case with no extra plumbing.
- The marker is stripped at every display/speech surface: `plainText()` in `overlay/narration.ts` (covers the bubble and the voice path, which both go through `narration()`), and the quick-bar reply via `extractRemoteOffer()`. The chat already stripped it.

**Tests:** `controller.test.ts` "the screen-permission offer (4.1)": a non-look-only helper with `screenRecording:false` ending with the marker → `offerRemote:true`, marker gone; with the screen allowed, a stray marker is not turned into an offer. `narration.test.ts` / existing `remote-offer.test.ts` cover the stripping.

## 4.2-4.5 (follow-up)

- 4.2: a `permission.missing` bridge message → `refreshPermissions()` + a Fix-it system message (reusing `enableRemoteAndContinue`); re-probe on `powerMonitor` resume/unlock and app focus.
- 4.3: `shared/failure.ts` pure `classifyFailure(agent, raw)`; call it from `endTask` instead of hand-building the message; `.jsonl` fixtures per kind under `__fixtures__/backends/` (including the stale-resume line from the audit's Appendix B). Stale session auto-recovers with one fresh retry.
- 4.4: add "Stop and try again" to `IdleWatch`; end as `crash` when the process exited with no end event.
- 4.5: disabled-MCP-connection line in the brief + `[[needs-connection:<name>]]`; Calendar/Microphone denied → "Open Settings"; CLI not installed/signed out → Sign in / Install buttons from 4.3.
