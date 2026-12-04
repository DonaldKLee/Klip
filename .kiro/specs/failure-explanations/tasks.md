# Tasks: failure-explanations

- [x] 1. (4.1) Make the screen-permission offer appear.
  - [x] 1.1 Add `Task.screenMissing`; set it in `startTask`.
  - [x] 1.2 `endTask` extracts the offer when look-only OR screen was missing.
  - [x] 1.3 Strip the marker in `narration.plainText` (bubble + voice) and the quick-bar reply.
  - [x] 1.4 Tests: controller 4.1 cases.
- [ ] 2. (4.2) Notice mid-session permission loss: bridge `permission.missing` → Fix-it card; re-probe on resume/unlock/focus.
- [x] 3. (4.3) `shared/failure.ts classifyFailure()` + per-kind fixtures (incl. the Appendix B stale-resume line); used in `endTask` to replace the hand-built "The agent stopped: <raw>". Stale-session auto-recovery retry wiring is the remaining piece of 4.3.
- [x] 3a. (audit #2 B4) Wire the classifier into `endTask`: pass `ev.errors` through (new `errors` on the end step / `onEnd`), auto-recover a stale session (reset, drop resume, re-run once, guarded by `task.staleRetried`), and show a retry button for retryable kinds. Tests: stale-session re-runs once and says "fresh conversation"; a normal error does not.
- [x] 3b. (audit #2 B4.1) Match CLI auth/offline strings only in the diagnostic channel (stderr/stop/errors), never agent prose; negative tests for "401 Unauthorized" and "authentication" in a message.
- [x] 3c. (audit #2 B4.3) Drop the duplicated crash sentence (the classifier no longer appends "may have done part of this"; endTask still does).
- [x] 4. (4.4) Idle watchdog now posts a retry notice with a "Stop and try again" button: retryLast stops a running task and re-sends the same message once (pendingRetry, consumed in endTask). The button shows during a running task and reads "Stop and try again". (Silent-process-exit -> crash detection remains a smaller follow-up.)
- [ ] 5. (4.5) One-click asks for disabled MCP connection, Calendar, Microphone; Sign in / Install buttons. (B4.5 refinement: thread each backend's real `stderrTail` into `onEnd` so the classifier sees it directly; today the crash `message` already carries it.)

## Done when (task 1)

A non-look-only helper missing Screen Recording that ends with the marker shows the "Let Klip see your screen and do it" button, and no surface shows the raw marker.
