# Klip dev-app audit #2 (bugs found, so no build)

Audited 2026-12-03 against `main` at `479a297`, which includes PRs #21–#31 from the first audit. I didn't build the DMG, because the bugs below should be fixed first. No code was changed and nothing was committed.

## How it was tested

- `cd app && npm run typecheck` passes. `npm test`: 156 files, 1743 tests pass. `cd ghost-hands && uv run pytest`: 404 pass.
- Ran the dev Electron app (`electron-vite dev --remoteDebuggingPort 9333`) with a sandbox data folder (`KIROGO_USER_DATA`), so your real chats and settings weren't touched. Drove all three windows (panel, overlay, quick bar) over the DevTools protocol: first-run setup, disclosure, practice offer, every sidebar page, every Settings section, and one real chat turn through Claude Code ("how do I do this?", Remote control off, so it could only look).
- No console errors or exceptions on any page or Settings section. The setup flow, the look-only turn, the ask_user question card and the receipt all worked.
- Checked the new code from #21–#31 by reading it, and ran the new failure classifier on real CLI output.
- The release pipeline is now green: `v0.1.38` shipped from the #31 merge.

## Bugs, by priority

### B1 (P0): Claude replies show twice in the chat and are saved twice

**Seen live:** the reply "I can see Google Calendar open on the week of 29 November…" appeared twice. One copy had `streaming: true` until the turn ended. Both are saved to the chat history.

**Cause:** `app/src/main/backends/events.ts` `parseClaudeEvent`:
- streamed text uses id `${api_message_id}-${event.index}`, the real block index;
- final text uses id `${message.id}-${i}`, where `i` is the index in `message.content`.

Claude Code sends **one `assistant` event per content block**, each with a one-element `content`, so `i` is always `0`. I verified this with `claude -p --output-format stream-json --verbose --include-partial-messages`. A message of text then tool_use produces two `assistant` events, `["text"]` and `["tool_use"]`, while the stream events carry index 0 and 1. Whenever a text block isn't block 0 of its message (text after a thinking block or a tool call, which is most agent turns), the final text gets a new id and doesn't replace the streamed bubble.

**Fix:** don't build the final id from the position in the array. Choose one:
- (a) Make the parser stateful per turn. Remember the index from each `content_block_start` (keyed by `api_message_id` plus block type, in order) and give the matching `assistant` text block that index.
- (b) Simpler: when partial messages are on, ignore text in `assistant` events and finalise the streamed bubble on `content_block_stop`/`message_stop`. Use the `assistant` text only if no deltas arrived for that message (a fallback for older CLIs).

**Test:** add a fixture `claude-text-after-tool.jsonl`, built from a real capture of text → tool_use → text in one message, to `app/src/main/__fixtures__/backends/` plus its `.expected.json`. Assert exactly one bubble per text block and none left streaming.

### B2 (P0): the signing certificate is never used, even after you add the secrets

`release.yml` sets `CSC_NAME="$MAC_CERT_NAME"` when `MAC_CERT_P12` is present. But `app/package.json` still has `"mac": { "identity": "-" }`. electron-builder resolves `qualifier || process.env.CSC_NAME` (`node_modules/app-builder-lib/out/codeSign/macCodeSign.js:264`, with `qualifier = config.identity` from `macPackager.js:328`), so `"-"` always wins. Builds stay ad-hoc and updates keep dropping permissions. (Also, no repo secrets are set yet: `gh secret list` is empty.)

**Fix:** remove `"identity": "-"` from `package.json`. Pass it on the command line instead:
- with a certificate: `npx electron-builder --mac --arm64 --publish never -c.mac.identity="$MAC_CERT_NAME"`;
- without one: `-c.mac.identity=-`.

Update `npm run dist` the same way (add `-c.mac.identity=-`, or let it auto-discover a local certificate).

**Check:** after a release with the secret set, `codesign -d -r- Klip.app` prints a `certificate leaf = H"…"` requirement, not `cdhash`.

### B3 (P1): the "Klip was updated, permissions lost" card misses the most common case

`controller.ts` `checkPermissionRecovery()` saves `lastPermissions` **only once, at launch** (it's called from `start()`). On a first install the user grants both permissions *during* the first session, so `lastPermissions` stays `{false,false}`. At the next update nothing counts as "lost" and the card never shows. Also, the chat message says "Open Settings → This Mac → Reset and try again" but has no button. Only the banner is clickable.

**Fix:**
- Also write `lastPermissions` in the `permissionsChanged` callback and after `refreshPermissions()` changes them. Never write it when the probe failed.
- Give the chat message a real action, the same mechanism as `retry`/`offerRemote`, wired to `resetPermissions()`.

**Test:** in a controller test, start with false/false, flip to true/true mid-run, then restart with a new version and false/false. The card must show.

### B4 (P1): failure handling from #27 (4.3) is only half connected

1. **`action` is never used.** `classifyFailure` returns `action` (`sign_in`, `auto_retry_fresh`, `retry_when_online`, `continue`…), but `controller.ts` endTask (~line 1614) reads only `.words`. No **Sign in**, **Continue** or **Use Kiro** buttons appear, and nothing retries.
2. **The stale session is never detected, and the message would be false if it were.** `parseClaudeEvent` still builds the message from `ev.result` (`null`) and drops `ev.errors[]`. The classifier gets `"Claude Code stopped (error_during_execution)."` and returns `unknown`. I ran it on the real output: with `errors` passed, it returns `stale_session` and the words *"Started a fresh conversation…"*, but nothing resets `sessionId` or re-runs. endTask even saves the dead `resumeRef` again. The chat stays broken and would claim it recovered.
   - **Fix:** in `parseClaudeEvent`, include `ev.errors` in the end step (add `errors?: string[]` to `BackendStep`/the end result) and pass it to `classifyFailure`. For `auto_retry_fresh`, call `s.backend.reset()`, clear the chat's `resume`, and re-send `s.lastSend` once (guard against loops with a per-task flag). Only then show the words.
3. **False "signed out".** The patterns `'authentication'`, `'unauthorized'` and `' 401'` match ordinary error text. Classifier output:
   - "Could not open the authentication settings page in Safari" → `signed_out`;
   - "The page said 401 Unauthorized when I tried to load it" → `signed_out`.

   **Fix:** match only the CLI's own auth strings (`please run /login`, `invalid api key`, `not logged in`, `oauth token has expired`, `kiro-cli login`, `codex login`), and only in stderr or the result, never in agent prose. Add negative tests for the two strings above.
4. **The crash sentence is repeated.** A `crash` gives the words "Claude Code crashed. It may have done part of this." Then endTask appends " It may already have done part of this." because `crash` is true. Drop one of them.
5. `stderr: result.cause === 'crash' ? 'crashed' : undefined` passes the literal word "crashed", not the real stderr tail. Pass the backend's actual `stderrTail` (the backends would need to include it in `onEnd`).

### B5 (P1): the screen-context rule from #26 is dead code

`app/src/shared/screen-context.ts` (Layer 1) has tests but **is imported nowhere** outside them. The commit says "Layers 1+4", so only the prompt line changed (Layer 4, `types.ts:99`). In the live turn the model did look, but the panel chat, follow-ups and Hey Klip still have no code-level rule. The quick bar still uses the old `asksAboutScreen`. Also, the model saw *two* likely subjects (Google Calendar and a PrairieLearn homework), asked instead of picking the frontmost, and waited 110 s on ask_user.

**Fix:** finish Layers 2–3 from `docs/27-audit-for-kiro.md` §3.3.
- Call `screenContext()` in `sendPrompt` for plain tasks, prefetch the screen text, and add the intent line.
- Make `asksAboutScreen`/`routeRequest` delegate to it.
- Add a brief line: "When several things are on screen, assume the frontmost window unless the message says otherwise."

### B6 (P2): the app starts with no windows when its data path is long, and never says why

With `KIROGO_USER_DATA` under a long path, `BridgeServer.listen()` failed with `listen EINVAL … /run/bridge.sock`. macOS limits Unix socket paths to 104 bytes. `index.ts:240` `await c.start()` has no catch, so the rejection is unhandled: no overlay, no panel, no dialog, and the process keeps running. In production the path is `~/Library/Application Support/KiroGo/run/bridge.sock`, which breaks only for usernames over ~48 characters. But **any** listen failure (a stale socket owned by another user, a full disk) leaves a silent, empty app.

**Fix:**
- Put the socket in a short private directory: `mkdtemp(join(os.tmpdir(), 'klip-'))` with mode 0700, falling back to `/tmp/klip-<uid>/`. Keep the token files where they are.
- Wrap `c.start()` in try/catch: show `dialog.showErrorBox('Klip couldn't start', <reason>)` and quit.

**Test:** a bridge-server test with a 120-character directory path.

### B7 (P2): "[[needs-remote-control]]" can show in the ghost's bubble while it streams

`endTask` strips the marker once the turn ends, but during streaming the overlay bubble (`renderer/overlay/narration.ts` `plainText`) shows the raw text. The panel and quick bar strip it at render time; the bubble doesn't. **Fix:** call `extractRemoteOffer(m.text).text` in `narration.ts` before `plainText`, and in any spoken path (`voice.ts`/`speak.ts` for talk mode). Add a narration test.

### B8 (P3): the practice offer says macOS "will ask" for permissions that are already granted

`renderer/panel/SetupSteps.tsx:290` always shows "macOS will ask for two permissions when it starts…". In my run both were already on (`permissions: {accessibility:true, screenRecording:true}`). **Fix:** show that block only when `missingPermissions(snapshot).length > 0`, and list only the missing ones.

## Things that worked

- Setup detection: Kiro was correctly reported as signed out (`kiro-cli whoami` → "Not logged in"), and Claude Code was picked automatically.
- Disclosure → "You're set" → Skip to chat.
- Look-only chat: it called observe_screen, read the real screen, and used ask_user with good choices. The question card, receipt ("Done · 1 step") and style unlock all appeared.
- Every Settings section and sidebar page rendered without console errors.
- The release pipeline produces a new versioned release per merge (v0.1.29 → v0.1.38), each marked Latest, with a sha256 file.

## Order to fix, then build

1. B1 (duplicate replies)
2. B2 (signing identity)
3. B4.2 + B4.1 (stale session, failure buttons)
4. B3
5. B4.3–5
6. B6
7. B7
8. B8
9. B5 (larger)

Then run the checks and the build:

```bash
cd app && npm run typecheck && npm test
```

```bash
cd ghost-hands && uv run pytest -q
```

```bash
cd app && npm run dist
```

`npm run dist` writes the DMG to `~/Klip-dist/`. Manual check after building:
- install the DMG;
- ask "how do I do this?" over any app → one reply bubble, not two;
- ask something that makes it call a tool, then reply → no duplicate;
- `codesign -d -r- /Applications/Klip.app` shows a certificate requirement (after B2 and the secrets).
