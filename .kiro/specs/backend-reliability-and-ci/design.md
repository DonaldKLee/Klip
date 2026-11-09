# Design Document

## Overview

Five pieces, in the order they pay off:

1. A CI workflow (the cheapest and most valuable).
2. Pure parsers split out of each backend, with replay tests.
3. An idle watcher for turns.
4. A retry message for crashed turns.
5. A small lease module extracted from `controller.ts`, with approval tests.

Facts from the code this design relies on:

- `app/src/main/backends/types.ts` defines `Backend` (`detect`, `prompt`, `cancel`, `reset`, `resumeRef`, `resumeFrom`, `dispose`) and `TurnHandlers` with exactly one `onEnd`.
- Kiro speaks JSON-RPC over `kiro-cli acp` (`onData`, `onUpdate`, `onPermission` in `kiro.ts`). Claude and Codex are driven through their own streaming JSON output (`claude.ts` 191 lines, `codex.ts` 179 lines).
- `approvals.ts` already takes no Electron import and uses `setTimeout`, so fake timers work.
- The lease logic is `takeDesktop` and `releaseDesktop` in `controller.ts` (about 25 lines) plus the `desktopBusy` flag passed into the policy.
- `ghost-hands/pyproject.toml` marks every pyobjc dependency `sys_platform == 'darwin'`, so the pytest suite can run on Linux as long as tests use the fakes in `tests/fakes.py`.

## Architecture

```mermaid
flowchart TD
    cli["agent CLI process"] -- "stdout lines" --> proc["backend: process + framing"]
    proc -- "line / message" --> parse["pure parser: (state, input) → (state, events)"]
    parse -- "events" --> map["map to TurnHandlers calls"]
    map --> h["handlers: text, notice, usage, limits, end"]
    proc -- "any output" --> idle["idle watcher"]
    idle -- "120 s quiet" --> note["system message + Stop"]
    h -- "end: crashed" --> retry["system message + Try again"]
```

## Components and Interfaces

### 1. CI

`.github/workflows/ci.yml`:

```yaml
name: ci
on: { push: { branches: [main] }, pull_request: {} }
jobs:
  app:
    runs-on: ubuntu-latest
    defaults: { run: { working-directory: app } }
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm, cache-dependency-path: app/package-lock.json }
      - run: npm ci
      - run: npm run typecheck
      - run: npm test
      - run: node ../scripts/check-test-files.mjs   # Requirement 6.3
  ghost-hands:
    runs-on: ubuntu-latest
    defaults: { run: { working-directory: ghost-hands } }
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v5
      - run: uv run --quiet pytest -q
```

Pin the action versions to commit hashes when the file is added (`tech.md`: pinned versions). `scripts/check-test-files.mjs` lists files in `app/src/main/backends/*.ts` (not `types.ts`) and fails if `<name>.test.ts` is missing. A skipped-test check is `grep -rnE "\.(only|skip)\(" app/src ghost-hands/tests` against an allow-list file; failing is the default.

`node:sqlite` needs Node 22.13 or later; check that `store.test.ts` runs on the runner's Node, and set `node-version: 22.13` if `22` resolves lower.

### 2. Parsers and replay

For each backend, split the line handling into a pure function in `app/src/main/backends/parse-<name>.ts`:

```ts
export interface ParseState { /* per-turn: segment text so far, pending tool ids, session id */ }
export type BackendEvent =
  | { type: 'text'; text: string }
  | { type: 'tool'; name: string; phase: 'start' | 'end' }
  | { type: 'usage'; tokens: number }
  | { type: 'limits'; report: unknown }
  | { type: 'session'; id: string }
  | { type: 'notice'; text: string }
  | { type: 'end'; outcome: 'ok' | 'error' | 'cancelled'; message?: string }

export function parseClaudeLine(state: ParseState, line: string): { state: ParseState; events: BackendEvent[] }
```

The backend class keeps process spawning, stdin writes, and mapping `BackendEvent` to `TurnHandlers`. The mapping is the same small function for all three (`applyEvents(handlers, events)`), which also enforces "`onEnd` once". Behavior must not change: do this refactor behind the replay tests, adding them first against the current code where the parsing can be reached, and keep the diff mechanical.

Kiro's parsing is JSON-RPC with request ids and server-initiated requests (`session/request_permission`). Its parser takes parsed messages and returns events plus a list of replies to write; the replies (permission answers) are tested too, because they decide what the CLI may do.

Fixtures, in `app/src/main/__fixtures__/`:

| File | Content |
|---|---|
| `claude-turn-text.jsonl`, `-tool.jsonl`, `-error.jsonl`, `-cancel.jsonl` | One real turn each |
| `codex-turn-*.jsonl` | Same four |
| `kiro-turn-*.jsonl` | Same four, with both directions marked (`>` sent, `<` received) |
| `*.expected.json` | The expected `BackendEvent` list for each |

Recording: `scripts/record-backend-fixture.mjs <backend> <name>` runs one prompt through the real CLI and writes the raw lines. It is a developer tool, never run in CI. A redaction pass replaces the home folder, user name, email addresses and anything shaped like a token with fixed placeholders; the test `fixtures-clean.test.ts` greps every fixture for those shapes and for the real `os.homedir()` and fails if found.

Replay test:

```ts
for (const f of fixtures('claude')) it(`replays ${f.name}`, () => {
  const events = replay(parseClaudeLine, f.lines)
  expect(events).toEqual(f.expected)
  expect(events.filter((e) => e.type === 'end')).toHaveLength(1)
})
```

plus a fast-check property: inserting any junk line between the lines of a fixture does not change the events (Requirement 2.5).

### 3. Idle watcher

A small class, `IdleWatch`, in `app/src/main/backends/idle.ts`, with an injected clock and timer functions:

```ts
class IdleWatch {
  constructor(private ms: number, private onQuiet: () => void, timers = realTimers) {}
  touch(): void            // any output, any tool start/end, any approval start/end
  pause(): void; resume(): void   // while an approval is waiting or a tool call runs
  stop(): void
}
```

`Session` creates one per turn. The backend calls `touch()` on every line it receives. The controller calls `pause()` when an approval card opens or a ghost-hands call is in flight, and `resume()` after. `onQuiet` posts the system message once per quiet period:

> Kiro hasn't said anything for 2 minutes. It may be stuck. [Stop] 

System messages have no buttons, so the message points at the Stop control that is already in the chat header and the quick bar: "Press Stop if you don't want to wait." The watcher never cancels a turn (Requirement 3.3).

### 4. Try again

`TurnHandlers.onEnd` gains a reason: `{ outcome: 'error', message, cause?: 'crash' | 'cli' }`. Backends set `cause: 'crash'` when the process exits before sending its end marker. The controller posts a system message with a `retry` field on `ChatMessage`:

```ts
interface ChatMessage { /* existing */ retry?: { prompt: string } }
```

`Chat.tsx` renders a **Try again** button for the last message when it has `retry` and nothing newer exists. The click calls a new `retryLast(chatId)` IPC (validated by the schema layer from `security-hygiene`), which resends `retry.prompt` as a normal user message. `retry.prompt` is stored in memory only, and is not written to the database (messages with a retry field are saved without it). The message text always includes: "It may already have done part of this."

### 5. Lease and approvals

Extract to `app/src/main/lease.ts`:

```ts
export class DesktopLease {
  constructor(private escape: { register(onEsc: () => void): boolean; unregister(): void }) {}
  holder: string | null
  take(id: string, onEsc: () => void): { ok: true; escapeOk: boolean } | { ok: false; heldBy: string }
  release(id: string): void
}
```

`controller.ts` creates it with an adapter around `globalShortcut`. The `ownEscapeUntil` rule moves with it as a pure `isOwnEscape(now, until)` function. Tests use a fake escape registrar that can refuse. This is the same module the `safety-hardening` spec uses for Requirement 1, so build it once.

`approvals.ts` needs no change. Its tests use `vi.useFakeTimers()`.

## Data Models

```ts
// ChatMessage gains an optional, memory-only field
retry?: { prompt: string }
// TurnHandlers onEnd gains
cause?: 'crash' | 'cli'
```

Nothing new is stored.

## Error Handling

- A parser throws on a malformed line: the wrapper catches, counts the line as unknown, and continues (Requirement 2.5).
- The idle watcher's timer fires after the turn ended: `stop()` is called in `onEnd`, and `onQuiet` checks `turnActive`.
- A retry is pressed twice: the second press finds no `retry` on the last message and does nothing.

## Testing Strategy

- **Replay**: every fixture, plus the junk-line property.
- **Mapping**: `applyEvents` calls `onEnd` once for any event list that contains at least one `end` and also when none does (the wrapper adds an `error` end when the process closes first).
- **Idle**: with a fake clock, 119 seconds of silence posts nothing; 121 posts once; a `touch()` resets; `pause()` stops the count; no cancel is ever called.
- **Lease**: take, refuse, release on abort, refused Esc registration, own-Esc window.
- **Approvals**: 60 seconds expires, `cancelAll` cancels, `resolve` after expiry does nothing.
- **CI**: a pull request with a failing test turns the check red (verify once by hand).

## Out of Scope

- A full fake-backed `Controller` integration test (it needs a larger refactor of `windows.ts` and the store). The lease, approvals and parsers cover the highest-risk logic first.
- UI component tests (separate spec).
- Auto-retry, or killing a silent CLI.
