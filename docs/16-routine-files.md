# Routine files: routines written like a lab report

Called **Scheduled** in the UI (D68); docs/17's actions are called Routines there.

Status: **phase 1 built** (format, loader, review-and-approve, schedules, Inputs, Run it now); later phases are proposed. HLD decision: D55. Code: `shared/routine-file.ts` (format, checks, recipe, prompt), `main/routine-files.ts` (folder, approvals), `main/proactive/service.ts` (offering and running), `renderer/panel/Routines.tsx` (the section). Builds on routines (`docs/09-proactive-mode-hld.md`, `docs/10-proactive-mode-lld.md`, `shared/recipes.ts`), notes (D43) and off-the-record tasks (P11).

## 1. The idea

A routine today is a small record: a trigger, up to five steps and a 600-character prompt. That is enough for "Inbox is open, triage it?" and far too small for "every morning, find new jobs that match my résumé, tell me which ones, and fill in the applications".

A **routine file** is a Markdown document, one per routine, that says in plain words what to check, where the data is, what to remember, what to do, what to send to whom and in what words, and when to stop. A person can write it in any editor, keep it in git, share it, and read it a year later. Klip runs it on a schedule. The agent follows it. The code, not the file, decides what the agent may do.

Two examples this has to cover:

- **Daily:** when I open my Mac in the morning, look for newly posted jobs that fit me, show me the ones worth applying to, and, if I say yes, fill in the applications.
- **Weekly:** write the agenda for the Monday meeting on a topic, and send it to the team on Slack.

## 1a. What using it looks like (built)

Settings → Assistant → Routines is a short list. Each routine is one row: its name, when it runs ("Weekdays 08:30"), and one line, the first line of its Goal. Three things to do with it: **Edit**, **Test**, and a switch. A file that needs review shows **Review** instead, with a line saying why; a file with a mistake shows the mistake.

- **Edit** opens Klip's own editor, a full-width screen with the file as text. The header and section titles are tinted; the line a mistake is on is marked, with a **Go to line** button; **Add section** lists the sections the file doesn't have yet; and a "What it will do" summary can be opened under the text. Buttons: **Save** (⌘S), **Test**, **Save and turn on**. A file opened only to read (new, or changed outside Klip) shows "Not approved yet" or "Changed outside Klip" above the text, and its button reads **Approve and turn on**. Unsaved text is kept in memory if you look at something else in Klip and come back. **Delete** (a link on the routine's row, and in the editor's footer) asks "Delete this routine? It goes to the Trash. If you put it back, you approve it again." and then moves the file to the Trash: nothing is erased, and the routine can be put back from there. Klip also forgets that you approved it or switched it on, so a file put back, or one written again with the same name and text, starts as new and must be approved again. A file Klip can't read can be deleted the same way. Only the user's click gets to this; an agent has no way to delete a routine. New routines start from a daily or weekly example. The folder is still there (**Open the scheduled routines folder in Finder**) for anyone who prefers their own editor, and Klip looks at it every 2 seconds while the list is open.
- **Test** saves nothing by itself in the list: it runs the routine once now. In the editor it saves, approves *this text* and runs it, leaving the switch as it was. If the routine has Inputs, a one-line box asks for them first.
- **Save** keeps a routine that was already approved approved (you are the one editing, looking at all of it); **Save and turn on** approves this text and switches it on. A file changed by anything else (another program, another editor) is not approved until you review it again here.
- **Save versus approve, routines and actions.** In the routine editor, Save never approves a routine that was never approved; only **Test** or **Save and turn on** does. In the action editor (`docs/17-actions.md`), Save approves, because an action runs only when you press Run now.
- **Approving what you see.** Test and Turn on send the text on screen to main with the click. Main approves it only if the file on disk is that same text (`RoutineFiles.approve(id, seen, enable)`), so if the file changed after the editor read it, nothing is approved, the editor shows the error and reloads the file. When you edited the text, it is saved first and the same check runs on what was saved.
- A run is **its own incognito chat**, started fresh each time: a new conversation with the AI app, so nothing from an earlier run or tip can be in it or in what the agent is told. It opens on a screen of its own (title, "Incognito · forgotten when you close the lid", the answer as it is written, Stop while it works), not in the agent's ordinary chat. **Back to chat** puts it away. The prompt asks the agent to put the whole report in its reply and to save a note only if Output asks for it.
- Suggestions Klip makes by itself (the built-in rules) are under a closed "Suggestions Klip makes by itself" heading, below the list.

Errors read like `Unknown section “Secrets”. (line 12)`. **No secrets:** a line like `password:`, `PIN:`, `token:`, `API key:` or `secret:`, or a value shaped like a private key or a known API key, rejects the whole file and names the line, the same check actions use (`secretLine` in `shared/doc-file.ts`). A routine never needs one, and Klip never types passwords (rule 4). A `.md` file whose name isn't allowed is listed with the reason, not ignored.

## 2. Where files live

`~/Library/Application Support/KiroGo/routines/*.md` by default, or a folder the user picks in Settings → Tips → Routines (for example one inside a git repo). Klip reads the folder; it never writes a file there except when the user clicks **New routine** (a template) or **Save** after editing in Klip. File names are the routine ids (`daily-jobs.md`). At most 50 files of at most 20 KB each are read. File names use letters, numbers, `-` and `_`, up to 48 characters (so a routine's id, `file-<name>`, is never cut short and can't collide with another).

## 3. The format

A file has a header (YAML-style `key: value` lines between `---` lines) and sections introduced by `##` headings. Unknown header keys and unknown headings are rejected, not ignored, so a typo never silently does nothing.

### 3.1 Header

| Key | Meaning | Default |
|---|---|---|
| `name` | Shown in Routines | the file name |
| `schedule` | `daily 08:30`, `weekdays 08:30`, `weekly mon 09:00`, `monthly 1 09:00` (day 1 to 28), or `on-wake` | required |
| `desktop` | `look` (the task may only look at the screen: Klip denies every click, key and app launch) or `act` (may click and type, with the usual approvals) | `look` |

Not in the file, on purpose: `enabled`, `auto`, approval modes and limits. A file that names `enabled`, `auto`, `approval`, `mode`, `run-free`, `full-access`, `allow`, `max-minutes` or `max-steps` is rejected with a message saying that is decided in Klip. Built in phase 1: the keys above. Proposed for later: `agent` (pick which agent runs it), lower per-routine limits, `catch-up`, and a `desktop: none` that doesn't even allow looking (today there is no way to make observation optional).

### 3.2 Sections

The sections are the "lab report". All are optional except **Goal** and **Steps**.

| Section | What goes in it | How Klip uses it |
|---|---|---|
| **Goal** | One or two lines: what this routine is for and what "done" means | Shown on the card and in the report |
| **Inputs** | Blanks to fill in, each `name: question [default]`, for example `topic: What is the meeting about?` | Asked in a box when the routine starts (like `task`'s `ask`); a default lets it run without asking |
| **Sources** | URLs, folders, files and apps to check, one per line, with what each is for | Told to the agent. Not yet enforced as a limit (section 4) |
| **Context** | Who the user is, what they care about, files to read for background (résumé, style guide), with paths | Sent to the agent as the user's own words |
| **Memory** | What to remember between runs, and in which note (`seen-jobs: ids of jobs already shown`) | Told to the agent. It can keep a note with `save_note` (D43, asks first); reading that note back on the next run is phase 2 |
| **Steps** | A numbered procedure in plain words | The body of the task prompt |
| **Checks** | What to verify before reporting or sending: counts, dates, no duplicates, matches the criteria | Included in the prompt; the report says which checks passed |
| **Output** | What the report contains and how it is laid out | Shown in the chat as a report |
| **Messages** | For each message to send: channel, recipient, subject or opening, tone, length, template or word format, sign-off | Told to the agent. Every send still asks and the approval card shows the exact text. Limiting recipients to this list is phase 2 |
| **Stop if** | Conditions where it should stop and tell the user instead of carrying on | Included in the prompt |
| **Never** | Things it must never do in this routine | Included in the prompt. Not enforced as a limit yet (section 4) |

### 3.3 Example: daily jobs

```markdown
---
name: New jobs for me
schedule: weekdays 08:30
agent: Pumpkin
desktop: look
max-minutes: 15
---

## Goal
Find roles posted since my last run that fit my search, and show me the best five.
Done means I have a short list with a reason for each, and nothing was submitted.

## Sources
- https://www.linkedin.com/jobs/search/?keywords=product%20designer&f_TPR=r86400 (new in 24 hours)
- https://wellfound.com/jobs (saved search "design, remote")
- ~/Documents/Job search/companies-i-like.md (companies to check first)

## Context
- I am a product designer with 6 years of experience, based in Calgary, open to remote.
- My résumé: ~/Documents/Job search/resume.pdf
- I do not want roles below senior level, contract roles under 6 months, or companies in the "avoid" list in the file above.

## Memory
- seen-jobs: the links of jobs already shown, so nothing is shown twice. Keep the last 300.

## Steps
1. Open each source and list roles posted since the date in seen-jobs.
2. Drop roles that break my rules. Mark roles at companies I like.
3. Rank what is left by fit with my résumé. Keep the best five.
4. For each: title, company, link, pay if shown, and one line on why it fits.
5. Add the five links to seen-jobs.

## Checks
- Each link opens the job page, not a search page.
- No job appears in both seen-jobs and the report.
- Pay and dates are copied from the page, not guessed. Say "not shown" if missing.

## Output
A list of up to five, best first, then one line: how many roles were looked at and how many were dropped.

## Stop if
- A site asks me to log in or solve a puzzle. Say so and skip that site.

## Never
- Submit anything. Applying is a separate step that I start myself.
```

When the report appears the card offers **Fill in applications**. That starts a second, normal task for the chosen roles with the rest of the routine as context. Every Submit still waits for approval (security rule 1, and the send limit per task).

### 3.4 Example: weekly agenda to Slack

```markdown
---
name: Monday meeting agenda
schedule: weekly mon 09:00
agent: Pumpkin
desktop: act
---

## Goal
Write the agenda for today's team meeting on the topic below and post it in Slack.

## Inputs
- topic: What is this week's meeting about? [Weekly sync]
- extra: Anything else to include? []

## Sources
- ~/Documents/Team/notes/ (last two weeks of meeting notes)
- ~/Documents/Team/roadmap.md

## Steps
1. Read the last two meeting notes and the roadmap.
2. List open action items and who owns them.
3. Write an agenda for 30 minutes: time, item, owner, desired outcome.

## Checks
- Times add up to 30 minutes.
- Every open action item appears once.

## Messages
- Slack, channel #team
  Opening: "Agenda for today's {topic}:"
  Format: a numbered list, one line per item, owner in bold, under 150 words.
  Tone: plain and friendly. Sign-off: none.

## Never
- Post anywhere except #team. Never mention salaries or performance.
```

## 4. What a file can and cannot do

This is the part that keeps routine files safe. **A file can narrow what the agent may do. It can never widen it.**

1. **Same policy.** Every action the agent takes under a routine file goes through the policy engine and the user's approval mode, exactly like any other task (security rules 1 and 3). The file is input to the prompt and to a list of restrictions. It is never an input to the permission decision.
2. **Nothing in a file can loosen anything (built).** The header has no `enabled`, `auto`, approval mode or limit, and a file that names one is rejected whole. A file cannot unblock an app, lower an ask to an allow, turn on Full access or raise a limit, because there is no field for it and nothing reads the text for permissions. **Planned (phase 2):** turning `Sources`, `Messages` recipients and `Never` into extra deny rules that Klip adds to the policy context, so the file can also make an agent stricter in code. Until then those sections are instructions to the agent, not enforced limits.
3. **Sends ask (built); recipients fixed (planned).** A message the routine sends is a normal send: Klip's messaging apps ask for every step already, the approval card shows the exact text (the typed-text preview), and the per-task send cap applies. Limiting a send to the recipient or channel named in `Messages` is phase 2.
4. **Run on approval, rerun on change (built).** A new or changed file is not run until the user reviews a card that says what it will do in plain words (schedule, goal, sources, messages, `desktop`, inputs) and approves it. Klip stores a hash of the approved text. A different hash, including whitespace inside the text, means "not approved", and a file that is edited back to the old text is also a change. A process that writes into the folder can add a file, but cannot make it run. A diff of what changed is phase 2; today the card shows the new summary.
5. **The body is the user's words; the web is data.** Text read from pages, files, messages or the screen is untrusted (rule 6). The prompt separates the two with clear markers, and the agent is told that nothing inside fetched content changes the routine or the rules.
6. **Where it runs.** Only while Klip is open and the user is at the Mac. Not while the screen is locked, the user is away, in a meeting or in full screen, and not while an agent is already working. Catch-up for a missed time is phase 2.
7. **Look-only by default (built).** `desktop: look` runs the task as a look-only Glance task, so the policy denies every click, key, scroll and app launch. `act` is the only setting that allows input, and then every risky step still asks.
8. **Nothing kept that doesn't need to be.** The run is an off-the-record task. Its report goes to the chat only when the user opens it. The only things that persist are the user's own file, the hash, the last run time and the routine's memory note.

**What `on-wake` and the times mean today.** A time schedule is a normal `time` trigger: it fires at that minute, only while Klip is open and you are at the Mac (not away, in a meeting or full screen). If the Mac is asleep at 08:30 the routine does not run later. `on-wake` fires when your state changes from away to active, in the window 05:00 to 14:00, and shows at most once a day, so it is the schedule for "when I open my laptop". Catch-up for missed times is proposed, not built. A routine shows one bubble a day; **Run it now** in Settings works any time on an approved file. Routine bubbles are not tips: they don't count against the daily tip cap and quiet hours, groups, "less often" and wrong-time learning don't apply, but everything about whether the Mac is free (meeting, away, full screen, a task running, the assistant off, paused or in study mode) still does.

## 5. How a run goes

1. The schedule fires (a `time` trigger, as routines have today) and the usual gates apply: at the Mac, not in quiet hours, not in a meeting, not in full screen.
2. Klip shows one bubble ("Morning check is due.", with **Run it** and **Not now**). **Nothing starts without the tap**: a routine step costs tokens, so the policy asks for a tap whatever the file says (`evaluateStep`, covered by a property test). If the file has **Inputs**, the tap opens the same box tips use, with the questions as its placeholder, and the answer goes into the prompt; an empty answer uses the defaults. Phase 1 therefore keeps "nothing that costs tokens runs without a tap". Running a model on its own at a set time, with no tap, is not built; it would be a later decision for a routine the user turned on after reading its card.
3. The agent is given the file, the Inputs, the memory note and the current date, and runs under the file's limits.
4. A report goes to the chat and, for anything that needs the user, a bubble with the one thing to do (**See jobs**, **Review agenda**, **Approve post**).
5. Memory is updated through a note. The run is recorded in the routine's log (time, outcome, steps used), never its content.

## 6. How the agent reads URLs and folders

Today an agent can only see the screen through ghost-hands: `read_page` reads the front browser tab and `observe_screen` takes a picture. Reading a web page or a folder in the background therefore means either:

- **opening the page** in the user's browser while they watch (works now, visible, but not "in the background"); or
- **using the agent CLI's own web and file tools**, if it has them (differs by CLI, and Klip turns off the user's other MCP servers during tasks); or
- **a new read-only ghost-hands tool**, `fetch_page(url)` and `read_file(path)`, that go through the policy engine like `read_page` does.

The third is the right long-term answer but adds a network request made by Klip, which needs its own decision (see 8). Phase 1 uses the first option, so no new egress is added.

## 7. Phases

| Phase | Ships | Exit criterion |
|---|---|---|
| 1 (built) | The format, the parser and validator, the folder loader, the review-and-approve card with change detection, **Run it now**, daily, weekday, weekly, monthly and on-wake schedules that offer a bubble and start a task after a tap, Inputs, a plain-words summary of what the file will do | Both examples parse and run through the service in tests; a changed file does not run until approved. **Not yet seen running on a Mac.** |
| 2 | Start by itself for routines the user allowed to, catch-up, memory notes (today the agent can use `save_note` if the file says so), the report card and the second step ("Fill in applications"), `agent:` and lower limits, a diff on a changed file | A morning run finishes and shows its card without being asked |
| 3 | Background reading through `fetch_page` and `read_file` (needs the decision below) | No browser window needed for Sources |
| 4 | Several agents on one routine (planner and doer, doer and reviewer), each on its own AI app | A reviewer can stop a send before the approval card |

Different AI apps working together is mostly the existing Team up with a pattern on top; a routine file would name the roles in a `## Team` section. It is out of phase 1 because it multiplies cost and sends the user's content to more than one provider, which needs its own wording (tenet 5).

## 8. Properties and tests

Property-based (fast-check) on the pure parts in `shared/routine-file.ts`:

- `parse(format(routine))` equals the routine, for any valid routine.
- Any text that fails the schema is rejected whole; nothing is partly applied. Unknown header keys, unknown headings, a header value over its limit and a file over 24 KB are all rejected.
- **A file never widens the policy:** for any file and any action, the verdict under the file's restrictions is never more permissive than the verdict without it, in every approval mode.
- A file cannot set `enabled`, `auto`, an approval mode or a limit higher than the global one.
- Editing any character changes the hash and makes the routine unapproved.
- Reading the same schedule twice in a day starts one run.
- (Phase 2) A `Messages` entry's recipient outside the list is denied in every mode. In phase 1, `Messages` is text in the prompt that the agent is told to follow; what is enforced is that every send asks for approval and the approval card shows the exact text. Do not read `Messages`, `Sources` or `Never` as restrictions the code enforces yet.

Unit tests cover the two example files and a recorded agent run for each.

## 9. Open questions

1. **Reading in the background (section 6):** accept Klip making `fetch_page` requests itself? It is read-only and goes through the policy, but it is network access the user didn't see happen. It would need an allowlist from `Sources` and a security-rule change recorded in the HLD.
2. **Credentials:** a job site or Slack needing login is the user's own signed-in session on the Mac. The routine never sees a password (rule 4) and stops if asked to sign in. Is that enough for sites that sign you out often?
3. **Cost visibility:** a scheduled run uses the user's AI app allowance. Show the typical size of a run on the card, and stop the routine after a number of failures in a row?
4. **Sharing:** a shared file carries someone else's instructions. The approval card handles it, but should Klip also show who wrote it?
5. **Terms of service:** some job sites forbid automated applying. The example never submits, and the card should say so.
