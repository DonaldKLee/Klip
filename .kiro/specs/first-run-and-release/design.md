# Design Document

## Overview

Three tracks that can ship separately:

| Track | What | Needs |
|---|---|---|
| A. Guided first run | Practice kit, one-button practice task, permissions in one trip | Nothing new |
| B. Self-contained app | Bundled `uv`, environment build with progress, package clean-up | A spike (below) |
| C. Signed release | Hardened runtime, notarization, release workflow | An Apple Developer ID |

Facts from the code this design relies on:

- `app/src/renderer/panel/SetupSteps.tsx` renders the checklist; `controller.recheckSetup` fills `Setup` (backends, `ghostHandsProblem`, `permissions`, `disclosureAccepted`); `isReady()` needs all of them.
- `controller.openPermissionSettings` and `refreshPermissions` already move from Accessibility to Screen Recording once the first is granted (`watchPermissionsUntil`), and `enableRemoteControl` opens whatever is still missing.
- `app/src/main/ghost-hands.ts` has `ghostHandsDir()` (resources path when packaged) and `locateUv()` (`which('uv')`, else a "brew install uv" problem).
- `app/package.json` `build.extraResources` copies `../ghost-hands` with a filter that does not exclude `tests`. `mac.identity` is `null`, so the build is unsigned. Only arm64 is built.
- The Errands template's first starter prompt is the hero task (`templates.ts`).

## Architecture

```mermaid
flowchart TD
    launch["First launch"] --> checklist["Checklist: agent CLI, desktop tools, disclosure"]
    checklist -- "tools missing" --> build["Build environment with progress"]
    build --> checklist
    checklist -- "all done, first time" --> offer["Offer: Try a practice task"]
    offer -- "yes" --> perms{"Accessibility + Screen Recording?"}
    perms -- "missing" --> trip["One trip through System Settings"]
    trip --> perms
    perms -- "granted" --> kit["Create practice kit in temp folder"]
    kit --> run["Errands ghost runs the hero task, stops before Submit"]
    run --> done["Result in chat, kit deleted, costume unlock"]
    offer -- "skip" --> chat["Empty chat with starter chips"]
```

## Components and Interfaces

### A1. Practice kit (`app/src/main/practice.ts`)

```ts
export interface PracticeKit { dir: string; receipt: string; form: string; prompt: string; dispose(): void }
export function createPracticeKit(base: string): PracticeKit
```

- `dir` is `<userData>/practice/<random>` with mode 0700, created fresh each time.
- `receipt.pdf` is generated in code. A one-page PDF with three text lines and a total is a few hundred bytes of fixed PDF syntax, so no PDF library is needed (`tech.md`: no dependency for something a few lines do). A unit test parses it back with a minimal check (header, one page, the strings are present) and `pdf` text extraction is not required.
- `expense.html` is a static page: three labeled fields (Taxi, Hotel, Total), a **Submit** button, and an inline script that replaces the form with "Thanks, nothing was sent". It has no network request and no external asset. It opens in the user's default browser through `shell.openPath`.
- `prompt` is the Errands starter adapted to the kit: "Copy the totals from receipt.pdf in {dir} into the form open in my browser, then stop before Submit."
- `dispose()` removes the directory. `cleanup.ts` also removes `practice/` at start-up so a crash leaves nothing.

The kit's numbers are fixed and invented ("Corner Café $12.40", "Taxi $28.00", total $40.40, matching the website demo). They appear in no real data.

### A2. The offer

`Setup` gains `practice: 'offered' | 'skipped' | 'done' | null` (stored in the `settings` table under `practice`). When the checklist first becomes complete and `practice === null`, the chat shows a card, not a modal: "Ready. Want to watch a ghost do a practice task? It uses made-up files, and it will ask before the last step." with **Try a practice task** and **Skip**. Settings → Agent gets a **Run the practice task again** row.

Starting it creates an Errands ghost if none exists (using `controller.createGhost(true, 'errands')`), selects it, creates the kit, opens `expense.html`, and calls `sendPrompt` with `kit.prompt`. The task runs through the same policy, approvals and limits as any other. One consequence the user should see: the Submit step asks, which shows how approvals work.

At task end (`afterTask`), `practice` becomes `done`, the kit is disposed, and progress counts the task like any other (so the first costume unlocks through `achievements.ts`).

### A3. Permissions in one trip

Most of this exists. Changes:

- `startPractice` (and the first remote-control task) calls `enableRemoteControl`, which opens the first missing permission. The chat shows one line: "Turn on Klip under Accessibility, then Screen Recording. I'll take you to each."
- `watchPermissionsUntil` is extended to 5 minutes from the first opening and cleared when both are granted (Requirement 2.4). After it lapses, the checklist row shows **Try again**.
- If macOS reports that a restart is needed (Screen Recording can require it), the chat keeps the task text and says so. The task text is kept in memory only.

### B1. Self-contained start

Spike S1 decides how much to bundle:

| Option | Bundles | App size | First run | Notes |
|---|---|---|---|---|
| 1 | `uv` only | + ~20 MB | Downloads Python 3.12 and wheels (needs network) | Simplest. Progress UI is essential |
| 2 | `uv` + a prebuilt environment | + ~100 MB | No network | A virtual environment holds absolute paths, so relocatability must be tested; `uv` has `--relocatable` for this, to be confirmed |
| 3 | `uv` + managed Python + wheels cache | + ~80 MB | Offline after install | Middle path |

Recommendation: ship option 1 first because it removes the Homebrew step and is small; measure; move to 3 if the first-run time or the failure rate is bad. This choice is the first open decision.

`locateUv()` order: (1) `process.resourcesPath/bin/uv` when packaged, (2) `which('uv')`, (3) a problem message. The binary is added with `extraResources` for the arm64 build. It is downloaded at build time from the pinned release and checked against a SHA-256 stored in the repo (`app/build/uv.sha256`), so a changed download fails the build.

Environment build: `recheckSetup` runs `uv sync --directory <ghostHandsDir>` before the probe, streaming its output lines. A new `Setup.ghostHandsProgress: string | null` shows the latest line trimmed to 80 characters. Failures map to categories by exit code and the first matching stderr pattern: `network`, `disk`, `blocked`, `other`, each with a sentence and a **Try again** button. The raw log is written to `<userData>/logs/uv-sync.log` (no screen content is involved) and the path is shown.

Packaged apps need a writable place for the environment, because the app bundle may be read-only or signed. Use `<userData>/ghost-hands-env` via `UV_PROJECT_ENVIRONMENT`, so the signed bundle is never modified.

### B2. Package clean-up

`build.extraResources[0].filter` adds `!tests`, `!tests/**/*`. Add `NSScreenCaptureUsageDescription` to `extendInfo` (to be confirmed: macOS 15 and later read it for the Screen Recording prompt; it does no harm on earlier versions). The dev-capture module is already excluded by being a dynamic import (see `security-hygiene`); the build checklist greps the bundle to confirm.

### C. Signed release

`build.mac` changes:

```json
"hardenedRuntime": true,
"gatekeeperAssess": false,
"entitlements": "build/entitlements.mac.plist",
"entitlementsInherit": "build/entitlements.mac.plist",
"notarize": true
```

with `identity` taken from the environment (`CSC_NAME`) instead of `null`. Entitlements start minimal: `com.apple.security.cs.allow-jit` and `allow-unsigned-executable-memory` (Electron needs them), `com.apple.security.device.audio-input` (dictation), `com.apple.security.personal-information.calendars` (calendar). The spike confirms the list by notarizing a build and reading the Apple log.

`.github/workflows/release.yml` runs on a tag, on `macos-latest`: install, build, sign and notarize with secrets (`CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`), upload the DMG to the release. It is skipped when the secrets are absent, so forks and unsigned runs still pass. An unsigned build keeps `identity: null` through a separate `electron-builder` config file used by the workflow's "unsigned" path.

### D. README

Add **Install**: download the DMG, drag to Applications, first launch (Open Anyway until notarized), the two permissions and why (Accessibility reads button names and moves the mouse; Screen Recording sees the screen), "needs one agent CLI signed in", and Intel: build from source.

## Data Models

```ts
interface Setup { /* existing */ ghostHandsProgress: string | null; practice: 'offered' | 'skipped' | 'done' | null }
```

`practice` is stored in `settings`. The kit is a temp folder and is not stored.

## Error Handling

| Failure | What the user sees | Recovery |
|---|---|---|
| No network during the environment build | "Klip couldn't download the desktop tools. Check your connection." | **Try again** |
| Disk full | "There isn't enough space to set up the desktop tools." | **Try again** |
| A download blocked (a proxy or a filter) | "Something blocked the download." plus the log path | **Try again** |
| Practice kit cannot be created | "Klip couldn't make the practice files." | **Try again**; the real chat still works |
| Permission refused for 5 minutes | Row shows **Try again** | Reopen System Settings |
| Notarization fails | The release job fails; no DMG is published | Fix the entitlement named in the Apple log |

## Testing Strategy

- `practice.test.ts`: the kit contains the three strings and the total; the page has no `http` URL and no `fetch`/`XMLHttpRequest`; `dispose()` removes the folder; a second kit gets a new folder.
- Property: for any three amounts, the generated PDF text and the page's expected total agree (so the practice task has one right answer).
- `ghost-hands.test.ts`: `locateUv` order (bundled, PATH, problem), with a fake `existsSync` and `which`.
- Environment build: parse sample `uv sync` output lines into progress and error categories (a recorded-output test, like the backend parsers).
- Policy: the practice task's Submit asks in the default mode (reuses the existing policy test for risky words).
- Manual, on clean accounts (Requirement 6): five runs, timed. Record below.

| Run | Clean user account | Agent CLI | Time to finished practice task | Longest wait and cause |
|---|---|---|---|---|
| 1 to 5 | _to fill in_ | | | |

## Open Decisions

1. How much to bundle (options 1 to 3). Proposal: option 1, then measure.
2. Is a Developer ID available for the hackathon build, or only after? Track C is blocked until it is.
3. Universal build: only after a signed arm64 build works.

## Out of Scope

- A built-in model or sign-in (backlog 2.2).
- Template picking in the first run beyond Errands.
- Auto-update.
