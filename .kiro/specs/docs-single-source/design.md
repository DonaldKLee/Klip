# Design Document

## Overview

Two parts: fix the nine known statements once (Requirement 1), then add a fact module and a drift test so they stay fixed (Requirements 2 to 5).

No new dependency. The drift test is a Vitest test that reads files with `node:fs`; Vitest runs TypeScript, so there is no build step and no `tsx`.

## Architecture

```mermaid
flowchart LR
    code["Code that enforces:<br/>policy.ts, ghosts.ts, prefs-memory.ts,<br/>approvals.ts, backends/types.ts, controller shortcuts"] --> facts["shared/facts.ts"]
    facts --> test["docs-facts.test.ts"]
    readme["README.md"] --> test
    site["site/app/page.tsx"] --> test
    facts --> ui["Settings → Safety, Shortcuts page"]
    test --> ci["CI"]
```

The arrow direction matters: facts come from enforcing code, documents are checked against facts, never the other way around.

## Components and Interfaces

### 1. The fact module

```ts
// app/src/shared/facts.ts  (no Node or DOM imports)
import { DEFAULT_POLICY } from './policy'
import { MAX_GHOSTS } from './ghosts'
import { LADDER_DAYS } from './prefs-memory'
import { APPROVAL_TTL_MS } from './approval-ttl'   // see below
import { BACKEND_IDS } from './backends'          // see below

export const FACTS = {
  limits: { actions: DEFAULT_POLICY.limits.maxActionsPerTask, minutes: DEFAULT_POLICY.limits.maxTaskMs / 60_000, failuresInARow: DEFAULT_POLICY.limits.maxConsecutiveErrors },
  approvalSeconds: APPROVAL_TTL_MS / 1000,
  maxGhosts: MAX_GHOSTS,
  ladderDays: LADDER_DAYS.slice(1),          // [1, 3, 7, 30]
  agentClis: BACKEND_IDS,                    // ['kiro', 'claude', 'codex']
  blockedApps: DEFAULT_POLICY.blockedApps.map(...), // names, see below
  shortcuts: DEFAULT_SHORTCUTS,
} as const
```

Two small moves make the imports possible without Electron:

- `APPROVAL_TTL_MS` lives in `app/src/main/approvals.ts` today, which imports types only but sits under `main/`. Move the constant to `app/src/shared/approval-ttl.ts` and import it back in `approvals.ts`.
- The three backend ids (`'kiro' | 'claude' | 'codex'`) are a type, `BackendId`. Add `export const BACKEND_IDS = ['kiro', 'claude', 'codex'] as const` and derive the type from it, in `app/src/shared/ipc.ts`.

### 2. Blocked-app names

`DEFAULT_POLICY.blockedApps` is a list of bundle ids. Change it to a list of `{ id, name }` entries, with `blockedApps` (ids) derived by `map` for the engine so `evaluate` is unchanged. Names are the ones people know: "Terminal", "iTerm", "Warp", "Ghostty", "Keychain Access", "System Settings", "Passwords", "1Password", "Bitwarden" and, once `safety-hardening` adds them, the rest. Several ids can share a name (System Settings has two ids). `FACTS.blockedApps` is the de-duplicated list of names.

This touches `policy.ts`, so the security-review hook runs; the property tests that iterate `blockedApps` must still pass unchanged.

### 3. Shortcuts

`controller.ts` registers keys inline today (`register(['Alt+CommandOrControl+G'], …)`). Put the table in `app/src/shared/shortcuts.ts`:

```ts
export const DEFAULT_SHORTCUTS = {
  panel: { label: 'Open Klip', keys: ['Alt+CommandOrControl+G'] },
  quickBar: { label: 'Quick bar', keys: ['Alt+Space', 'Control+Alt+Space'] },
  dictate: { label: 'Talk to an agent', keys: ['Alt+Shift+Space', 'Control+Alt+Shift+Space'] },
  hideAll: { label: 'Hide or show agents', keys: ['Control+Alt+H', 'Control+Alt+CommandOrControl+H'] },
  stopAll: { label: 'Stop every agent', keys: ['Alt+CommandOrControl+.', 'Control+Alt+CommandOrControl+.'] },
  pause: { label: 'Pause tips', keys: ['Control+Alt+P', 'Control+Alt+CommandOrControl+P'] },
} as const
```

`controller.ts` calls `register(DEFAULT_SHORTCUTS.panel.keys, …)` and so on. The Shortcuts page in the panel lists these (it formats with the shared `formatAccelerator`). The README table is the formatted list.

### 4. The drift test

`app/src/shared/docs-facts.test.ts`:

```ts
const root = resolve(__dirname, '../../..')
const read = (p: string) => readFileSync(join(root, p), 'utf8')
const expectPhrase = (file: string, text: string, phrase: string | RegExp) =>
  expect(phrase instanceof RegExp ? phrase.test(text) : text.includes(phrase), `${file} should contain ${phrase}`).toBe(true)
```

Checks (each names its file and phrase on failure):

| Check | README | `site/app/page.tsx` |
|---|---|---|
| Limits | `**Limits per task:** ${actions} actions, ${minutes} minutes, or ${failures} failures in a row.` | `<li>${actions} actions</li>`, `<li>${minutes} minutes</li>`, `<li>${failures} failures in a row</li>` |
| Approval window | "60 seconds" appears as `${approvalSeconds} seconds` | the FAQ's "60 seconds" |
| Ghost cap | "Up to ${word(maxGhosts)}" ("Up to five") | "Up to five Klips" |
| Ladder | not stated | the FAQ text matches `ladderText` (e.g. "a day, 3 days, a week, a month") |
| Agent CLIs | each of "Kiro CLI", "Claude Code", "Codex" appears in Requirements | each appears in the FAQ |
| Blocked apps | each name from `FACTS.blockedApps` appears in the "Blocked:" paragraph, and the paragraph names nothing else from a small list of known app names that are not blocked | the "Never touched" list |
| Shortcuts | the README shortcut table equals the formatted list | not stated |

Where the website states a number in prose, rewrite the prose to a form the test can match (a single sentence per fact), and write that form in this file. The check does not parse HTML or JSX; it searches for phrases. That is deliberate: it is cheap, readable, and fails with the phrase it wanted.

A second, small test checks the document links: every `docs/NN-*.md` referenced from README exists.

### 5. Fixing the nine statements

| # | Where | Change |
|---|---|---|
| 1 | README Requirements | List all three CLIs with their sign-in commands |
| 2 | README "Many ghosts" | "Visible ghosts rest side by side along a bottom corner" |
| 3 | README | Add short sections for Tips, the quick bar, dictation, attachments and math |
| 4 | README Tests | Replace the vague line with the real counts (run the suites that day) |
| 5 | `docs/05` §3 and §5 | Rewrite to match `achievements.ts` and `MAX_GHOSTS` |
| 6 | `docs/11` §2, §5.3, §7 | Ladder and pause gate as built |
| 7 | Website FAQ | Ladder text |
| 8 | `security.md` rule 7 | Per-session token |
| 9 | HLD threat table | Per-session token |

Do these first (Phase 1). They are text-only and carry the most value.

## Data Models

None stored. `FACTS` is a constant.

## Error Handling

- A phrase changes by accident: the test names the file and phrase. The fix is to edit the document or the template string in the test, deliberately.
- The site folder is missing (a sparse checkout): the site checks are skipped with an explicit `it.skipIf(!existsSync(...))` that logs why, and the allow-list in CI (`backend-reliability-and-ci`) lists it. The README checks always run.

## Testing Strategy

- The drift test is the test.
- `facts.test.ts`: `FACTS.limits` equals the numbers in `DEFAULT_POLICY`; `FACTS.ladderDays` has length 4 and is increasing; `FACTS.blockedApps` has no duplicates; `agentClis` equals the ids `selectBackend` accepts (read from `index.ts` through the same constant).
- `shortcuts.test.ts`: no two shortcuts share a key; every key string is a valid Electron accelerator shape (modifiers then one key).
- Manual: change `maxActionsPerTask` to 121 locally and confirm the test fails with the file and phrase.

## Out of Scope

- Generating documents from code (templating the README). The check approach keeps prose human.
- Translating text.
- The design docs under `docs/` other than the ones listed; they are history and carry their own dates.
