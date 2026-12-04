# Tasks: screen-context-rule

- [x] 1. (Layer 1) `shared/screen-context.ts` with `screenContext`, `ScreenIntent`, `QUIET_RESETS_MS`.
  - [x] 1.1 Property + table tests (`screen-context.test.ts`): Appendix A should-look with intent, must-not-look controls, chat-context and attachment cases, properties.
- [x] 2. (Layer 4) Replace the "just answer them" line in `types.ts`; add rule 6a to ghost-hands `INSTRUCTIONS`.
- [x] 3. (HLD) D91 in `docs/02-high-level-design.md`.
- [x] 3d. (audit #2 B5) Fix a Layer-1 over-trigger: "how do I <general thing>" (make pancakes, center a div, tie a tie) no longer counts as needing the screen — only a deictic ("how do I fix this"), a navigation verb ("get to settings", "change the font"), or a bare "how do I" does. Added general-how-to controls to the test.
- [x] 3e. (audit #2 B5) Brief + ghost-hands: "When several things are on screen, assume the frontmost window unless the message says otherwise; don't ask which one." (The model had asked between two visible subjects.)
- [ ] 4. (refactor) Make `asksAboutScreen` / `routeRequest` delegate to `screenContext`. NOT behaviour-equivalent today: the three encode different (intentional) coverage (e.g. "what did I do wrong", "what should I click next" look via `asksAboutScreen` but not `screenContext`; "send this to Sam" is a task but has a deictic). Reconcile the coverage first, then delegate, with the Layer-2 prefetch and the privacy toggle, so the quick bar isn't regressed.
- [x] 5. (Layer 2) ghost-hands `--snapshot-text` (read-only front-window text; redacts secure fields, excludes Klip pids, refuses a blocked front app, 2 s timeout); `snapshotText()` in `ghost-hands.ts`; controller `startWithScreen` prefetch + `withScreenContext` `<screen>` wrap + per-intent instruction; `task.screenFirst = { intent, prefetched }`. Settings toggle "Look at my screen when I don't say what I mean" (default on, `lookWhenVague`) + IPC + first-run disclosure line. Tests: 6 ghost-hands snapshot tests, `withScreenContext`/`intentInstruction` unit tests, controller prefetch on/off tests.
- [ ] 6. (Layer 3) `screen.observed` count; one hidden retry on a miss; `screen_rule_miss` log.
- [ ] 7. (privacy) Settings toggle (default on) gating the prefetch; off for Local-blocked; first-run disclosure line.
- [ ] 8. (delivery) System-prompt every turn (Claude/Codex/Kiro) + launch-args tests.
- [ ] 9. (eval) `npm run screen:eval` on a real Mac, ≥95% per agent.

## Done when (1-3)

The Appendix A table passes as a test, and the brief + ghost-hands instructions tell the agent to look when the message is vague.
