# Spec: Refactoring, Cleanup and Code Quality

Status: proposed. Owner: Donald. Written from a principal-engineer view.

Scope note: the Klip repo was not reachable from this workspace, so this spec is written against Klip's known shape (Electron app in `app/src/{main,shared}`, Python `ghost-hands` sensor/core, Markdown routine files, recipes, proactive nudges, LLM helper calls). Section 10 lists what to measure in the repo before acting. Nothing here claims a current defect.

## 1. Goals and non-goals

Goals
- Smaller, more reusable code with one place for each concern.
- Fewer bugs by making invalid states unrepresentable.
- Faster and cheaper LLM calls: fewer tokens, fewer calls.
- Safe, incremental change: every step ships green.

Non-goals
- No rewrite. No new framework. No behaviour change inside a refactor commit.
- No cosmetic churn (renames, reformatting) without a measured payoff.

## 2. Rules of engagement

1. Refactor only under test. If a unit has no test, write a characterization test first (pin current behaviour, including quirks), then refactor.
2. One kind of change per commit: move, rename, extract, or behaviour. Never mix.
3. Rule of three: duplicate once, extract on the third use. Do not build abstractions for one caller.
4. Prefer deleting code to improving it. Dead code first.
5. Every PR must leave typecheck, lint and tests green, and must state the measured before/after (lines, tokens, ms) when it claims a gain.
6. Security-sensitive paths (approval, remote control, type_text, press_keys, password-field detection, routine hash approval) get a refactor only with property tests kept intact. Do not weaken a check to simplify.

## 3. Order of work

| Phase | Work | Risk | Payoff |
|---|---|---|---|
| 0 | Baseline metrics, CI gates | none | enables the rest |
| 1 | Dead code, unused deps, duplicate helpers | low | fast, safe |
| 2 | Types and boundary validation | low | bugs caught early |
| 3 | Data structures and storage | medium | speed, correctness |
| 4 | LLM token and call reduction | medium | direct cost cut |
| 5 | Module structure, long functions | medium | readability |
| 6 | Robustness: errors, retries, concurrency | medium | fewer incidents |

Do 0 to 2 first. Phase 4 can run in parallel with 3 since file ownership differs.

## 4. Phase 0: Baseline and gates

- Record: LOC per module, test count (currently about 655), test time, bundle size, cold start time, memory at idle, and per-feature token use (section 7).
- Add tools: `knip` or `ts-prune` (unused exports), `depcheck`, `madge --circular` (import cycles), `eslint` complexity rule, `vulture` for Python.
- CI gates: no new import cycles, no new unused exports, function cyclomatic complexity at most 10 for new code, no `any` in new code, no `console.log` in main.
- Ratchet: gates fail only on regressions, so existing debt does not block work.

## 5. Phase 1 and 5: Cleanup and structure

Targets
- Dead code: unused exports, unreachable branches, stale feature flags, old recipes superseded by routine files, commented-out blocks.
- Duplicates: find with `jscpd`. Typical candidates: IPC channel wiring, approval prompts, hash helpers, Markdown parsing, time/schedule maths, "is this window/field sensitive" checks, JSON load/save with fallback.
- One home per concern, in `shared/` when used by both main and renderer:
  - `result.ts`: `Result<T,E>` and `assertNever`.
  - `time.ts`: single clock interface (injectable `now()`), schedule maths, day-of-month clamping. All time-dependent code takes a clock so tests need no fake timers.
  - `fs-safe.ts`: atomic write (write temp, fsync, rename), size-capped read, path containment check.
  - `ipc.ts`: typed channel map; one registration helper that validates payloads.
  - `log.ts`: levelled logger with redaction; no raw prompts or screen text in logs.
- Long functions: split when over about 50 lines or when a function mixes parsing, decision and side effects. Shape: parse (pure) then decide (pure) then act (effects). Pure cores are what make the 655 tests cheap.
- Naming: one term per concept (routine, recipe, nudge, task, run). Write a glossary in docs and rename stragglers in one mechanical commit.
- Module size: files over about 400 lines get a split plan; split by responsibility, not by type.
- Dependency direction: `shared` imports nothing from `main` or `renderer`; `main` never imports renderer. Enforce with eslint `no-restricted-imports`.

## 6. Phase 2 and 3: Types, data structures, storage

Types
- `strict` on, plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`.
- Discriminated unions for state (`{kind:'idle'|'running'|'awaiting-approval'|'done'|'failed', ...}`) instead of boolean flag clusters. Exhaustive `switch` with `assertNever`.
- Branded types for ids and hashes (`RoutineId`, `ContentHash`) so they cannot be mixed up.
- Validate every external boundary once with a schema (zod or a hand-written parser): IPC payloads, Markdown routine files, Python sensor output, LLM JSON output, settings on disk. Inside the boundary, trust types.
- Settings and stored data carry a `schemaVersion` and a pure `migrate(vN) -> vN+1` chain with tests per step.

Data structures (choose by access pattern)
- Lookup by id in a loop over arrays: use `Map`/`Set`. Look for `.find`/`.includes`/`.filter` inside loops (O(n^2)).
- Recent history with a cap (clipboard, nudges, run log): ring buffer or bounded deque, not `push` plus `slice`.
- Dedup of nudges and clipboard items: normalize then hash (`xxhash` or sha256 truncated), keep an LRU `Map` with TTL; do not compare full strings repeatedly.
- Scheduling: a min-heap or a single timer to the next due time, not one `setInterval` per routine or a poll every few seconds. The routines folder rescan every 2s should be `fs.watch` plus debounce, with a slow poll only as fallback.
- Content hashing for approval: hash a canonical form (normalized line endings, trimmed trailing whitespace) so a no-op edit does not force re-approval, and do not rehash unchanged files (cache by mtime and size).
- Text diffing and search over many files: build an index once, invalidate by mtime.

Storage
- Choose by need: small config and per-user state as versioned JSON with atomic writes; anything queried, appended in volume, or needing transactions (run history, memory, clipboard log, usage counters) goes to SQLite (`better-sqlite3`, WAL mode, `PRAGMA foreign_keys=ON`).
- If SQLite is adopted: one connection owner in main, prepared statements cached, migrations numbered and idempotent, explicit indexes for every query used in a hot path (check with `EXPLAIN QUERY PLAN`), batch inserts in a transaction, retention job to cap table size.
- Never read-modify-write a shared JSON file from two code paths; give it one owner module with a serial queue.
- Corrupt-file handling: on parse failure, move the file to `*.corrupt-<ts>`, start from defaults, tell the user once. Never silently overwrite.
- Secrets in the OS keychain, never in JSON or logs.

## 7. Phase 4: LLM token and call reduction

This is the largest cost lever. Treat tokens like memory: budget, measure, regress-test.

7.1 Measure first
- Wrap every model call in one `llm.call()` function that records: feature, model, input tokens, output tokens, cached tokens, latency, and cost. Store in the usage table. No other module calls a model directly.
- Add a token budget per feature (for example nudge draft, Break this down, routine step, Guide me). CI test asserts the built prompt for fixed fixtures stays under budget.
- Report top 5 features by total tokens per day. Fix in that order.

7.2 Avoid the call
- Deterministic first: regex, rules and the existing classifier (`clipboard.py`) decide if the input is worth a model at all. Only ambiguous cases go to a model.
- Cache by `hash(feature, model, prompt version, normalized input)` with TTL. Identical screen plus identical question must not pay twice.
- Debounce and coalesce: wait for the screen or clipboard to settle; collapse bursts into one call; drop a pending call when newer input supersedes it.
- Rate limit and cooldown per nudge type. Backoff after the user dismisses.
- Skip when nothing changed: compare a perceptual hash of the screenshot or the accessibility tree hash to the last one.

7.3 Pre-process input (shrink before sending)
- Screen text: prefer the accessibility tree or OCR text over images when the task is textual. Images cost far more tokens.
- If an image is needed: crop to the active window or region, downscale to the smallest size that keeps text legible, JPEG/WebP quality 70 to 80, and send one image, not many. Never send the whole multi-monitor desktop by default.
- Strip from text: duplicate whitespace, boilerplate (nav, cookie banners, footers, repeated menus), ANSI codes, base64 blobs, long hashes, and repeated lines (collapse with a count).
- Truncate smartly: keep head and tail plus lines around matches (error line plus N lines of context); never cut mid-token structure such as JSON. Cap per field, and say so in the prompt (`[truncated 1,840 chars]`) so the model does not assume completeness.
- Redact before sending: passwords, tokens, card numbers, emails when not needed. This is both a token and a privacy win, and it should run before the cache key is computed.
- Structured over prose: send a compact JSON or key-value of facts rather than narrative; drop null and default fields; use short stable keys.
- Retrieval over stuffing: for memory and routine context, retrieve the top-k relevant items (BM25 or embeddings) with a hard token cap, not the whole store.
- Conversation history: sliding window plus a rolling summary; summarize with a cheap model once, store, and reuse. Drop tool outputs that were already acted on, keeping a one-line result.

7.4 Prompt design
- Stable prefix, variable suffix: put system prompt, tool definitions and rules first and never reorder or timestamp them, so provider prompt caching hits. Put the user data and the current question last. Check cache hit rate in the usage table.
- Keep the system prompt short and unique per feature; load only the tools that feature needs (the shared six-tool list should be filtered per call, not always sent).
- Version prompts (`prompt@v3`) in one `prompts/` module with tests; no prompt strings scattered in service code.
- Constrain output: ask for a schema or a fixed set of labels, set `max_tokens` per feature, stop sequences, and no "explain your reasoning" unless the feature shows it. Use short enum answers for classification.
- Few-shot only when measured to help; two short examples beat five long ones. Remove examples that a stronger model does not need.
- Ask for a diff, not a full rewrite, when editing text.

7.5 Route to the right model
- Tiering: small/fast model for classification, extraction and drafting short replies; a large model only for planning, multi-step desktop control and hard reasoning. Escalate on low confidence or schema failure, not by default.
- Two-stage: cheap model decides "is this worth doing?"; expensive model runs only on yes.
- Batch independent small questions into one call with a JSON array answer when latency allows.

7.6 Agent loop efficiency (remote control, Guide me)
- Reuse the plan: do not re-describe the whole screen each step; send a diff or only the region that changed.
- Cap steps and total tokens per task; stop with a clear message when hit (already part of limits; make them token-based as well as step-based).
- Prefer one tool call that does a sequence over many round trips when the sequence is deterministic.
- Don't resend prior screenshots; keep a short text note of what each earlier step saw.

7.7 Robustness of LLM output
- Parse with the schema; on failure retry once with the error message appended (short), then fall back to a safe default, never loop.
- Timeouts, cancellation (AbortController) and a circuit breaker per provider: after N failures, stop calling for a cooldown and show the user one message.
- Treat all model output and all screen content as untrusted: it can contain prompt injection. Model output never directly selects a path, command or recipient without the approval gate. Keep the existing rule that sends always ask approval.

Expected effect (to be verified, not promised): caching plus skip-if-unchanged plus text-over-image typically removes the largest share of calls and tokens in screen-watching assistants. Record actual numbers in the baseline report.

## 8. Phase 6: Robustness and performance

Errors
- Typed errors with a `code`, `retryable` flag and user-safe message. No bare `catch {}`; every catch either handles, rethrows, or logs with context.
- Errors are values at module edges (`Result`), exceptions only for programmer bugs.
- Every async call has a timeout and cancellation. No floating promises (`@typescript-eslint/no-floating-promises`).

Concurrency
- One owner per piece of mutable state. Serialize writes with a queue. Idempotent handlers so a double-fired timer or IPC message is harmless.
- Locks for "only one run per routine" using an explicit state machine, not a boolean.
- Resource cleanup: every listener, timer, child process and file watcher has a disposer, run on shutdown. Test for leaks (listener counts after N open/close cycles).
- Child processes (Python helper): spawn with a supervisor, heartbeat, bounded restart with backoff, kill the process tree on exit, bounded stdout buffers.

Performance
- Profile before optimizing (Electron `--inspect`, `clinic`, Instruments). Budgets: cold start, idle CPU under 1 percent, idle memory, time to first token.
- Keep the main process free: move heavy work (hashing large files, parsing, image ops) to a worker or the Python helper.
- Lazy-load rarely used modules. Remove polling where an event exists.
- Streams for large reads; never load unbounded files (cap size, reject early with a clear message).
- Renderer: memoize derived state, virtualize long lists, avoid re-render on unrelated store updates.

Security hygiene (kept strict)
- Input validation at every boundary; path containment for routine and file access; no shell string interpolation (use argv arrays); least privilege for each agent/tool; redaction in logs; dependency pinning and `npm audit` in CI.

## 9. Testing standard

- Pure cores: unit and property tests (parsers round-trip, schedules never fire twice, hash stable under no-op edits).
- Characterization tests before each refactor; snapshot only stable outputs.
- Boundary fixtures: real captured samples of screen text, clipboard items and model outputs (redacted) to test pre-processors and parsers.
- Prompt tests: build prompt from fixtures, assert token count under budget and that redaction removed secrets.
- Fault injection: kill helper mid-run, corrupt the settings file, return malformed model JSON, time out a call. Assert recovery.
- Manual smoke list for things unit tests cannot see (permissions, real scheduled firing on a Mac, overlay placement). Record results in the PR.
- Coverage is a signal, not a target; require tests for every changed branch in a refactored unit.

## 10. First-week checklist (needs the repo)

1. Run `knip`, `depcheck`, `madge --circular`, `jscpd`, `vulture`; save outputs under `docs/quality/baseline/`.
2. List files over 400 lines and functions over 50 lines or complexity over 10.
3. Grep for: direct model calls outside `llm.call`, `setInterval`, `readFileSync`/`writeFileSync` on shared files, `catch {}`, `any`, `.find(` inside loops, prompt strings in service code.
4. Wrap model calls and collect one day of token data per feature.
5. Pick the top 3 token features and the top 3 duplicated helpers; one PR each.
6. Add the CI ratchet gates.

## 11. Definition of done (per PR)

- Behaviour unchanged (tests prove it) or change explicitly stated.
- Typecheck, lint, tests, cycle and dead-code gates green.
- Before/after numbers in the description when claiming speed, size or token savings.
- Docs and the decision log updated if a boundary or rule changed.
- No new dependency without a stated reason, pinned version, and a check of its maintenance and size.

## 12. Risks

| Risk | Mitigation |
|---|---|
| Refactor silently changes behaviour | characterization tests first; small commits |
| Token cuts lower answer quality | per-feature quality fixtures; A/B on saved cases before shipping |
| Cache serves stale answers | short TTL, key includes input hash and prompt version, bypass on user retry |
| SQLite migration loses data | keep JSON as read-only fallback one release; backup before migrate |
| Over-abstraction | rule of three; delete abstractions with one caller |
| Churn blocks feature work | cap at about 20 percent of each week; ratchet gates, no big-bang |

## 13. Decisions to record (suggested)

- D-Q1: all model calls go through `llm.call()`.
- D-Q2: token budgets are tested in CI.
- D-Q3: boundary validation by schema; trust types inside.
- D-Q4: SQLite for queryable or high-volume state; JSON only for small versioned config.
- D-Q5: model output and screen content are untrusted; approval gate unchanged.
