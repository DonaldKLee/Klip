# Tasks: screen-context-rule

- [x] 1. (Layer 1) `shared/screen-context.ts` with `screenContext`, `ScreenIntent`, `QUIET_RESETS_MS`.
  - [x] 1.1 Property + table tests (`screen-context.test.ts`): Appendix A should-look with intent, must-not-look controls, chat-context and attachment cases, properties.
- [x] 2. (Layer 4) Replace the "just answer them" line in `types.ts`; add rule 6a to ghost-hands `INSTRUCTIONS`.
- [x] 3. (HLD) D91 in `docs/02-high-level-design.md`.
- [ ] 4. (refactor) Make `asksAboutScreen` and `routeRequest` delegate to `screenContext` (behaviour-equivalent; updates their existing tests).
- [ ] 5. (Layer 2) ghost-hands `--snapshot-text`; controller prefetch + `<screen>` wrap + per-intent instruction; `task.screenFirst`.
- [ ] 6. (Layer 3) `screen.observed` count; one hidden retry on a miss; `screen_rule_miss` log.
- [ ] 7. (privacy) Settings toggle (default on) gating the prefetch; off for Local-blocked; first-run disclosure line.
- [ ] 8. (delivery) System-prompt every turn (Claude/Codex/Kiro) + launch-args tests.
- [ ] 9. (eval) `npm run screen:eval` on a real Mac, ≥95% per agent.

## Done when (1-3)

The Appendix A table passes as a test, and the brief + ghost-hands instructions tell the agent to look when the message is vague.
