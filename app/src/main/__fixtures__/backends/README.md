# Backend replay fixtures

One file per turn, in the format each CLI writes: Claude Code `stream-json` lines (`claude-stream.jsonl` adds `--include-partial-messages` deltas, shaped like a live recording from Claude Code 2.1.316), Codex `exec --json` lines, and the messages Kiro CLI sends over ACP. Beside each is `<name>.expected.json`, the steps the parser should produce.

These were **written by hand from the documented formats and the parsers' own code**, then checked by reading, not recorded from a live CLI (a recording spends tokens and needs a signed-in account). They hold invented text only. Replace them with recordings when a CLI changes its output; `fixtures-clean.test.ts` fails if a fixture contains a home folder, an email or a token shape.
