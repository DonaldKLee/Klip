# Actions: saved tasks you run with one click

Called **Routines** in the UI (D68); docs/16's routine files are called Scheduled there.

Status: **phase 1 built** (format, folder, review and approve, panel list and editor, Inputs box with an agent picker, run screen with Pause and Stop, quick bar, three generic starters: Do a task, Fill in a form, Send a message). The journeys in section 2 are examples of what people write from them, not starters. **Form editor added (D69, `docs/21-panel-review-polish.md`).** Seen on screen: the form, switching views, Save then Run now, the quick bar "/" menu. **Not yet seen:** a saved action actually running from the form or from "/". HLD decisions: D64, D69. Code: `shared/doc-file.ts` (the format, shared with routine files), `shared/action-file.ts` (checks, answers, send wording, prompt, starters), `main/action-files.ts` (folder, approvals), `controller.ts` (IPC, `runActionFile`), `renderer/panel/Actions.tsx`, `ActionEditor.tsx`, `RoutineRun.tsx` (the run screen), `renderer/shared/ActionRunForm.tsx` (the box before a run), `renderer/quickbar/QuickBar.tsx`.

## 1. Who it's for

Someone who does the same multi-step task again and again: applying to jobs, posting meeting notes, writing to a list of people. Today they retype the same long prompt, with the same facts about themselves, every time. An **action** is that prompt, saved as a Markdown file and run with **Run now**. It is a routine file (D55) without a schedule: same format, same editor, same approval, same safety. Routines run at a time; actions run when you say.

## 2. Three journeys

**Apply to this job.** Gregory opens a job posting in the browser. ⌥Space, **+**, **Apply to this job**. The bar shows one optional field ("Anything about this job I should know?"), a line "Can send or submit up to 10 things in one run. Each one asks you first.", and **Run now**. The panel opens on the run's own screen. The agent reads the page, sees the job is in the US, fills the form with the facts in the file (US job: needs TN sponsorship), leaves salary empty and says so, and presses Submit, which shows an approval card with the exact click. Gregory approves. The report lists what was filled and what was left empty.

**Send meeting message.** Panel → **Actions** → **Run now** on *Send meeting message*. Two fields, prefilled from defaults: topic "Weekly sync", when "today", and the line "Writes to 1 channel, one message each. Each one asks you first." Run now. The agent opens docs.new, types the template from the file, copies the link, opens Slack #tech, writes the message from the file's Messages section and asks before Send. Gregory presses **Pause** to read the draft in Slack, then **Resume**, then approves the send.

**Cold outreach.** **Run now** on *Cold outreach*. Gregory pastes 14 lines of "name, email". The box updates as he types: "You listed 14 people. It sends to the first 10, then stops and tells you who is left. Each one asks you first." Run now. Each email is an approval card with the exact text. After the tenth, Klip refuses the next send (the per-task limit), the agent stops and lists the four left. He runs it again with those four.

## 3. The file

Same "lab report" as routine files (`docs/16-routine-files.md`, section 3), parsed by the same code (`shared/doc-file.ts`).

| Header key | Meaning | Default |
|---|---|---|
| `name` | Shown in the list | the file name |
| `about` | One line for the list (up to 120 characters) | the first line of Goal |
| `desktop` | `look` (Klip denies every click, key and app launch) or `act` (may click and type, with the usual approvals) | `look` |

**Sections:** Goal and Steps are required; Inputs, Sources, Context, Checks, Output, Messages, Stop if and Never are optional. Same meaning as in routine files. There is **no Memory** section: each run starts fresh and keeps nothing.

**Rejected, whole file:** any unknown key or heading; `schedule` ("make a routine"); the forbidden keys routine files reject (`enabled`, `auto`, `approval`, `approve`, `mode`, `run-free`, `full-access`, `allow`, `max-minutes`, `max-steps`); a file over 20 KB; control characters; and **anything that looks like a secret**: a `password:`, `PIN:`, `token:`, `API key:` or `secret:` line, or a value shaped like a private key or a known API key. The error names the line.

**Inputs** are `- name: question [default]`, at most five. The box before a run has one field per input, prefilled with its default. Answers are user data, at most 2000 characters each.

## 4. Where files live

`~/Library/Application Support/KiroGo/actions/*.md`, next to `routines/`. Same name rules (letters, numbers, `-`, `_`, up to 48), 50 files at most. Klip writes a file only when you press **Save** in its editor. **Open the routines folder in Finder** opens it for anyone who prefers their own editor. The list looks again every 2 seconds while it is open.

## 5. The UI

- **Panel → Actions** (sidebar, between Agents and Style). A short list: name, one line, and **Run now**, **Edit**, **Delete**. A new file, or one changed outside Klip, shows **Review** instead of Run now. A file with a mistake shows the mistake. **New action** offers the three starters and Blank.
- **Run now** runs at once if the action only looks and asks nothing, on the selected agent (or the first one that can run actions). Otherwise the **run box** opens under the row: one field per input; how many it will send ("Writes to 3 people, one message each.", "Writes to 1 channel…", or "You listed 14 people. It sends to the first 10…"), and one line on what was counted; whether each send asks ("Each one asks you first.", or under Full access "Full access is on, so sends won't ask you first. Press Esc to stop it."); **Agent**, a small picker of the open agents, when more than one can run it; a warning if Remote control is off for an `act` action. ⌘Return runs, Esc cancels.
- **Which agents can run it.** Only agents whose AI app can run a chat without saving it (an action is always an incognito chat) are listed (`actions.agents` in the snapshot, from the same check off-the-record tips use). A busy agent shows "(working)" and can't start it. If none can, the list says so and points to an agent's profile to pick another AI app. Main checks the agent again: it must exist, be free and be able to run off the record.
- **Empty and error states.** No actions yet: the starters, under "No actions yet. Pick a starter, change it to fit you, and save it." A file with a mistake shows the mistake and **Fix**. A failed run or delete shows its error under the row. **Delete** asks "Delete “name”? It goes to the Trash. If you put it back, you approve it again."; Esc or Cancel keeps it.
- **The editor opens as a form** (D68). Fields: Name; What should it do? (Goal); Steps (one per line, numbered for you); **Questions to ask each run** (Add question, an optional default, up to 5; each becomes an Inputs line); Where to look (Sources); Facts it can use (Context); a **Can click and type** switch (`desktop: act`); and **More options** (description, Messages, Checks, Output, Stop if, Never). **Edit as file** / **Edit as form** switch views. The form is only another way to write the same file: it is read from the parsed file and written back with `formatActionFile` (`shared/action-form.ts`), so Save, Approve and the exact-text hash work as before, and nothing the form writes can be anything the file format rejects. Input names are kept when a file is edited, so a save doesn't rewrite a file for nothing. A file the form can't read (a hand-written section it doesn't know, a parse error) opens as text with a note saying why. A blank new form shows a neutral hint, not an error, until you start typing. Below this, "the editor" means the file view, which is the routine editor:
- **The editor (file view)** is the routine editor: tinted text, the line a mistake is on, "What it will do". There is no Add section: every starter already has all ten sections (Goal, Inputs, Sources, Context, Steps, Checks, Output, Messages, Stop if, Never), and each empty one has a hint line under it, like `<!-- Where to look: a website, a folder or an app. One per line. -->`. A hint is a whole line that is one HTML comment; it is ignored when the action runs (and in routine files), so leaving it costs nothing. **Save** (⌘S), then **Save and run**, **Run now** or **Approve**, and **Delete**.
- **Save versus approve.** In the action editor, Save approves what you saved, because an action never runs by itself. In the routine editor (`docs/16-routine-files.md`), Save never approves a new routine; only Test or Save and turn on does, because a routine offers itself on a schedule.
- **The run screen** is the routine run screen: title, "Action · agent name · Incognito", the answer as it is written, what it is doing now and its recent steps, **Pause**/**Resume** and **Stop**. Approval cards appear on it.
- **⌥Space quick bar:** approved actions are listed under the tools in the **+** menu, and in the **/** menu after the skills, tagged "Run action" (typing filters both). The chat's message box **/** menu lists them the same way, after the agent's skills; one that asks something opens its run box above the message box. One that asks nothing and only looks runs at once; otherwise the bar becomes its run box. Run opens the run screen in the panel.

Copy is short and plain. Keyboard: every control is a button or field in tab order, visible focus ring, Esc closes the box. Colors use the panel tokens (AA contrast); hover transitions are off under reduced motion.

## 6. Security

1. **A file only narrows.** No header key can loosen anything: no approval mode, no auto, no limits, no schedule. Unknown and forbidden keys and headings reject the whole file. The policy engine never reads the file.
2. **Runs only the approved text.** Klip stores a SHA-256 hash of the text you approved. A different hash means "not approved", checked again at Run now. **Save in Klip's editor approves what was saved** (you wrote or read it there). A file changed any other way needs **Approve** in the editor, and Approve sends the text on screen: main refuses if the file on disk is different, so a click never approves words you didn't see.
3. **Only you can make, change, approve, run or delete an action.** These are renderer IPC calls, argument-checked in main (`ipc-schema.ts`) and again in the controller. Nothing on the bridge reaches them. An agent with its own file tools could write into the folder, but that file is "new" and never runs until you approve it. Delete moves the file to the Trash and forgets the approval.
4. **Sends stay inside the limits.** Every send or submit goes through the policy engine and approvals like any task. The per-task limit of 10 sends is Klip's (`DEFAULT_POLICY.limits.maxSendsPerTask`); nothing in a file can raise it. The prompt tells the agent to stop at 10 and list who is left; the policy enforces it anyway. The run box counts email addresses in Messages and in your answers, and Slack @names and #channels in Messages (not @channel, @here or @everyone, which are not people). It says so in one line, calls a channel a channel ("Writes to 2 people and 1 channel"), and never claims more than 10. Anything else (a phone number, "my manager") isn't counted; the limit applies to every send either way.
5. **User data and untrusted data.** The file and your answers are your words; the screen, pages, files and messages are data (rule 6), and the prompt says so. No secrets in files (section 3). Password fields are never read or typed (rule 4).
6. **Fresh and off the record.** Each run is a new incognito chat (a new CLI conversation), so nothing from an earlier run is in it, and its looks are not logged to disk.
7. **You stay in control.** Pause (D63) holds every agent's next step; Esc and Stop end the run.

## 7. Tests

`shared/action-form.test.ts` (9 tests, example-based): every starter round-trips through the form without changing the file; comments and hints are read; steps are numbered and lists bulleted; questions are written as inputs the parser reads back; existing input names are kept and empty questions dropped; input names are valid and unique; a missing goal or step is named in form words; a look-only form makes a look file; More options opens only when something is in it. fast-check, in `shared/action-file.test.ts` and `main/action-files.test.ts`: `parse(format(f))` round-trips; any forbidden key, unknown key or unknown heading is rejected; any edit to an approved file makes it not runnable until approved again; the send plan never exceeds the limit and the wording never claims more, for any mix of emails, @names and #channels; cleaned answers never carry a key the file doesn't have. Fake-disk tests: approve, hash, change outside Klip, approve-what-you-saw, Save approves, delete to the Trash, a file written by another program never runs, and no bridge handler touches action files.

## 8. Left out of phase 1

- Enforcing `Messages` recipients, `Sources` or `Never` in the policy (as for routine files, phase 2 of D55).
- A lower per-action send cap in the file (`sends: 3`). It would only narrow, but the rule today is "no limits in files"; it needs its own decision.
- Counting @names and #channels typed into the answers (only their email addresses count), and phone numbers.
- Running several actions in a row, or an action from a routine.
- A diff of what changed outside Klip.

## 9. Open questions

Decided in this pass: Save in Klip's editor keeps approving actions (section 5); the run box counts Slack @names and #channels in Messages; routine files reject secrets with the same check.

1. Should @names and #channels typed into the answers count too? A Slack list pasted into "Who to write to?" would then get an exact count instead of "up to 10".
