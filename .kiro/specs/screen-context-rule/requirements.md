# Requirements: screen-context-rule

Source: `docs/27-reliability-audit.md` section 3. HLD decision: D91.

## The rule (3.1)

When the user sends a message and Klip has no other context for it, Klip looks at the screen first and uses what it sees as the context, then picks the most helpful answer form: explain, show (mark the screen), reply (draft text), or act (a task). "No other context" = no attachments; no URL/path/filename; the message doesn't name its subject (deictic/vague, bare "help", a pronoun-only short message, or "how do I…" with no app/object named); and the chat has no earlier turn with the subject (new chat, first quick-bar message, or first message after ≥ 10 min quiet). Not "no context": general knowledge, self-contained tasks, anything with attachments.

## Requirements

1. (Layer 1, done) A pure `shared/screen-context.ts` `screenContext()` returns `{ look, intent, reason }`, property tested, covering the Appendix A table. One source of truth that `asksAboutScreen` and `routeRequest` can call.
2. (Layer 4, done) The brief (`types.ts`) and ghost-hands `INSTRUCTIONS` tell the agent to look when the message is vague, replacing "many requests need no desktop, just answer them".
3. (HLD, done) D91 records the rule and the privacy change.
4. (Layer 2, follow-up) The controller applies `screenContext` on every entry point and, when `look` and the screen is allowed, deterministically prefetches on-screen text via a new ghost-hands `--snapshot-text` mode, wrapped as `<screen …>` data, with a per-intent instruction. Records `task.screenFirst`.
5. (Layer 3, follow-up) After the turn, if a `screenFirst` task ended ok without prefetch and without any observation, run one hidden follow-up ("observe_screen now and answer again"); log `screen_rule_miss`.
6. (Privacy, follow-up with Layer 2) Settings toggle "Look at my screen when I don't say what I mean" (default on), gating the prefetch; off for Local-blocked routes; named in the first-run disclosure.
7. (Layer 4 delivery, follow-up) Send the brief as a system prompt every turn (Claude `--append-system-prompt`, Codex `AGENTS.md`, Kiro agent config), not only prepended to the first message.

## Status

- Layers 1 and 4 (prompt-level) and the HLD entry are done. These steer the model without sending more data than today.
- Layer 2/3 (deterministic prefetch) and the Settings toggle are the follow-up: that is where on-screen text would be sent to a cloud model, so the toggle and disclosure gate it there.
