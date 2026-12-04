# Klip dev-app audit #3 (bugs found, so no build)

Audited 2026-12-03 against `main` at `2fdd369`, which includes PRs #32–#38 (the fixes for `docs/28-dev-app-audit.md`). I didn't build the DMG because two of the new fixes have bugs of their own, listed below. No code was changed and nothing was committed.

## How it was tested

- `cd app && npm run typecheck` passes. `npx vitest run`: 156 files, 1755 tests pass. `cd ghost-hands && uv run pytest -q`: 404 pass.
- Read every change since `479a297` against the audit #2 items.
- Ran a throwaway controller test (deleted afterwards) that feeds real-shaped failures through `endTask`, the way the app does, not straight into `classifyFailure`.
- Ran the dev Electron app (`electron-vite dev --remoteDebuggingPort 9333`) with a sandbox data folder on a deliberately long path. Went through setup, then ran one live Claude Code turn shaped as text → `observe_screen` → text, recording every snapshot. Then opened every Settings section. No console errors and no main-process errors.

## Status of the audit #2 items

| Item | Status | How checked |
|---|---|---|
| B1 duplicate Claude replies | **Fixed**, but see N3 | Live: two bubbles for two text blocks, no duplicate. New fixture test. |
| B2 signing identity | **Fixed in config** | `"identity"` removed; the workflow passes `-c.mac.identity`. Not provable until the `MAC_CERT_*` secrets exist (`gh secret list` is still empty). |
| B3 permissions remembered | **Fixed** | `rememberPermissions()` runs on every change. A controller test covers it. |
| B4.1 failure buttons | **Partly** | A retry button now appears for `try_again`/`continue`/`retry_when_online`. Still no **Sign in**, **Use another agent** or **Turn on Remote control** buttons. |
| B4.2 stale session | **Works, but see N1** | Resets the session and re-runs once, with a loop guard. |
| B4.3 false "signed out" | **Overcorrected, see N2** | Agent prose no longer trips it, but real sign-outs and offline errors aren't caught any more. |
| B4.4 repeated crash sentence | **Fixed** | Probe: "Kiro CLI crashed. It may already have done part of this." |
| B4.5 literal "crashed" | **Fixed differently** | It's now passed as `stop`. Real stderr still never reaches the classifier (N2). |
| B5 screen-context rule | **Still open** | `shared/screen-context.ts` is still imported nowhere except its test. The "assume the frontmost window" line was added to both prompts (good). |
| B6 long socket path / silent start | **Fixed** | Live: the app started from a long data path. `c.start()` failures now show a dialog. Small leftover in N4. |
| B7 marker in the ghost's bubble | **Not fixed** | `narration.ts` still doesn't call `extractRemoteOffer`. Fix as described in docs/28. |
| B8 permission text | **Fixed** | Live: the practice offer no longer lists permissions when both are granted. |

## New bugs, by priority

### N1 (P1): the stale-session retry shows your message twice

`controller.ts` endTask, the `auto_retry_fresh` branch, calls `this.sendPrompt(s.id, send.text, …)`, and `sendPrompt` → `startTask` adds the user message to the chat again. Probe result, after one stale failure and the retry finishing:

```
user   "what is on my screen?"
system "Started a fresh conversation with Kiro CLI; the old one was gone."
user   "what is on my screen?"      ← duplicate, also saved to history
ghost  "Calendar."
```

Side effects:
- `habits.onUserMessage` counts the request twice, which can make it look like a repeated habit.
- Attachments aren't re-sent. `lastSend` keeps only `hadFiles`, so the retry runs without the files and nothing says so.
- A "failed" receipt is added for the dead attempt before the retry (line ~1620).
- `finishPractice` is called twice.

**Fix:**
- Add a `retry: true` option to `startTask` (or a private `rerun(s, send)`) that skips the `addMessage(s, 'user', …)` echo and `habits.onUserMessage`.
- Move the stale check above the receipt, and drop the second `finishPractice`.
- If `send.hadFiles`, append " Attached files are not sent again." to the note, as the crash path does.

**Test:** extend the "stale session auto-recovery" test in `controller.test.ts` to assert exactly one `user` message after the retry.

### N2 (P1): real "signed out" and "offline" failures are never recognized now

The audit #2 fix made `signed_out`, `offline`, `stale_session` and `crash` match only `diag` (stderr, stop and errors). But **endTask never passes `stderr`**. The backends put the stderr tail into `message` (`claude.ts:195`, `codex.ts:135`, `kiro.ts:98`), and Claude reports an auth failure in the `result` text, which also becomes `message`. The unit tests pass because they call `classifyFailure({ stderr: … })` directly, which the app never does.

Probe through `endTask` (the real path):

| What the CLI said | Shown to the user | Should be |
|---|---|---|
| `result`: "Invalid API key · Please run /login" | the raw text plus a **Try again** button | "Claude Code is signed out." plus Sign in |
| crash, stderr "getaddrinfo ENOTFOUND api.anthropic.com" | "Kiro CLI crashed. It may already have done part of this." | "You're offline…" plus retry when online |
| crash, stderr "not logged in; run kiro-cli login" | "Kiro CLI crashed…" | "Kiro CLI is signed out." |

**Fix:**
1. Add `stderr?: string` to `TurnHandlers.onEnd`'s result. Have each backend pass its `stderrTail` there on every error end, and keep `message` as it is.
2. In `parseClaudeEvent`, when the `result` event is an error (`is_error` or non-success `subtype`), the `result` text is the CLI's own text, not agent prose. Put it in `errors` (or a new `cliText` field) so it counts as `diag`.
3. In endTask, pass `stderr: result.stderr` to `classifyFailure`.
4. Add controller-level tests that go through `onEnd` → endTask for all three rows above, plus the two prose negatives from audit #2. The classifier unit tests alone can't catch this.

While there, finish B4.1. For `sign_in`, `switch_backend` and `turn_on_remote`, attach an action the renderer shows as a button, the same mechanism as `retry` and `offerRemote`:
- **Sign in** opens Settings → AI app.
- **Use another agent** opens the agent picker.
- **Turn on Remote control** reuses the existing offer.

### N3 (P2): side effect of the B1 fix: the first bubble keeps its typing cursor while tools run

The B1 fix skips the whole `assistant` event once a message streamed. That event used to finalize the bubble (`append: false`, which sets `streaming: false`). Now a bubble stays `streaming: true` until the **whole turn** ends. Live snapshot log:

```
+2.0s  ghost "I'll check the screen now."  streaming   (text done; tool starts)
+2.9s  ghost 2 starts                      streaming
+7.1s  turn ends → both bubbles finally streaming:false
workingUI=false from +2.6s to the end
```

Effects:
- The finished first bubble shows the blinking-caret `::after` during every later tool call.
- `Chat.tsx:275` and `QuickBar.tsx:663` hide the "working" indicator whenever the last message is a streaming ghost bubble, so during a long multi-step task the user sees a frozen caret and no "working" sign.
- Copy and Read aloud (`Chat.tsx:863`, `readAloud`) stay hidden on finished bubbles until the end.
- The streamed text is no longer trimmed, which the final text used to do.

**Fix:** in `parseClaudeEvent`, keep the accumulated text per `${api_message_id}-${index}` in `ClaudeParseState`. On `stream_event` → `content_block_stop` for an index that had text, emit `{ type: 'text', id, text: accumulated.trim(), append: false }`. That ends streaming for that bubble right away and restores trimming. Keep the B1 skip of the `assistant` event.

**Test:** extend `claude-text-after-tool.expected.json` so each text block ends with an `append: false` step. Add a controller test asserting that the first bubble isn't `streaming` once the second one starts.

### N5 (P1, behaviour change you asked for): "Hey Klip" should appear only after it hears "Hey Klip", then show what you say as you say it

> **Done in the working tree (not committed):** `hearing` phase plus `heard` in `HeyView`. Partials are checked for the phrase. The pill is hidden while waiting, shows live words after the phrase, and **Stop** (`hushVoice` → `HeyKlip.cancelRequest`) drops the request. docs/19 rule 4 and the Settings → Voice copy are updated, and there are 10 new tests. Still open: a request is cut at the 10 s first-utterance cap (`WAKE_MAX_S`).

**What happens now:**
- While Hey Klip is on, the overlay **always** shows a pill: "Listening for “Hey Klip”" with **Turn off**. It's `HeyBadge` in `renderer/overlay/Overlay.tsx:312`, shown whenever `voice.hey.on && voice.state === 'idle'`.
- This was deliberate. `docs/19-hey-klip.md` rule 4 says "The microphone is never hidden."
- After the wake phrase, nothing is transcribed live:
  - In "Hey Klip, open Safari", the whole sentence is transcribed only after you stop talking, and the pill jumps straight to "Got it".
  - A bare "Hey Klip" makes it say "Yes?" and show "Listening…", but your words never appear. `HeyKlip.onDictation` (`app/src/main/hey-klip.ts`) ignores partial results, and `controller.ts:410` doesn't broadcast `wake` events to any window.

**What it should do:**
1. While waiting for the phrase, show **no pill**. The orange microphone dot in the macOS menu bar still shows that the microphone is open. Settings → Voice keeps the on/off switch, and rewrite rule 4 in `docs/19-hey-klip.md` to say so. Optionally keep a small mic glyph on the ghost (no text, no button) so the user can still tell it's on.
2. As soon as the wake phrase is heard, show the pill as "Listening…" with a live transcript of the words **after** "Hey Klip", plus **Cancel**.
3. When the utterance ends, show "Got it" briefly, send the request (as now), and hide the pill.

**How:**
- The speech helper already sends partial text in endpoint mode (`ghost-hands/src/ghost_hands/local_dictation.py:160–230`, about once per `PARTIAL_INTERVAL_S`). So no Python change is needed.
- In `HeyKlip.onDictation`, handle partials (`!e.final && e.text`):
  - In `waiting`, run `parseWake(e.text)` on each partial. Once `woke`, switch to a new phase `hearing` and store `heard = wake.rest`. Partials *before* a wake stay dropped: never stored, logged or shown, same privacy rule as now.
  - In `hearing` or `asking`, update `heard` from each partial (`parseWake(e.text).rest` in `hearing`, `e.text.trim()` in `asking`) and call `onChange()`.
- Add `heard?: string` to `HeyView` (`shared/hey-klip.ts`) and `'hearing'` to `HeyPhase`. Only fill `heard` in `hearing`/`asking`, and clear it on `backToWaiting()`.
- Throttle `onChange` for partials (the snapshot is already folded every 60 ms, which is fine).
- In `Overlay.tsx`:
  - render `HeyBadge` only when `phase !== 'waiting'`;
  - show `heard` under the title, reusing the push-to-talk transcript line style (`voice__line`);
  - change the button to **Cancel**, which drops this request and goes back to waiting, not turning Hey Klip off.
- Keep `WAKE_MAX_S` (10 s) for the first utterance, so a long request after "Hey Klip" isn't cut off mid-sentence. When a partial wakes, either raise the cap or let the endpoint run to `20` s as in `asking`. This needs a `listener.extend(maxS)` command, or simply restarting in `asking` mode with the rest kept.

**Tests** (`hey-klip.test.ts`, with the existing fakes):
- Partials without the wake phrase: the phase stays `waiting`, `heard` stays undefined, and `onChange` isn't called.
- Partial "hey klip open" → phase `hearing`, `heard === 'open'`. Then partial "hey klip open safari" → `heard === 'open safari'`. Then final → sends "open safari".
- Bare wake then partials in `asking` → `heard` updates.
- After send or cancel, `heard` is cleared and the phase is back to `waiting`.
- An overlay render test: no `.voice` pill in `waiting`, and the pill with transcript in `hearing`.

### N4 (P3): small leftovers

- `bridge-server.ts` makes a new `klip-XXXXXX` temp folder each launch, and `close()` removes the socket but not the folder. Add `rmSync(dirname(this.socketPath), { recursive: true, force: true })` in `close()`.
- `src/main/test/electron-mock.ts` `freshUserData()` never deletes its `klip-ctl-*` folders. There are **4,210** of them in `$TMPDIR` on this Mac. Remove them in an `afterEach`/`afterAll`.
- Three `Release app` runs overlapped (#37's was cancelled by the next merge). That's fine, but each merge that lands within a few minutes skips a version.

## Things that worked

- The live turn ran text → `observe_screen` → text with one bubble per block and no duplicate (B1).
- Started cleanly from a long data path (B6). Setup, disclosure, practice offer, all Settings sections: no console errors.
- The release pipeline is green on every merge, and every gate passes.

## Order to fix, then build

1. N2 (failure classification through the real path, plus the remaining B4.1 buttons)
2. N1 (stale retry duplicates the message)
3. N3 (streaming cursor and working indicator)
4. N5 (Hey Klip pill only after the wake phrase, with a live transcript)
5. B7 (still open from docs/28)
6. N4
7. B5 (larger: wire `screenContext()` into `sendPrompt`)

Then:

```bash
cd app && npm run typecheck && npm test
```

```bash
cd ghost-hands && uv run pytest -q
```

```bash
cd app && npm run dist
```

Manual check after installing the DMG:
- Ask something that makes it talk, use a tool, then talk again. The first bubble stops blinking as soon as the tool starts, and "working" shows during the tool.
- Sign out of Claude Code (`claude /logout`) and send a message. It should say "Claude Code is signed out." with a Sign in button, not the raw CLI text.
- Turn Wi-Fi off and send a message. It should say "You're offline…".
