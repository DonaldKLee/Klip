# Tasks: failure-explanations

- [x] 1. (4.1) Make the screen-permission offer appear.
  - [x] 1.1 Add `Task.screenMissing`; set it in `startTask`.
  - [x] 1.2 `endTask` extracts the offer when look-only OR screen was missing.
  - [x] 1.3 Strip the marker in `narration.plainText` (bubble + voice) and the quick-bar reply.
  - [x] 1.4 Tests: controller 4.1 cases.
- [ ] 2. (4.2) Notice mid-session permission loss: bridge `permission.missing` → Fix-it card; re-probe on resume/unlock/focus.
- [x] 3. (4.3) `shared/failure.ts classifyFailure()` + per-kind fixtures (incl. the Appendix B stale-resume line); used in `endTask` to replace the hand-built "The agent stopped: <raw>". Stale-session auto-recovery retry wiring is the remaining piece of 4.3.
- [ ] 4. (4.4) Idle watchdog "Stop and try again"; end as `crash` on silent process exit.
- [ ] 5. (4.5) One-click asks for every missing-access case (disabled MCP connection, Calendar, Microphone, CLI missing/signed out).

## Done when (task 1)

A non-look-only helper missing Screen Recording that ends with the marker shows the "Let Klip see your screen and do it" button, and no surface shows the raw marker.
