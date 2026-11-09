# Release checklist

Run before tagging a release. Each line is a thing that has gone wrong, or nearly, in this repo.

1. `cd app && npm run typecheck && npm test` pass. This includes the drift test (`app/src/main/docs-facts.test.ts`), which fails when the README or the website states a limit, a cap, a shortcut, a supported agent or a blocked app differently from the code.
2. `cd ghost-hands && uv run pytest` passes (it includes the "no screenshot on disk" checks).
3. `node scripts/check-tests.mjs` passes: every backend has a test file, and no test is focused or skipped.
4. The README's test counts (`## Tests`) match what step 1 and 2 just printed.
5. The website text matches what shipped (new features, the install steps, the unsigned-build note until the build is notarized).
6. `npm run build`, then check the built pages have no `ws://localhost` in their Content Security Policy, and `out/main` has the capture helper only as its own chunk.
7. On a Mac with a signed-in agent CLI: run the hero task once from a clean account, and the practice task if it has shipped. Note the approvals it asked for.
8. Read the "not verified" list in `docs/13-existing-features-review.md` and `docs/12-proactive-settings-and-motion.md` (section 13), and strike what is now verified.
9. If a rule in `.kiro/steering/security.md` changed, `docs/02-high-level-design.md` has a decision for it.
