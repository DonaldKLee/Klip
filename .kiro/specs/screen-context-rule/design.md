# Design: screen-context-rule

## Layer 1 (done): `shared/screen-context.ts`

`screenContext({ text, hasAttachments, priorTurns, sinceLastMs })` → `{ look, intent, reason }`. Pure, no imports beyond the regexes it defines.

- Short-circuits: empty, attachments, URL/path/filename → `look:false`.
- `fresh` = `priorTurns <= 0 || sinceLastMs >= QUIET_RESETS_MS (10 min)`. A continuing chat already has the subject.
- Vague when any of: deictic (`this/it/here/…`), bare help (`help`, `what should i do`), a ≤6-word pronoun message, `how do I …` without a named app/object (`NAMES_SUBJECT`), explicit "on my screen", a reply request (`REPLY`), a show request with a pronoun, or `where is the <noun>`.
- `intent`: `reply` (REPLY) > `show` (SHOW) > `act` (an ACT verb with no question word) > `explain`.
- Tests: the Appendix A table (should-look with intent; must-not-look controls) plus properties (URL/path/attachment never looks; attachments always skip; deterministic).

Merging `screen-intent.ts` ASKS and `hey-klip.ts` DEICTIC/SHOW/ACT into this one module (so `asksAboutScreen`/`routeRequest` delegate) is a follow-up refactor; it is behaviour-equivalent and churns their large existing test suites, so it is separated from the rule itself.

## Layer 4 (done): instructions agree with the rule

- `types.ts` brief: replaced "Many requests need no desktop at all: just answer them." with the look-when-vague rule.
- ghost-hands `INSTRUCTIONS`: added rule 6a with the same wording, so CLIs that surface MCP instructions see it.
- Both still exempt facts/writing/maths and tasks that name their own app/file.

These are prompt-level: the agent already chooses whether to call `observe_screen`; the brief steers that choice. No new data leaves the Mac from this change alone.

## HLD (done): D91 in `docs/02-high-level-design.md`, recording the rule and the privacy note.

## Follow-up

- **Layer 2 (prefetch)**: new `python -m ghost_hands --snapshot-text` beside `--probe`, returning JSON (front app, window, focused element, ≤3000 chars of AX text), redacting secure fields, excluding Klip's own windows, refusing a blocked front app, text only, 2 s timeout. The controller computes `screenContext` from `s.messages`/last `at`, prefetches when allowed, wraps it as `<screen …>` data, adds a per-intent instruction (show→mark, reply→draft, explain→1-3 sentences, act→normal), and records `task.screenFirst`.
- **Layer 3 (check)**: a `screen.observed` bridge count; one hidden retry on a miss; `screen_rule_miss` to the token ledger.
- **Privacy toggle**: a store boolean (default on), IPC, a Settings row, gating the prefetch, off for Local-blocked routes, named in the first-run disclosure.
- **System-prompt delivery**: `--append-system-prompt` (Claude) / `AGENTS.md` (Codex) / agent config (Kiro) every turn, with launch-args tests.
- **Eval**: `npm run screen:eval` on a real Mac (audit 8.2), ≥95% look on the should-look set per agent.
