# Habit memory: Klip learns how you use your Mac, and you can edit what it knows

Status: **built, UI included (section 3.4); the Devpost writeup and video are left.** HLD decision: D68. Built: the UI rename and Schedule it (section 2), the pure logic in `shared/habits.ts`, `habits-file.ts`, `habits-offers.ts` and `habits-view.ts`, the main process in `main/habits/` (log, habits.md with tombstones, service, pact v2, the site watch list, the dev seed), wired into the controller (run records with why and where, user messages for "same request, again") and the proactive service (offers through `allowNudge`, answers into preference memory, the proactive wipe), and the renderer: What Klip knows, the habits.md editor, the offer bubble, Make a Routine with Write it for me, and the Last run line. Decisions recorded while building: visits are logged sparingly (only the lines of a detected back-and-forth, at most once per app pair per part of day); "Not now" counts only toward soft nos, not against confidence; a time before 05:00 belongs to the previous day; tombstones and Rules only make Klip quieter; a habits.md that doesn't parse stops all offers and is never written over. Builds on proactive mode (`docs/09-proactive-mode-hld.md`, `docs/10-proactive-mode-lld.md`), preference memory (`docs/11-clippy-reborn.md` section 5, `shared/prefs-memory.ts`), copy-loop detection (`shared/repetition.ts`), routine files (D55, `docs/16-routine-files.md`) and actions (D64, `docs/17-actions.md`). Spec for Kiro: `.kiro/specs/habit-memory/`.

## 1. The idea

Clippy guessed from a keyword and never got better. Klip should notice what you actually do, get better at helping over weeks, and show you everything it believes about you in a file you can read and change.

Three things:

1. **It offers to save repeated work.** Do the same job a few times and Klip asks once: "You've done this 4 times. Make it a Routine?"
2. **It offers to run a Routine at the right moment.** You're on the site a Routine was built for, at the time of day and weekday you usually run it, and you haven't run it yet. Klip asks: "It's Monday morning and you're on the dashboard. Run Weekly report?"
3. **It remembers, and you own the memory.** Every run is recorded with when, why and where. Klip turns that into plain sentences in one Markdown file, `habits.md`. You can edit it, delete a line to make Klip forget that pattern, or write rules ("never suggest anything on my bank").

This is the thing a vendor assistant can't copy: Claude, ChatGPT and Kiro don't watch your whole desktop, and none of them can show you a file of what they've noticed.

## 2. Naming change (user-facing words only)

| Today (UI) | New (UI) | What it is |
|---|---|---|
| Actions (D64) | **Routines** | A saved task you run with Run now. No schedule. |
| Routines (D55) | **Scheduled** | A routine that runs by itself at a time, on wake, or when asked by a trigger. |

- Code, file formats, folders, IPC channels and decision numbers keep their names (`actions/`, `routines/`, `RoutineFiles`). Only words people read change. This keeps the diff small and the old files working.
- "Make this a Routine?" creates a file in `actions/` (no schedule). A Routine row has **Schedule it**, which copies it to `routines/` with a `schedule` line. Scheduled rows have **Run now**.
- The vocabulary test (`main/ui-words.test.ts`, D44) is updated in the same change: the banned/preferred word list gets "Routine" and "Scheduled" with the meanings above, and "Action" stops being a UI word except in policy text ("an action the agent takes"), where it already means something else. See open question 1.
- Docs 16 and 17 get a one-line note at the top: "Called Scheduled / Routines in the UI (D68)."

## 3. What Klip records

Two layers. The first is raw and small; the second is the readable file.

### 3.1 The log (on disk, facts only)

`<userData>/habits/log.jsonl`, mode 0600, one line per event, kept 90 days then dropped. A line has only these fields:

| Field | Example | Notes |
|---|---|---|
| `at` | `2026-11-16T09:04` | Local time to the minute, plus the weekday is derived |
| `kind` | `routine_run`, `offer_shown`, `offer_answer`, `visit` | |
| `routine` | `weekly-report` | The routine's id, never its text |
| `why` | `manual`, `schedule`, `offer`, `quick_bar`, `hey_klip` | Why it ran |
| `where` | `app:com.apple.Safari`, `site:Gmail` | A bundle id, or a **site label from the watch list** (for example "Gmail"). Never a URL, a path or a window title |
| `answer` | `accepted`, `dismissed`, `later`, `never`, `ignored` | For offers |
| `outcome` | `done`, `stopped`, `failed` | For runs |
| `secs` | `210` | How long a run took |

**Never recorded:** window titles, page text, keystrokes, clipboard contents, screenshots, prompts, answers typed into Inputs, file names. A run refers to chats and notes by id; it does not copy them. The sample window titles that proactive mode reads stay in memory and are still wiped on lid close (proactive tenet 3 is unchanged for them).

### 3.2 `habits.md` (the file you edit)

`<userData>/habits/habits.md`. Klip writes it from the log; you may edit it in Klip's editor (the same editor as routine files) or in any editor.

```markdown
---
updated: 2026-11-16 09:30
---

## Rules
<!-- Yours. Klip obeys these and never rewrites them. -->
- never suggest on: Chase, Wealthfront
- quiet: weekdays before 09:00
- max offers per day: 2

## What Klip noticed
<!-- Klip rewrites this section. Delete a line to make Klip forget it. -->
- [h-3f2a] You run "Weekly report" on Monday mornings, usually in Gmail. 6 runs, last Nov 9. It started as an offer you accepted.
- [h-91bc] You paste between Preview and the expense form about once a week, afternoons.
- [h-c07d] You usually say no to the email check in the morning. Klip only offers it after 12:00.

## Routines you run
- Weekly report: 6 runs, 5 done, 1 stopped. Last run Nov 9 from the quick bar.
```

Parsing and safety are the same as routine files: unknown headings and keys reject the file (the error names the line), 20 KB at most, no control characters, and anything shaped like a secret rejects the whole file (`secretLine` in `shared/doc-file.ts`). **Rules** is yours: Klip never edits it. **What Klip noticed** and **Routines you run** are Klip's: each save replaces them from the log. A line you delete from "What Klip noticed" becomes a *tombstone* (its id is stored in the store, not in the file): the pattern is never offered again until you press **Forget the forgotten** in Settings.

### 3.3 Where it lives in the UI

- **Settings → Proactive → What Klip knows** replaces "What I've learned": the same per-tip lines from preference memory (kept, they already work), the habits above, **Edit habits.md**, **Show the folder**, **Forget everything** and **Turn habit memory off**.
- Each Routine row shows one extra line from the log: "Last run Mon 9:04 from the quick bar, in Gmail."
- Each offer's bubble has a small "Why am I seeing this?" that shows the one log summary it came from.

### 3.4 What the UI looks like (built)

- **Settings → Assistant → Suggestions → What Klip knows** (`renderer/panel/HabitMemory.tsx`), below "What Klip helps with". A heading with one line of scope: "For all agents. It all stays on this Mac." Its own **Habit memory** switch, separate from the Assistant switch.
  - **Off:** one sentence on what it does, and the switch. Nothing else.
  - **First turn-on:** the pact (v2) in a dialog over the panel (`HABITS_PACT` in `main/habits/pact.ts`): the title, exactly the logged fields, what is never written down, the site names it may use, and where it lives; **Not now** or **Turn on**. Esc is Not now. Focus starts on the dialog, not on Turn on, and Tab stays inside it. The dialog is solid, not glass, so the page doesn't show through the words.
  - **On:** the switch's line becomes the status: "Knows 6 runs, 2 habits. Updated Nov 13, 2:48.", led by "Paused: …" while the menu-bar Pause is on, and followed by "Offers wait until the Assistant is on." when it is off. Then **What Klip noticed**, one plain sentence per line of habits.md, each with **Forget** (it deletes that line and saves, so it becomes a tombstone); the **habits.md** row with **Show the folder** and **Edit habits.md**; **Forgotten patterns** with **Forget the forgotten**, only while there are tombstones, saying how many; and **Start over** with **Forget everything**, which asks inline first.
  - **Off again:** the switch shows main's confirm text inline, with **Keep it on** and **Turn off and delete**.
  - **habits.md that doesn't parse:** a red line says offers are paused until it is fixed, with its error and **Edit habits.md**.
  - Under it, **How you answer tips** is the per-tip preference memory that used to be "What I've learned" under Advanced (unchanged, its button now says Forget all answers).
- **Edit habits.md** (`renderer/panel/HabitsEditor.tsx`): its own panel view, the same tinted editor as routine files. The error names its line and has Go to line; Save or ⌘S; leaving with unsaved text asks Keep editing or Discard. After a save it shows the file as Klip wrote it back.
- **The offer bubble** (`renderer/overlay/Bubble.tsx`): the offer's three answers as buttons (Run now or Make a Routine first, Not now and Never here quieter), no ×, and a small underlined **Why am I seeing this?** that shows the log summary and, for a run offer, how sure Klip is in words with the number ("Klip is fairly sure about this one (82%)."). Esc on the bubble is Not now; the overlay still never takes focus; the countdown follows reduced motion as before.
- **Make a Routine** opens the Routine editor with Klip's draft and a note above it: "Klip drafted this from what you keep doing." **Write it for me** asks the agent that nudges (else the selected one) and shows "<name> is writing it…". The panel stays on the editor; when the agent's reply arrives, Klip takes the file out of it, checks it parses, and offers **Use it** or **Keep mine**. Nothing is saved until Save.
- **Last run** (`renderer/shared/useLastRuns.ts`): a muted line under each Routine and Scheduled row, "Last run Nov 2 9:04 by hand, in Gmail.", only when a run is logged. Asked for all rows at once and again when a task starts or ends; kept for the session, so coming back to a list doesn't make rows jump.

## 4. How it works

All decisions are pure functions in `shared/habits.ts`; the service only does I/O. **No model call is made to detect, decide or word an offer.**

### 4.1 Detecting repeated work (offer: "Make this a Routine?")

Three signals; any one can fire, none needs content to be stored:

1. **Copy loop.** Already built (`shared/repetition.ts`): four copy-and-switch rounds between two apps in five minutes.
2. **Same request, again.** When you send agents a similar message on 3 different days within 14 days, Klip offers. "Similar" is word overlap (Jaccard of normalized words ≥ 0.6) computed on the chat history Klip already stores. The log holds only chat ids and day numbers; the comparison happens in memory when a message is sent, and the result is `{ chatIds, count }`.
3. **Same stretch of work.** The same ordered pair of apps, back and forth, in the same part of day on 4 weekdays in 3 weeks. Facts only (bundle ids).

Tap **Make a Routine** opens the Routine editor prefilled: from the most recent matching message and, only if you tap **Write it for me**, with one agent task that drafts the file (this is the first token cost, and it needs a tap, PNFR-1). Nothing is saved until you press Save.

### 4.2 Offering a Routine at the right moment (offer: "Run X now?")

A Routine becomes *habitual* after 3 runs from the same `where`, 2 of them in the same part of day (morning 05–12, afternoon 12–17, evening 17–05) and, if the weekday pattern holds (3 of 4 runs on the same weekday or on weekdays only), Klip records it as a schedule-like habit.

An offer fires when all hold:

- the front app or site label equals a habitual `where`;
- the part of day (and weekday, when there is a weekday habit) matches;
- the Routine has not run today, and is not currently running;
- no rule in `habits.md` blocks it, and the proactive budget, quiet hours, ladder, natural-pause gate and "not in meetings or full screen" rules allow it (the existing `allowNudge`);
- confidence ≥ 0.6, where confidence = (accepted + manual runs in the matching context) ÷ (those + dismissed + ignored), weighted by recency (half-life 21 days).

The bubble offers **Run now**, **Not now**, **Never here**. **Run now** is a tap, so it may start a model task like any Routine. **Never here** adds a line to Rules.

### 4.3 Getting better

- Each answer feeds the existing back-off ladder (`shared/prefs-memory.ts`) and also the habit's confidence.
- Offers that are accepted at a time of day become more likely at that time; offers dismissed lower confidence and, after 3 soft nos, stop (the same rule as today).
- A new habit needs ≥ 3 days of evidence, so one busy afternoon never creates a pattern.
- Everything Klip concludes is a sentence in `habits.md`. There is no hidden score you can't see: confidence is shown on request in "Why am I seeing this?".

## 5. Privacy and safety (this changes a tenet, so read it)

Today proactive mode says: *forget on close; nothing derived from sensors is written to disk* (tenet 3, PNFR-2, preference memory section 5.1: "no clock times, dates or days of the week"). Habit memory deliberately breaks that for one narrow, opt-in record, so D68 states the new line:

1. **Separate, opt-in, off by default.** A second pact (version 2), shown once when you turn **Habit memory** on, lists exactly the fields in 3.1 and what is never recorded. Declining leaves proactive mode exactly as it is today.
2. **Only facts from the table in 3.1 go to disk.** A test (like the sentinel-title test in LLD section 18) feeds window titles, URLs, prompts, Inputs answers and clipboard text through every code path and scans the store, the log, `habits.md` and temp folders for them.
3. **Site labels, not sites.** A `where` of `site:` is one of the labels in the user-visible watch list; anything else is recorded as the app only.
4. **Local only.** No habit data is sent to a model by default. A later opt-in could add a one-line summary to a task's prompt; it is not built and not in this spec.
5. **Password fields, terminals and blocked apps never take part**, as in `repetition.ts`.
6. **Pause and wipe.** Menu bar → Pause (the existing hour) stops logging too. **Forget everything** deletes `log.jsonl`, `habits.md` and the tombstones in one step, and turning habit memory off does the same after a confirmation.
7. **Untrusted text.** `habits.md` is the user's file and a data file: it is never put in an agent's prompt and never changes the policy engine, approvals or limits. A rule can only make Klip quieter.
8. **Permissions are unchanged.** No new macOS permission, no new network call, no new dependency.

## 6. Requirements

| ID | Requirement |
|---|---|
| HM-1 | The UI calls saved tasks **Routines** and scheduled ones **Scheduled**, in the sidebar, quick bar, Settings, Hey Klip answers, errors and docs facts. Code names do not change. |
| HM-2 | Habit memory is off until the user accepts its pact. Off means: nothing is logged, no habit offers are made, and no file in `habits/` exists. |
| HM-3 | Every Routine run, Scheduled run, offer and offer answer is logged with the fields in 3.1 and nothing else. |
| HM-4 | `habits.md` is generated from the log, parsed with the routine-file rules, and shown in an editor. Rules are never rewritten by Klip. |
| HM-5 | Deleting a line from "What Klip noticed" makes Klip forget it and never offer it again. |
| HM-6 | The three repetition signals in 4.1 produce a "Make this a Routine?" offer, at most once per pattern until answered. |
| HM-7 | A habitual Routine produces a "Run X now?" offer under the conditions in 4.2, inside the existing nudge budget and quiet rules. |
| HM-8 | Every offer has "Why am I seeing this?" and **Never here**. |
| HM-9 | **Forget everything** deletes the log, the file and the tombstones within one second. |
| HM-10 | 0 model calls without a tap or a user message (property-tested), including offers, detection and file generation. |
| HM-11 | The log keeps at most 90 days and 5,000 lines; the oldest go first. |

## 7. Tests

- **Property (fast-check):** `parseHabits(formatHabits(h))` round-trips; any unknown heading, key or secret-shaped line rejects the file; Rules survive any regeneration byte for byte; a tombstoned pattern id is never in any later offer; the number of offers in a local day never exceeds the budget; 4.2's offer never fires outside the habitual part of day; confidence is monotone in accepted runs and anti-monotone in dismissals.
- **Privacy sentinel:** a test pipes sentinel titles, URLs, prompts and clipboard text through the service and scans the store, `log.jsonl`, `habits.md` and temp folders (extends LLD section 18).
- **Fake-clock service tests:** six simulated weeks of Monday-morning runs produce the habit sentence and then the offer on the seventh Monday; three dismissals back it off; a rule blocks it; Forget everything clears it.
- **UI:** the vocabulary test and the docs-facts test pass with the new words.

## 8. Plan (fits the Dec 4, 2026 deadline)

1. **Week 1 (to Nov 20):** rename in the UI (HM-1); run log and `habits.md` file, editor and Settings page (HM-2 to HM-5, HM-9, HM-11); privacy sentinel test; D68 and doc notes.
2. **Week 2 (to Nov 27):** detectors and both offers (HM-6 to HM-8, HM-10); fake-clock tests.
3. **Week 3 (to Dec 3):** a dev-only seeded history for the demo, polish, README and Devpost writeup, video. Submit with a day of slack.

**Demo honesty.** Habits form over weeks, so the video uses a seeded six-week history (`KLIP_HABITS_SEED`, a dev-only fixture loaded by the same code path as real logs). The writeup says so, and the repo includes the fake-clock test that shows the same thing happening from real events.

## 9. Left out

- Sharing `habits.md` with an agent as context.
- Cross-device sync, or habits from the phone.
- Learning from the content of what you do (page text, documents). Not now and not planned: it needs content and breaks the privacy line.
- Calendar-aware habits (phase D of proactive mode).
- Ranking several candidate offers by a model.

## 10. Open questions

1. **Is "Action" fully retired as a UI word?** The agent-side "action" (a click or keystroke the policy evaluates) is still in approval cards. I propose keeping it there and nowhere else. **Decided (D68):** kept only in approval, policy and takeover text; `ui-words.test.ts` fails on any other use.
2. **Does "Schedule it" copy or move?** Proposed: copy into `routines/`, leave the Routine in place, so you can still run it by hand. The alternative is one file with an optional `schedule` line, which would end the D64 rule that actions reject `schedule`. **Decided (D68):** copy. The copy starts unapproved and is reviewed in Scheduled; built in `shared/schedule-it.ts` and `main/schedule-it.ts`.
3. **Should the log be encrypted at rest?** It holds no content, only facts and ids, so plain 0600 files are proposed. Keychain-sealing it is possible with `safeStorage` as in D65, at the cost of the user not being able to read the raw log.
4. **Weekday habits from fewer than 4 weeks?** The thresholds in 4.2 are guesses until we have real logs; they live in one constants object so tuning needs no code change.
