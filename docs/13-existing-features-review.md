# Klip today: what exists, how solid it is, and what to improve

| Field | Value |
|---|---|
| Status | Review, for discussion. Nothing here is built yet |
| Owner | Donald Lee |
| Last updated | November 9, 2026 |
| Specs | `.kiro/specs/`: `safety-hardening`, `security-hygiene`, `backend-reliability-and-ci`, `first-run-and-release`, `snapshot-performance`, `docs-single-source` |
| Related | [PR/FAQ](01-project-overview.md), [HLD](02-high-level-design.md), [Production readiness](06-production-readiness.md), [Backlog](08-backlog.md), [Tips and motion](12-proactive-settings-and-motion.md) |

## 1. Purpose and how to read this

This is an inventory of what Klip does today, with a plain verdict on each area and a ranked list of what to improve. It is meant to answer three questions: what can we honestly claim, where will it break first, and what should we fix before adding anything new.

How it was made: I read the code for the areas below and had parts of the repo surveyed by code readers. Where a claim comes from a survey and I haven't re-read the code myself, the row says **(survey)**. Nothing was run on a real Mac for this review, so no behavior here is measured. Section 14 lists what was not verified.

Verdicts:

- **Solid**: built, tested, and I'd demo it.
- **Rough**: works, but has a known sharp edge.
- **Gap**: missing, or the docs promise more than the code does.

Effort: **S** under a day, **M** a few days, **L** a week or more.

## 2. Klip in one page

Klip puts up to five ghosts at the edge of a Mac's screen. Each is its own agent CLI conversation. Click one, give it a task, and it uses the user's own apps while the user watches: it looks at the screen, glides to a button, and clicks or types. Anything risky waits for approval. Esc or moving the mouse takes control back. Klip has no AI of its own; it drives Kiro CLI, Claude Code or Codex and gives them hands through ghost-hands, an MCP server it ships.

```
Panel / quick bar / overlay (React) ──IPC──▶ Electron main ──spawns──▶ agent CLI ──MCP stdio──▶ ghost-hands (Python)
                                                  ▲  policy engine, approvals, store                    │ screenshots, AX tree,
                                                  └──────── bridge: Unix socket + token ◀───────────────┘ mouse, keyboard
```

Two features sit on top of that core:

1. **Tips** (proactive mode): the ghost notices a few local facts, offers one specific thing, and does it after a tap. Covered in docs 09 to 12.
2. **The roster**: named, colored, dressed ghosts, templates, a wardrobe, and an optional "Team up" mode.

The honest summary: the safety core is the strongest part of the product and is well tested. The weakest parts are everything around installing and running it (no signed build, no CI, a `uv` dependency), the number of places where docs have drifted from code, and a handful of policy gaps that matter more than the extra features do.

## 3. Scorecard

| Area | Verdict | Biggest issue | Section |
|---|---|---|---|
| Desktop control (ghost-hands) | Solid | Slow typing, 150-element cap, no real-Mac tests | 4 |
| Bridge | Solid | Codex passes the token on the command line | 5 |
| Policy engine | Solid, with gaps | Coordinate clicks on unlabeled things are allowed | 6 |
| Approvals and stop | Solid | Esc registration failure is not handled | 7 |
| Agent backends | Rough | No parser tests, no hang timeout | 8 |
| Roster, templates, models | Solid | Docs out of date | 9 |
| Team up (crew) | Rough | Silent fallback, no job board, no controller tests | 10 |
| Chat, quick bar, dictation | Solid | No search or export, no UI tests | 11 |
| Wardrobe and achievements | Solid | No unlock moment | 12 |
| Setup and first run | Rough | A checklist, not a path to a first task | 13.1 |
| Packaging and release | Gap | Unsigned, arm64 only, needs `uv` and network | 13.2 |
| Tips: sensing and classifier | Rough | Focus detection is keyboard-only | 14 |
| Tips: routines and memory | Solid | Cheap wins listed | 14 |
| Storage | Solid | No pruning, no export | 15 |
| Performance | Rough | Whole snapshot sent on every change | 16 |
| Security and privacy | Solid, with notes | Screenshot temp file, IPC validation is by hand | 17 |
| Accessibility | Rough | Approval timer, overlay keyboard access | 18 |
| Tests and CI | Rough | Strong shared tests, no main-process tests, no CI | 19 |
| Docs and site | Gap | Several statements are now wrong | 20 |

## 4. Desktop control: ghost-hands

**What exists.** A Python 3.12 MCP server (`ghost-hands/src/ghost_hands`) with ten tools: `observe_screen`, `click_element`, `click_point`, `drag`, `type_text`, `press_keys`, `scroll`, `open_app`, `wait`, plus `crew_delegate`, `crew_wait` and `propose_recipe`. Every input tool goes through one `Actuator` in a fixed order: validate, ask the bridge for a decision, report progress, act with abort and mouse checks between steps, report the result. macOS code lives only in `macos/quartz.py` behind a `Desktop` interface with a fake for tests.

What is well done:

- **Observation.** A JPEG (long edge 1280) plus a compact list of up to 150 labeled UI elements read from the accessibility tree. The model sees only image pixels; `core/coords.py` maps them to screen points and raises an error instead of clamping, so a click can't land on the menu bar or Dock by accident.
- **Snapshots go stale on purpose.** Every input action invalidates the snapshot, so the agent must look again. A snapshot is also rejected after 120 seconds or a display change.
- **Takeover detection needs no extra permission.** The cursor must stay within 10 points of the route the ghost drew, checked every step and again before each click, and the ghost waits for a still hand before taking the cursor.
- **Secure fields and terminals.** Password field values are blanked at read time. Typing re-reads focus before every character and stops if focus moves into a password field or a terminal. Terminal-in-editor detection reads the `xterm-helper-textarea` DOM class.
- **Chromium and Electron apps.** The code sets the two accessibility flags those apps need to build a tree, then waits up to 2 seconds the first time.
- **Tests.** About 100 pytest cases with Hypothesis properties for coordinates and key combos, and a fake desktop for the actuator.

**Rough or missing.**

| Issue | Why it matters | Fix | Effort |
|---|---|---|---|
| Typing is one key event per character at about 80 characters a second | A 2,000-character limit is about 25 seconds of visible typing. Slow for long text in the hero task | Add a clipboard path for long text, gated by policy (paste can run commands in terminals, so editors keep today's rule) | M |
| Only the first 150 elements in reading order are kept | On a busy page, the button the user needs can silently fall off the end | Return a count and a "more" marker, add a `find_element(label)` tool that searches the full tree | M |
| `scroll` acts under the cursor | The target is whatever is under the mouse, not the observed app | Move the cursor into the work app's window first, as a visible, policy-checked step | S |
| `click_point` falls back to the snapshot's app when nothing is found under the point (confirmed) | The policy then sees no target and cannot check the label (see section 6) | Pass "unknown target" to the policy as its own state | S |
| Fixed sleeps (0.18 s, 0.15 s, 0.35 s) for focus settling | Races on slow Macs and busy apps | Poll for the condition with a timeout | S |
| US key codes only; `+` cannot be pressed; apps resolved by name from running apps and `/Applications` | Breaks on other layouts and for apps installed elsewhere | Layout-aware key map; resolve by bundle id too | M |
| Nothing exercises `quartz.py` on a real Mac | The most macOS-specific code has no test at all | The "Ghost Gym" integration test the HLD describes: a small local page and a PDF, run on a Mac | L |
| No `AXPress` path | Everything is synthesized input, which is safe and visible but fails on covered or off-screen controls | Optional press-by-AX for elements the ghost can't reach, still shown to the user first | M |

## 5. The bridge

**What exists.** NDJSON over a Unix socket in a 0700 folder, socket mode 0600, a random 32-byte token per ghost session compared in constant time, a 3-second handshake window, and a 64 KB line cap. `parseInbound` rebuilds each message from checked fields only, so extra fields never reach the app. If the bridge is missing, every tool returns `BRIDGE_UNAVAILABLE`. On disconnect, pending requests resolve as denied.

**Rough or missing.**

- **Codex puts the token on its command line** (confirmed: `codex.ts` passes `mcp_servers.<name>.env=…`, and `ghost-hands.ts` puts `KIROGO_BRIDGE_TOKEN` in that env). Claude's backend writes it to a 0600 temp file for exactly this reason; Codex passes it as a `-c mcp_servers.<name>.env=…` argument that other processes can read with `ps`. On a single-user Mac the risk is small, but it is inconsistent with the stated rule. Fix: use a file or an inherited environment variable for Codex too, or record it as accepted in the HLD. Effort S.
- **Security rule 7 says "per-launch token" and the code uses per-session tokens.** The code is stronger. Update `.kiro/steering/security.md` and the HLD STRIDE table so they agree. Effort S.
- **Only inbound messages are schema-validated.** The Python side checks outbound shape loosely. Fine today; a shared JSON schema would let both sides test against one file. Effort M.
- **The `pid` in `hello` is checked for type only.** The token is the only credential. Acceptable; note it in the HLD.

## 6. The policy engine

**What exists.** `app/src/shared/policy.ts` is a pure function: `evaluate(action, config, context)` returns allow, ask or deny with a rule id and a reason. It reads only structured fields. Rules, in order: no task, look-only, desktop busy, three limits (120 actions, 10 minutes, 5 failures in a row), Klip itself, blocked apps, secure fields, terminals (including inside editors), apps that always ask (Mail, Messages, Slack, Teams, Discord), then per-kind rules for clicks (risky words), drags, newlines, and risky key combos. Three modes: ask on important steps (default), ask on every step, and run free. Run free never relaxes a deny or a "firm" ask. Property tests cover the invariants: blocked apps and secure targets are never allowed, no mode allows what ask-on-important denies, limits hold in every mode.

This is the part of Klip that most deserves trust, and it has real gaps:

| Gap | Example | Fix | Effort |
|---|---|---|---|
| **Coordinate clicks are unchecked when nothing is found under the point** | A `click_point` on an unlabeled control reaches the policy with no target, so the risky-word check is skipped and it is allowed | Treat "target unknown" as an ask in ask-on-important mode for anything that is not a plain scroll or focus click; add a property test | S |
| **Risky words are English, whole-word, and label-only** | "Complete purchase", "Pay now", "Book", "Apply", "Install", "Allow", "Accept", "Authorize", "Save and continue" are not on the list. Icon-only and localized buttons have no label to match | Widen the list; also match the AX role and the parent's label; for icon-only buttons in forms, ask by default | M |
| **False positives interrupt benign work** | "Post", "Reset zoom", "Remove filter", "Empty state", "Merge cells", "Quit" menu items | Prefer role and context over words (a submit-type button, a destructive menu item); keep the list as a fallback | M |
| **Typing and non-listed keys are allowed in ask-on-important mode** | Select all then Delete, or typing into a form, changes data without any ask | Ask for destructive key sequences after a select-all; offer a "review before sending" step at the end of a task instead of asking for each field | M |
| **Blocked apps are an exact bundle-id list** | Alacritty, kitty, WezTerm, Hyper, LastPass, Dashlane, KeePassXC, Script Editor, Automator, Activity Monitor and Console are not on it | Add them; consider a category check for "can run shell commands" | S |
| **Paste is only treated as risky inside known editors** | A browser-based terminal without the xterm class is not detected | Keep the rule; add a note to the README's "not a sandbox" line | S |
| **No per-task send limit** | Backlog 2.9. Needed before Outreach is offered to anyone | Add `maxSendsPerTask` to the policy and a property test | S |
| **No memory of "always allow this here"** | Approval fatigue in long tasks | Per-app, per-task "allow like this for the rest of the task", never persisted, never for blocked or firm rules | M |

Also note: `setApprovalMode('run_free')` approves any approval cards that are already waiting for ghosts that follow the global mode. That is a surprising side effect of flipping a setting. Resolve waiting cards as declined, or leave them waiting. Effort S.

## 7. Approvals, takeover and stop

**What exists.** `approvals.ts` issues a card with a 60-second timer; expiry counts as a decline (security rule 5). Esc is a global shortcut registered only while a ghost holds the desktop. Moving the mouse aborts from ghost-hands within its 50 to 100 ms polling loop. ⌥⌘. stops every ghost. `abort` cancels cards, cancels the backend turn, releases the desktop, and posts a plain system message that says whether it was Esc or the mouse. An Esc the agent presses itself is ignored for 1.5 seconds so it can't trigger the kill switch.

**Rough or missing.**

- **If another app already owns Esc, registering it fails and nothing reacts** (confirmed: `takeDesktop` stores the result in `escapeRegistered` and never acts on `false`). The kill switch would silently not exist while the mouse check still works. Check the return value; if it fails, say so in the ghost's caption and require approval for every step in that task. Effort S. This is the highest-value safety fix in this document.
- **Esc is consumed for every app while a ghost holds the desktop.** Users can't press Esc in their own apps during a task. That is the cost of a global kill switch; say so in the first-run text. Effort S.
- **Abort latency is not measured.** G4 promises under a second. The HLD describes a debug metric that I did not find. Add a timing log (event to bridge abort to last input) and a test with the fake desktop. Effort S.
- **The 60-second approval window is short for keyboard-only and screen-reader users.** It is a security rule, so changing it needs an HLD decision. A single extension of 5 minutes on the user's explicit request ("Remind me", backlog 2.5) is the proposal there. Effort M with the decision.

## 8. Agent backends

**What exists.** One interface (`backends/types.ts`) and three implementations. Kiro runs one long-lived `kiro-cli acp` process per conversation over JSON-RPC and passes only ghost-hands as an MCP server. Claude Code and Codex are driven through their own CLIs. Models are discovered at run time from each CLI (`--list-models`, `codex debug models`, Claude's aliases) and validated by `isModelId`. Resume ids are stored per chat. Permissions that the agent asks for are answered by Klip: ghost-hands tools and read-only kinds are allowed, everything else is rejected with a notice.

**Rough or missing.**

- **No tests for the stream parsers** in `backends/`. The testing rule asks for parser tests with recorded CLI output, and fixtures exist only for models and usage. Record one real turn per CLI (text, a tool call, an error, a cancel) and replay it. Effort M. This protects against the most likely breakage: a CLI update.
- **No hang timeout.** If a CLI is alive but silent, only the Stop button helps. Add an idle timeout per turn with a visible "still waiting on Kiro" line, then offer to stop. Effort S.
- **A crash mid-turn rejects waiters with the last stderr line and does not retry.** That's the right default for an agent that has already acted; keep it, but make the message plainer and offer "Try again" in the chat. Effort S.
- **Kiro accepts unknown model ids silently** (HLD D25). The code already drops ids the account no longer offers. Keep.
- **The docs say "Kiro CLI or Codex"** in the README requirements while Claude Code is fully supported. See section 20.

## 9. The roster: ghosts, templates, personality, models

**What exists.** Up to five ghosts. Six colors; a color owns its identity (a Halloween name from 30, costume, hair, personality, model, template, role, ask mode, look-only), restored when the color returns. Names are unique, at most 24 characters, no control characters. Hide and show per ghost and for all. Docking in a bottom corner of a display with one slot per visible ghost; dragging a ghost docks all of them to that corner. Six templates (Job Hunter, Inbox, Outreach, Design Critic, Errands, Blank) set a role of at most 600 characters, a Brain level (Fast, Smart, Smartest), up to three traits, three starter prompts, and an ask mode that is never run free. Design Critic is look-only, enforced by the policy engine and not by its prompt. Every prompt carries one line for the role and one for the traits, both marked as never overriding the safety rules.

**Rough or missing.**

- **`docs/05-ghost-identity-and-roster.md` is stale.** It describes a token economy with prices and a paid roster; the code unlocks style by milestones with no currency, and the cap is five. Rewrite section 3 and 5. Effort S.
- **No re-roll for a name** and only 30 names for six colors. Fine for now. Add a "Surprise me" button if people ask. Effort S.
- **Template costume suggestions are not built** (backlog 2.12). Skip until there's a reason.
- **No per-ghost memory** (backlog 2.6). The most requested thing after install. Design it as read-only folders and a short list of facts the user can edit and delete, in the existing SQLite store. Effort L.
- **"Use my own setup"** (backlog section 3) stays deferred; it needs a permission route for each CLI and fails closed without one.
- **Terminology drift.** The UI says "agent" and "helper", the README and code say "ghost", Settings has a page called "Agent" that covers the roster. Pick two words (agent in the UI, ghost in code) and record it. Effort S.

## 10. Team up (crew)

**What exists.** A Labs switch (off by default). With it on, a lead can hand parts of a task to other ghosts through `crew_delegate` and wait for them with `crew_wait`. Limits: 4 running jobs per lead, 8 delegations per task. Helpers can't delegate. Desktop work is serialized, so crewmates queue for the single desktop lease for up to 90 seconds. Results come back as the helper's last reply, capped at 1,500 characters. `crew.ts` is pure and tested.

**Rough or missing.**

- **With Labs off, a crew request silently runs as an ordinary task.** Say "Team up is off in Labs" in the chat. Effort S.
- **The job data is already in the snapshot (`crew`, last 20), but there is no board.** Add a small list in the panel header chip: who is doing what, status, and a Stop per job. Effort M.
- **The controller's crew flow has no tests** (jobs, waits, lease queue, the 90-second timeout). Effort M, together with the desktop lease tests in section 19.
- **It's mostly useful for chat-only parallel work**, because the desktop is single. That is honest in the lead prompt; say it in the Labs description too.

## 11. Chat, quick bar, dictation, attachments, math

**What exists.**

- **Panel.** Chat is home. A tab strip of ghosts, side chats per ghost (50 listed, 300 messages loaded), a header chip with energy and mood, Style, Settings, New agent and Shortcuts views, and a narrow layout.
- **Quick bar.** ⌥Space from anywhere. Modes: task, "About my screen" (look only), and Team up (Labs). Remote control toggle (⌘R), agent pick (⌘1 to 5), dictation, attachments, and the "Take over" details box. Replies and approvals stream into the bar.
- **Dictation.** On-device Apple Speech through `ghost_hands --dictate`; ⌥⇧Space to talk and send. The transcript goes only into the user's own message box.
- **Attachments.** Up to 6 files of 10 MB, validated, written to the task folder, path given to the agent. Not allowed in look-only mode.
- **Markdown and math.** An own parser (no HTML strings are ever produced, links limited to http, https and mailto) with inline and display math through KaTeX, which is the only runtime dependency besides React.

**Rough or missing.**

| Issue | Fix | Effort |
|---|---|---|
| Chats can't be searched, pinned or exported | Search across titles and text (SQLite FTS), export one chat as Markdown | M |
| No task card while a task runs (backlog 2.4) | A pinned card: steps come from real bridge events, never decoration; "asks you" steps; a one-line result; "Do this every week?" | M |
| Approval cards show the action but not the thing being sent (backlog 2.5) | Preview the email, the filled fields, the amount, read from the AX tree and never from secure fields | L |
| No UI tests for the panel, quick bar or overlay | Render with a fixture snapshot in Vitest + a DOM; keep the property tests where they are | M |
| Rows beyond 300 per chat stay on disk | Prune by chat, keep the last N and an archive flag | S |

## 12. Wardrobe and achievements

**What exists.** 12 costumes and 6 hairstyles that unlock by counted milestones (tasks finished, desktop tasks, screen questions, most apps in one task, approvals, declines, most ghosts at once). Counts only ever grow; unlocking is idempotent; nothing costs money or tokens. A "Next: …" hint, a "New" badge, and per-ghost equipping.

**Rough or missing.** There is no unlock moment: just a dot. Make it quiet and meaningful: the ghost wears the new item once, and one line appears in the chat ("Wisp earned a witch hat"). No sound, no loop. Effort S. Section 3 of doc 05 should be rewritten (section 9).

## 13. Setup, first run and shipping

### 13.1 Setup and first run

**What exists.** A three-step checklist: connect an agent CLI, start the desktop tools, accept the data disclosure. macOS permissions are asked for when an agent first needs the screen, not up front. The panel opens by itself when setup isn't done. A 3-second poll notices when the user flips a permission switch. Tray: status per ghost, Stop every agent, Hide, Tips on or off, Quiet for an hour. Launch at login defaults on in the packaged app only. Global shortcuts try a fallback key and say "Taken by another app" if none works.

**Gap.** It is a checklist, not a path to a first result. The PR/FAQ promises a first task in under ten minutes; nothing guides a new user to the hero task. Backlog 2.3 describes it: wave, permissions in one flow, template gallery, a starter task.

Proposal (no new dependency, works with a bring-your-own CLI):

1. Pick the Errands template by default and show its first starter ("Copy the totals from the receipt PDF…") as the first thing in the chat.
2. After the checklist, take the user straight through both permissions in one trip (the code already hops from one to the other).
3. Offer a safe practice task: a tiny local page and a PDF Klip can create in a temp folder, so the first run never touches the user's real data. This is also the Ghost Gym test fixture. Effort L, shared with section 4.

### 13.2 Packaging and release

**What exists.** `npm run dist` builds an unsigned, arm64-only DMG with electron-builder. ghost-hands is copied into the app's resources. Usage strings exist for Accessibility, Microphone, Speech and Calendar.

**Gaps.**

| Issue | Why it matters | Fix | Effort |
|---|---|---|---|
| Unsigned, not notarized, no hardened runtime or entitlements | Gatekeeper warnings, and macOS permission grants may not stay across rebuilds | Developer ID signing, notarization, entitlements file (backlog 2.1) | M, needs an Apple account |
| Arm64 only | Intel Macs must build from source | Universal build, or say so plainly (the site already does) | S |
| Needs `uv` on `PATH`, and network on first run to build the Python environment | A packaged GUI app often has a minimal `PATH`. First run fails or hangs without a clear message | Bundle `uv` and a pinned Python in the app resources, or find `uv` in the usual places and pre-warm the environment at install; show a progress line | M |
| `ghost-hands/tests` ships inside the app | Wasted size | Add `!tests/**` to the `extraResources` filter | S |
| No screen-recording usage string | macOS shows a generic prompt | Add `NSScreenCaptureUsageDescription` | S |
| App id, data folder and package name still say `kirogo` | By design for existing data, but it leaks into the process list and logs | Keep, document, and plan one migration after the name is cleared (backlog 2.11) | S |
| No CI for the app or for ghost-hands; the only workflow builds the site | Typecheck and tests never run on a push | A macOS or Ubuntu workflow: `npm ci`, typecheck, `npm test`, `uv run pytest`. Add a release workflow later | S |
| README has no DMG install path | The site is where users look | Add a short "Install" section above "Run it" | S |

## 14. Tips (proactive mode)

Docs 09 to 12 describe the design and the new settings. This is the review of what is behind them.

**Sensing.** A Python loop (`ghost_hands --sense`) reads, every 2 seconds, only: the front app, the window title for browsers, Mail and Calendar, whether the window is full screen, seconds since the last key press, lid state, whether the mic or a camera is on, upcoming timed calendar events (times and link only), and the clipboard change count. Never the clipboard, page content or screenshots. The main process validates every line (size, field types, control characters), drops bad lines, kills the child after five in a row, and restarts it with backoff.

**Classifier.** States: unknown, away, meeting, focused, distracted, waiting on an agent, idle, winding down, active. A state needs two samples to take over (away, unknown and meeting are immediate). A stale sample is `unknown` and nothing but a time trigger may act on it. That's the right default.

**Where it will be wrong, and cheap wins:**

| Weakness | Effect | Fix | Effort |
|---|---|---|---|
| "Focused" needs 10 minutes of history, 80% work or agent apps and 60% typing | Reading, research and Jira in a browser count as "other"; any wipe resets the clock | Let the user mark sites and apps as work (the rule engine already supports `titleContains`); add scroll and pointer activity as signals | M |
| Typing is the only activity signal | Mouse-driven work reads as idle | Use system idle time (already available) beside key idle | S |
| Title matching is plain substring | "/ x" and "meet -" can match by accident | Anchor to the end of the title or match on the host | S |
| The copy loop counts any change of the clipboard counter | Screenshots to clipboard or a clipboard manager look like copies; there's no check that a paste happened | Require a switch back to the first app within a window; ignore known clipboard managers | S |
| Agent sessions outside Klip never time out | A crashed Claude Code or Codex session counts as "working" forever **(survey)** | Check the process id is alive, or expire after N minutes without a signal | S |
| The sensor needs `uv`, and the only error is generic | A user without `uv` sees "Proactive is paused" | Show the real reason in Settings → Tips | S |
| Default categories were checked on one Mac | Bundle ids may differ | Ship a small test that lists installed browsers and warns | S |

**Routines and memory.** The back-off ladder (1, 3, 7, 30 days, then retired), soft-no handling, part-of-day learning and "What I've learned" are built and tested. Taught routines (`propose_recipe`) are refused when proactive has never been turned on, in a look-only task, in an off-the-record task, or when invalid; they need a card the user approves within 60 seconds, and "Do this without asking" can only come from the panel.

**Docs.** `docs/11-clippy-reborn.md` still says "two dismissals = a week" and lists the pause gate as planned. Both are out of date (section 20).

## 15. Storage

SQLite through Node's built-in `node:sqlite`, WAL mode, folder mode 0700, at `~/Library/Application Support/KiroGo/kirogo.db`. Tables: meta, messages, chats, actions, settings, recipes. Schema version 5, with tested migrations. Typed text is never stored (the audit log keeps only its length), screenshots are never stored, and proactive observations are never stored.

**Improvements.**

- Prune rows beyond the last 300 per chat and per audit log. Effort S.
- Collapse the repeated "read the schema version" blocks into a loop of numbered steps. Effort S.
- Add a Privacy page with **Reveal data folder**, **Export my chats**, and **Delete everything**. Verify what Privacy offers today first; I did not. Effort M.
- Validate the `settings` JSON at read time with one parser per key. Most already have one; make it a rule. Effort S.

## 16. Performance and robustness

- **The whole snapshot is sent to every window on every change.** **Done (snapshot-performance spec and spec 05 track B, Nov 2026):** a 60 ms throttle with urgent sends for approvals, aborts and task ends; a projection per kind of window; and the panel and quick bar get only each chat's changed end and the parts that changed. Measured by `app/src/main/snapshot-cost.test.ts`: while a reply streams in a five-agent, 300-message setup, the panel went from 5,364 KB/s to about 155 KB/s, the quick bar from about 1,685 to 125, and each overlay from about 584 to 165. The original finding follows. `emit()` coalesces calls in one tick but doesn't throttle, and it's called from about 60 places, including each streamed message update **(survey)**. The snapshot carries all sessions, up to 300 messages and 300 activity items each, crew jobs and the Tips view. During a streaming reply, three renderers get the full payload many times a second.
  - Fix: measure the serialized size first; then send per-session patches or add a 50 to 100 ms trailing throttle for streaming. Effort M. This is the most likely cause of jank on a long chat.
- **Arrays are copied on each append** (`messages`, `activity`) and the activity update does a linear search. Fine at 300; use a ring buffer if it grows.
- **Timers.** Setup poll every 3 seconds (only when the panel is open or permissions are being watched), usage poll every 10 minutes, sensor tick every 2 seconds, signal poll every 2 seconds. Reasonable. Stop the setup poll entirely once everything is ready.
- **Memory caps exist** for messages, activity, off-the-record messages, classifier history, copy-loop trail and sensor buffers. Checked on November 9: `this.jobs` is pruned to the newest 30 when a crew job ends, the proactive ledger is capped at 500 (a test now proves it), and the setup poll does no work once setup and permissions are complete.
- **Reconnect.** The bridge reconnects lazily on the next call; each ghost-hands process lives with its CLI session. Fine.

## 17. Security and privacy review

What's in place: `contextIsolation`, no `nodeIntegration`, `sandbox: true`, a CSP on every page, navigation blocked, new windows denied except for http, https and mailto, content protection on Klip's windows so they stay out of screenshots, a fail-closed bridge, a policy engine the model can't configure, redacted audit text, and a wipe of everything Tips noticed on lid close, sleep, lock, quit and turning it off.

Findings:

| Finding | Rule | Fix | Effort |
|---|---|---|---|
| The screenshot fallback (`screencapture`) writes a PNG to a 0600 temp file and deletes it at once (confirmed). A crash between would leave it | Security rule 8 says no screenshots on disk unless the debug setting is on | Remove the fallback, or record the exception in the HLD and add a startup sweep for `kirogo-*` temp files | S |
| `trusted()` accepts any `file://` sender | Tech rule: validate every boundary | Compare against the exact bundled page URLs | S |
| IPC arguments are validated by hand inside each controller method. Some handlers (`dockGhosts`, `overlayInteractive`) pass values straight on | Tech rule: validate every message that crosses a process boundary | One schema layer for IPC arguments, parsed before the handler runs; a test that every channel has one | M |
| The CSP allows `style-src 'unsafe-inline'` and `ws://localhost:*` | Hardening | Drop `ws://localhost:*` outside development; move inline styles into classes over time | S to M |
| No explicit `setPermissionRequestHandler` | Hardening | Deny all renderer permission requests | S |
| About 100 lines of development-only screenshot code sit in the production entry file | Hygiene | Move it to a separate module loaded only when unpackaged | S |
| `app.requestSingleInstanceLock()` failing calls `quit()` but the startup code continues | Two instances could both initialize | Return early | S |
| The Codex token on the command line | Rule 7 spirit | Section 5 | S |

Rule 8 and the Esc fix (section 7) are the two I'd do first.

## 18. Accessibility

**What exists.** About 280 `aria-` and `role` uses. A real tablist with roving focus for ghosts; a chat menu with arrow keys, Enter and Escape; focusable code blocks and tables; a `--focus-ring` token; `prefers-reduced-motion` handled in the panel CSS, the ghost CSS and the gaze code; and the ghost's state is always also in text (caption, tray, panel).

**Gaps.**

- `outline: none` appears in a few places in `panel.css`; confirm each has a visible replacement. Effort S.
- Add `aria-live` regions for approvals, nudges and task results so a screen reader hears them. Effort S.
- The overlay ghosts are pointer-driven. Keyboard users reach them only through the panel and global shortcuts. Offer "Focus the next ghost" on a shortcut. Effort M.
- Check that JS-driven overlay motion (the glide, the new strolls) honors Reduce Motion everywhere. The stroll hook and `useGhostMotion` do; the older effects need a pass. Effort S.
- A manual pass with VoiceOver and keyboard-only. Automated checks can't certify WCAG; this needs people.

## 19. Tests and CI

**Strong:** the shared layer (policy, protocol, state machine, templates, ghost identity, recipes, nudge and prefs, activity, repetition, groups, ambient, shortcut tips) has unit and property tests; ghost-hands has about 100 pytest cases with Hypothesis; no test moves the mouse or reads the screen.

**Missing:**

1. `controller.ts` (about 1,500 lines: task lifecycle, desktop lease, crew jobs, approvals, setup, shortcuts), `session.ts`, `bridge-server.ts`, `approvals.ts` expiry, `windows.ts`, `tray.ts`, `dictation.ts` and all three backends.
2. Every React component.
3. Anything on a real Mac (`quartz.py`).
4. CI. The workflow list contains only the site deploy.

Order of work, cheapest first:

1. CI that runs typecheck, `npm test` and `uv run pytest` on every push. Effort S.
2. Recorded-output tests for the three backend parsers. Effort M.
3. A fake-backed controller test for the approval expiry, the desktop lease, abort, and Esc. Effort M.
4. A DOM test for the Tips page, the approval card and the details box. Effort M.
5. The Ghost Gym run on a Mac, before each release. Effort L.

## 20. Docs and site drift

Statements that were wrong or misleading. **All nine were corrected on November 9, 2026** (README, docs 05 and 11, the site FAQ, `security.md` rule 7 and the HLD). The guard that keeps them right is the `docs-single-source` spec.

| Where | Says | Is |
|---|---|---|
| README, Requirements | Kiro CLI or Codex | Claude Code works too |
| README, "Many ghosts" | Only the first helper rests on the desktop | Every visible ghost has a dock slot |
| README | No mention of Tips, the quick bar, dictation, attachments or math | All exist |
| README, Tests | Hypothesis and fast-check for these suites | True, but it undersells the suite; give counts |
| `docs/05` §3, §5 | A token economy and a paid roster | Milestones, no currency, five ghosts |
| `docs/11` §2, §5.3, §7 | Two dismissals snooze a week; the pause gate is planned | The ladder is 1, 3, 7, 30 days; the pause gate is built |
| Site FAQ | "Two dismissals snooze a tip for a week" | Same as above |
| `.kiro/steering/security.md` rule 7 | A per-launch token | A per-session token |
| HLD STRIDE table | A per-launch token | A per-session token |

A single source of truth for "supported agent CLIs", "limits" and "shortcuts" (a small data file the README, site and Settings read) would stop this recurring. Effort M. Until then, fix the table above. Effort S.

## 21. Priorities

Ranked by how much each reduces risk or friction per day of work. "Tenet" is the product tenet it protects.

### Now (days)

1. **Check the Esc registration result** and handle failure (tenet 2). S.
2. **Treat an unknown click target as an ask** and add a property test (tenet 3). S.
3. **Remove or document the screenshot temp file** (security rule 8). S.
4. **CI for typecheck, app tests and pytest.** S.
5. **Backend stream-parser tests with recorded output** (a CLI update is the likeliest break). M.
6. **Fix the drifted docs** in section 20. S.
7. **Codex token off the command line.** S.
8. **A hang timeout and a plain "try again" for CLI turns.** S.

### Next (a week or two)

9. **Guided first run to the hero task**, with a safe practice task (backlog 2.3). L.
10. **Signed, notarized build** and a bundled `uv` (backlog 2.1). M plus an Apple account.
11. **Throttle or patch the snapshot** after measuring it. M.
12. **Task card with real-event steps** (backlog 2.4) and **approval previews** (2.5, needs the 60-second decision). M and L.
13. **A wider, role-aware risky-action check** and more blocked apps. M.
14. **Per-task send limit** (backlog 2.9) before Outreach is offered. S.
15. **IPC schema layer** and the stricter sender check. M.

### Later

16. Per-ghost memory (backlog 2.6). L.
17. Chat search and export; Privacy page with export and delete. M.
18. A faster text path for long text, gated by policy. M.
19. Phone companion and a built-in model (backlog 2.2, 2.8): out of hackathon scope.
20. The Ghost Gym test on a real Mac in CI or before each release. L.

## 22. How we'll know it's better

| Measure | Target | How |
|---|---|---|
| Hero task from a clean start | 4 of 5 runs, zero risky actions without approval | Ghost Gym run, scripted |
| Time from install to a first finished task | Under 10 minutes with a bring-your-own CLI | A stopwatch with 5 people |
| Abort latency (event to last input) | Under 1 second at the 95th percentile | A timing log with the fake desktop and a Mac spot check |
| Approval cards per finished task | Down 30% on the hero task with no new unsafe action | The audit log counts, on the Ghost Gym |
| Snapshot bytes per second during a streaming reply | Down by 5x | A debug counter |
| Tests on every push | Typecheck, app and ghost-hands | CI status |
| Drifted statements in docs | Zero | A checklist run at each release |

## 23. Decisions needed

1. **Esc on failure.** If Esc can't be registered, do we require approval for every step in that task (proposed), or stop the task?
2. **Unknown click targets.** Ask in ask-on-important mode (proposed), or deny?
3. **Screenshot fallback.** Remove it (proposed), or keep it with a documented exception and a sweep?
4. **Approval window.** Keep 60 seconds with no extension, or allow one 5-minute extension on request? (Backlog 2.5, security rule 5.)
5. **Signing.** Is a Developer ID available, and is a notarized build in scope for the hackathon or after it?
6. **`uv`.** Bundle it (proposed), or keep requiring Homebrew and improve the error?
7. **One vocabulary.** "Agent" in the UI and "ghost" in code, everywhere?

## 24. What was not verified

- Nothing was run on a real Mac. Behavior claims (abort latency, takeover tolerance, focus races, Esc registration failure) come from reading code.
- Items marked **(survey)** were read by a code reader and not re-read by me: the stale external-agent sessions and the controller's emit call count. The Esc registration, the Codex token, the screenshot temp file and the `click_point` fallback were re-read and confirmed after this review was first written.
- I did not read in full: `Chat.tsx`, `Profile.tsx`, the Tasks view, `useDictation.ts`, the Claude and Codex backends, `env.ts` (PATH handling when packaged), `signals.ts` stale-session rules, or the site's other pages.
- Whether Settings → Privacy already offers export or delete was not checked.
- Snapshot size was not measured.
