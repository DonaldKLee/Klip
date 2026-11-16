# Code quality: baseline findings (2026-11-12)

Spec: `code-quality-spec.md`. Raw reports: `baseline/madge.txt`, `baseline/knip.txt`.

## Done on branch `klip/code-quality-cleanup`
- Removed 36 tracked Finder duplicates (`name 2.ext`). Checked first: the 12 that differed were older than their originals (the originals had since moved shared code into `doc-file.ts`); 24 were byte-identical. Git history keeps all of them.
- `.gitignore` blocks `* 2.*` and `* 3.*`; `src/main/repo-hygiene.test.ts` fails if any are tracked.
- Import cycles 5 to 1: `BackendId` moved to the leaf `shared/backend-id.ts` (re-exported from `ipc.ts`). Left: `ipc.ts` and `voice.ts` (type-only, erased at compile time).
- `shared/text-budget.ts` (+ tests): `clip`, `estimateTokens`, `stripNoise`, `collapseRepeats`, `truncateMiddle`, `keepAround`, `redactSecrets`, `fitTokens`. Four copies of the "cut and add an ellipsis" code now call `clip`.
- `shared/token-ledger.ts` (+ tests), wired into the controller: each task records estimated prompt tokens and the CLI's reported tokens per feature (chat, glance, breakdown, off-record). No prompt text is stored. Nothing reads the ledger in the UI yet.
- `app/knip.json` added so `npx knip` runs with the right entry points.

## Measured
- 171 non-test source files; jscpd finds 1.15% duplicated lines. Biggest clone is `mascot-geometry.ts` (50 lines repeated 4 times); next are `ActionEditor.tsx`/`RoutineEditor.tsx` (24 lines) and `action-files.ts`/`routine-files.ts` (18 lines).
- knip: 75 unused exports (many only used by tests), 1 unused devDependency (`@types/katex`).
- 43 sync file reads/writes, 30 `JSON.parse`, 10 `setInterval`, 3 `any` in non-test code.

## Not done yet
1. ~~Split `src/main/controller.ts`~~ Done as far as it helps (spec `panel-architecture`, Track D): 2,956 → 2,391 lines, with `lease.ts` (97), `snapshot-builder.ts` (119), `setup-watch.ts` (208), `crew-jobs.ts` (172), `action-gate.ts` (262), `roster.ts` (156), `doodle-host.ts` (123) and `local-host.ts` (106) moved out one at a time behind 37 characterization tests in `controller.test.ts`. The task runner stays: it touches about 50 controller members, and moving it would make it harder to follow (R9.5; the reasons are in `.kiro/specs/panel-architecture/tasks.md`).
2. Pre-process real prompts with `fitTokens`: find where the prompt `full` is built in `startTask` and the proactive prompts, set a per-feature token budget, and add a test per feature.
3. Read the ledger: add a small Settings or debug view, then pick the top feature to cut.
4. Replace the 43 sync file calls on shared state with one atomic-write helper (write temp, rename).
5. Merge `ActionEditor`/`RoutineEditor` and `action-files`/`routine-files` shared parts.
6. Delete unused exports from the knip list after checking each is not test-only.
7. Not run: the app itself, scheduled firing, or a real model call. Typecheck is clean and 913 tests pass.
