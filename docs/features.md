# Klip: how it works and everything it does

The long version of the [README](../README.md). Design docs: [Project overview (PR/FAQ)](01-project-overview.md) and [high-level design](02-high-level-design.md).

## How it works

```
Panel (React) ──IPC──▶ Electron main ──spawns──▶ agent CLI ──MCP stdio──▶ ghost-hands (Python)
                         ▲   policy engine                                    │  screenshots, AX tree,
                         └──────── bridge: Unix socket + token ◀──────────────┘  mouse and keyboard
```

Before every action, ghost-hands asks the app over the **bridge** for a decision. The **policy engine** (`app/src/shared/policy.ts`) is a pure function. It returns allow, ask, or deny, and the model cannot change it. If the bridge is missing, every tool fails with `BRIDGE_UNAVAILABLE`. The ghost's color and position come from those same bridge events, so it never looks busy when it isn't.

**Your skills come along.** Agents can use the skills you installed in Claude Code (including ones synced from the Claude app), Codex and Kiro CLI. Start a message with `/name` to call one; Settings → Agent lists what each CLI has and turns this off. Skills add instructions only: agents still can't run commands or change files, and every desktop action still goes through the policy engine.

Each helper's color is who it is; change it from the helper's profile and it keeps its name and outfit. Every helper is Klip; its tab in the panel says which agent CLI it runs on (Kiro, Claude or Codex). On the desktop it stays unlabeled, and what it is doing shows on its badge and caption:

| Badge | Means |
|---|---|
| Blue dot | Thinking or looking at the screen |
| Amber ring (the color of Klip's paperclip) | Moving the mouse or typing |
| Pulsing purple dot, "Needs you" | Waiting for your approval (60 seconds, then it counts as declined) |
| Green check | Done |

**Receipts and History.** When a task that used your apps ends, its chat keeps a short receipt: how it ended, how long it took, how many steps, and how many you approved, declined or were blocked. Open it to see every step in order. Steps come from what Klip actually did, never from what the agent said it would do, and typed text shows only as a length. History in the sidebar lists past tasks for every agent, with filters for one agent or for tasks with skipped steps. Clear history deletes it all. Incognito runs leave no receipt.

**Follow-up questions.** When an agent needs you to choose before it can go on (which file, which account, whether to go ahead), it asks in the chat with two or three answers as buttons, instead of ending its reply with a question. Click one, press 1 to 3, or type your own answer in the message box, and the same task carries on. If you're away for a couple of minutes the agent pauses its turn, the buttons stay, and your answer picks up where it left off. Stop or Esc clears the question. Agents still pick a sensible default when a wrong guess wouldn't cost you anything. See D82 in the [high-level design](02-high-level-design.md).

**Helpers from templates.** Each ghost is a helper. **New helper** (⌘⇧N) opens a gallery: Job Hunter, Inbox, Outreach, Design Critic, Site Detective, Reading Notes, Errands, or Blank. A template sets what the helper does (its role, editable in its profile), its Brain level (Fast, Smart, Smartest), its traits and a few starter tasks. Design Critic only looks at the screen: Klip blocks every click and keystroke for it. Site Detective also reads the open web page (its text and outline, not its source code) and may scroll up to six times; it is blocked from everything else.

**Many ghosts, one desktop.** Up to five helpers. Any number can chat, but only one can use the screen, mouse and keyboard at a time. The others are told the desktop is busy and keep chatting. Visible helpers rest side by side along a bottom corner, one slot each. Drag one to the other side of the screen and they all move there. Drag helpers in the panel to reorder them (Klip, the first one, stays first), and hover one for the eye that shows or hides it.

**Not in your screenshots.** The ghosts are hidden from screenshots you take, and ghost-hands leaves Klip's windows out of the screenshots it sends the model. Some screen-recording and screen-sharing apps on macOS 15 and later can still show them.

**Asking first.** Each helper asks before important steps, or before every step, set in its profile. Helpers set to "Same as Settings" follow Settings.

| Setting | The helper asks before |
|---|---|
| Important steps (default) | the actions listed under "Important steps" below |
| Every step | every click, keystroke and scroll |
| Run free (Settings → Advanced, after a confirmation) | nothing. Only helpers set to "Same as Settings" |

**Don't ask again, for one task.** On a card for a plain step in an app that always asks (typing in Slack, say), tick "Don't ask again in Slack during this task" before you approve. The rest of that task skips the card for that kind of step in that app. It never covers sends, pressing Return in a messaging app (Return sends there), risky buttons, quitting an app, or anything blocked. A chip above the message box lists what you turned off, with Ask again, and it ends when the task does.

Templates never run free. Blocked apps, terminals, password fields and the per-task limits apply in every setting.

**Blocked:** Terminal, iTerm, Warp, Ghostty, Alacritty, kitty, WezTerm, Hyper, Tabby, Keychain Access, System Settings, Passwords, 1Password, Bitwarden, LastPass, Dashlane, Enpass, KeePassXC, Script Editor, Automator, Console, Activity Monitor, Shortcuts, terminals inside code editors, password fields, and Klip itself. In a code editor, Return and paste need your OK whenever Klip can't tell what has focus, even with Full access. This stops agents typing into a terminal; it isn't a sandbox, and an editor can still run things other ways, such as tasks.
**Important steps:** buttons like Send, Submit, Pay, and Delete; Return; ⌘Q and ⌘W; anything in Mail, Messages, Slack, Teams, or Discord.
**Limits per task:** 200 actions, 15 minutes, 8 failures in a row, or 10 sends (Send, Submit, Post, Publish, Reply all).
**Remote control off means look and point.** There is no separate Guide me setting any more. With Remote control off, an agent can look at your screen, read pages and documents, and point at a control with a short caption so you can click it yourself; Klip denies every click, keystroke, scroll, drag and app launch. Turn Remote control on and it does the clicking, with the same approvals as before. Agents you had set to Guide me come back with Remote control off.

**Watching:** "Study this" in the quick bar lets a helper watch the screen for up to 60 seconds, taking at most 12 still frames. There is no sound, the frames stay in memory and are never saved, and Esc or Stop ends it. It reports what the frames show, not what it can't see between them.
**Files:** agents can't change your files. The one exception is a note: a helper can save a Markdown or text file into its own task folder (up to 5 notes of 64 KB). You approve the first one in each task, and the chat shows it with Open and Reveal in Finder.
**Typed text:** when a helper asks to type, the approval card shows the text. It is kept only while the card is up. Never stored or logged: the audit log keeps the length only. Text for a password field is never sent or shown.

During ghost tasks, only ghost-hands is connected to the agent, unless you add a server yourself.

**Connections (your own MCP servers).** Settings → Connections lets you add other MCP servers by name, command, arguments and environment, or import them from `~/.claude.json`, `~/.mcp.json`, `~/.codex/config.toml` and `~/.kiro/settings/mcp.json` (Klip only reads those files and never writes them). Each server starts off. Its rule is Ask each time (the default), Allow read tools (tools the server marks read-only), or Off, and once Klip has listed a server's tools you can set a rule per tool. Every call goes through Klip: Kiro CLI's permission request, or for Claude Code a permission tool in ghost-hands that asks Klip over the bridge. Asks show a card that expires in 60 seconds, Pause holds calls and Esc stops them, tools whose names look like sending (send, post, reply, email, message…) count toward the 10-send limit and always ask outside Full access, and the audit log keeps only the tool's name and the arguments' length. Secrets are kept in your Mac's keychain and never shown again. Codex isn't supported yet, so Codex agents never get these servers. Klip checks each call, but it can't see what a server does once you approve it, so add only servers you trust. See D65 in the [high-level design](02-high-level-design.md).

**Models.** Each helper can use any model its agent CLI offers: open the helper's profile and pick one under Advanced. Klip asks the CLI for the list (`kiro-cli chat --list-models`, `codex debug models`, Claude Code's model aliases), so new models show up without updating Klip. You can also type any model name the CLI accepts.

**Moods.** Helpers look how much of their agent CLI's usage limit is left: full of energy under 50% used, OK until 85%, then exhausted. Idle helpers get bored, then nap. Klip reads the numbers from each CLI (`kiro-cli … /usage`, `claude -p /usage`, Codex's app-server `account/rateLimits/read`); see them under Settings → Usage limits.

**Style.** Costumes and hairstyles unlock by milestones, and they're free and stay on this Mac. The easy ones come from finishing tasks and asking about your screen. The harder ones come from using Klip's own features: saving a Routine unlocks the middle-part perm, running Routines the laptop and the afro, turning on a Scheduled routine the suit, and saying yes to a habit offer the sprout. There are also a baseball cap, mustache, lab coat, and a Christmas set (Santa hat, reindeer antlers, candy cane, lights). Each ghost wears one costume and one hairstyle.

**Shortcuts.** ⌘1–⌘5 pick a helper, ⌘/ lists every shortcut, and ⌥⌘. stops every helper. The menu bar icon shows each helper's status.

**Quick bar.** ⌥Space from any app opens a small box to type a task or ask about your screen ("About my screen" only looks, never acts). Replies and approvals show right there. ⌘R turns remote control on for that helper. The first time, a short notice says what an agent with your mouse and keyboard can do and see, and how to stop it; tick "Don't show this again" to skip it. The same fine print is in Settings → This Mac.

**Spots when you're stuck.** With the assistant on, Klip can notice a dialog that has sat open for two minutes (it offers to read it to you, look only) or a web form you stopped filling in partway (it offers to finish it, asking first). It reads only whether the front window is a dialog, a tab's title, and when you last pressed a key, never what is in the window or what you type. Settings → Assistant shows a status line that says whether Klip is listening or what is stopping it, and the last thing it held back and why.

**Clipboard nudges (off until you turn the Clipboard group on).** Copy a tracking number, a date, a street address or an error message, and Klip offers one step: check the package, add it to Calendar, open it in Maps, or explain the error. It looks at a copy only right after you make it, never at anything a password manager marked secret, and drops anything that isn't one of those four on the spot. What it matched goes only into the task you tap.

**Habit memory (off until you turn it on).** Klip can learn when and where you run your Routines, then offer one at the usual time and place ("It's Monday morning and you're in Gmail. Run Weekly report?"), or offer to save work you keep repeating as a new Routine. Turning it on shows exactly what it writes down: the time, which Routine by its id, why it ran, the app or one of a short list of site names, how it ended, and how you answered offers. Never window titles, web addresses, page text, keystrokes, what you copy or what you ask agents. It stays on your Mac in one log and one Markdown file, `habits.md`, which you can read and edit in Settings → Assistant → What Klip knows: delete a line to make Klip forget it, add rules like "never suggest on: Chase", or press Forget everything. Each offer has "Why am I seeing this?". No model is used to notice or word an offer; only Write it for me, in the draft that Make a Routine opens, asks your AI app, and only when you tap it. Real habits take a few weeks to form, so the demo uses a seeded six-week history (`KLIP_HABITS_SEED=1`, development builds only; a packaged Klip ignores it), and `app/src/main/habits/seed.test.ts` shows the same habits forming from real events. See `docs/20-habit-memory.md`.

**Reading long pages and documents.** Remote control no longer has to scroll to read. `read_page` with `all_text` returns a whole web page's text, and `read_document` returns the text of the PDF, Word, RTF, HTML or text file open in the front window, page by page with page markers, so the agent can tell where each page starts. Scroll panes now show up in the screen list with how far along they are and which way they can still move, and every scroll says whether the view actually moved. Scanned PDFs have no text to read; for those it falls back to looking at the screen.

**You can watch it read.** When an agent looks at your screen or reads a page or document, its ghost sweeps the window it is reading, a faint frame marks the window, and Klip's chat fades to about half so the window shows through. For a document it follows real progress, page by page ("page 4 of 12"). Reading never moves your real mouse; the cursor only moves when an agent clicks or scrolls, as before.

**When an agent can only point.** If Remote control is off and you ask for something that needs clicking, it no longer gives you a list of steps. It says so in a line, and the chat shows one button, "Turn on Remote control and do it", that switches Remote control on and runs your request again. Agents also open the app or site they need themselves, and pick a sensible default (like "cheapest, any date") rather than asking, unless a wrong guess would cost you something.

**A plan you can see.** For a task of more than a few steps, the agent writes a short plan first, with a "done when" it can check (a count, or something it can see on screen). The chat shows it as a checklist above the steps, and the agent marks steps as it goes. Before it says it is finished, it checks the plan's "done when" against what it saw; if that isn't met, it keeps going or says exactly what is missing. A plan only shows what the agent intends: every click and keystroke still goes through the same approvals and limits.

**Remote control keeps trying.** Each look at the screen now says whether your last step changed anything. If nothing changed, the agent is told what to try next, and the advice gets stronger each time: look again, switch to the keyboard, close and reopen, then restart the app (it asks you first, because unsaved work can be lost) or take a different route. It also sees a list of what it already tried, so it doesn't repeat itself, and it stops and tells you exactly what blocked it when every route has failed. Limits per task are now 200 actions, 15 minutes and 8 failures in a row.

**Text first.** When an agent looks at your screen it now gets the text and controls of the front app, not a picture. An image of your screen is sent to your AI app only after you say yes, once per task (or when you asked for the look yourself, like "About my screen"), and the card says where it goes. The activity list shows "Sent an image of Safari" or "Looked at Safari". Settings → Privacy says what is sent to your AI app.

**Local models (optional).** If you have [Ollama](https://ollama.com) and a model, Klip can run the private kinds of work on it, on your Mac, so what it reads never leaves. Habits and tapped offers run in the background, so they use a local model by default when one is installed; when you ask Klip to look at your screen (About my screen, Break this down, Hey Klip), and for normal chat and Remote control, it uses your AI app unless you change it. Settings → Local models shows what is installed, has an **Install local model** button (it downloads about 7.7 GB from Ollama's library, only after you press it), makes a model ready for agents, and lets you pick, for each kind of work, **Local when installed**, **Local only** or **My AI app** (the last shows a warning for the private kinds). With no local model, nothing changes except one line that says a local model would be more private, with a link. Claude Code and Codex can run on a local model; Kiro CLI can't. Small models are slower and make more mistakes on long tasks. See `docs/22-local-models.md`.

**Break this down.** Under the + in the quick bar (or ⌘B), or in the chat's + menu. The helper looks at what is on your screen, a website, a UI design, a hardware project or an app, works out how it is made, and writes a specs doc into the chat: summary, layout and design or parts list, the likely tools and why, an ordered build plan, and what it couldn't see. It marks anything it only inferred, and approximate values with ~. It never saves a file unless you ask. With Remote control off it looks and may scroll a few times (up to six). With Remote control on it can also click through tabs and open the browser's inspector to read the HTML, CSS and requests, and every step goes through the same approvals as any other. It can't read the clipboard or a page's source directly, and it only does web research if its own agent CLI can.

**Dictation.** ⌥⇧Space to talk and again to send. Speech is turned into text on this Mac and goes only into your message box.

**Attachments and math.** Paste or drop up to 6 files (10 MB each) into a message; the helper is told where they are. Replies render Markdown and math (KaTeX).

**Assistant (proactive mode).** Off until you read a short pact and switch it on in Settings → Assistant. Then a helper can notice a few local facts (which app is in front, how long since you typed, how often you copy between apps) and offer one specific thing, at a pause, a few times a day. It backs off each time you say no: a day, 3 days, a week, a month, then it stops. Tips are grouped (Helping hand, Productivity, Focus, Health, Shortcut tips); each group is one switch. What it noticed is forgotten when you close the lid, lock, sleep or quit. Details: [docs/09](09-proactive-mode-hld.md), [docs/10](10-proactive-mode-lld.md), [docs/11](11-clippy-reborn.md), [docs/12](12-proactive-settings-and-motion.md).

**Catch up on messages.** With the Messages group on, when Gmail, Instagram, Messenger or LinkedIn shows 10 or more unread in its tab, or Slack, Messages, Mail, Discord, WhatsApp or Teams has that many on its Dock icon, Klip offers once, at a pause: "23 unread messages in Gmail. Want help catching up?" A tap reads the unread conversations and gives you one line each, and it never replies, sends or marks anything. Klip reads only the number, never who wrote or what they said. See D83 in the [high-level design](02-high-level-design.md).

**Study help.** With the Study help group on, when a coursework site like Canvas, Google Classroom or PrairieLearn has been in front for a few minutes and you've stopped typing, Klip offers to explain what the assignment is asking. It explains; it never does the work for you. It's the one tip that still comes through in study mode. Habit memory also learns which coursework sites you use, so it can tell when homework usually happens. See D84.

**Breaks, feeds and long reads.** With the Assistant on, Klip offers a stretch and an eye rest after about 50 minutes without a break, a "welcome back" with a way back to the app you were in, a 5-minute timer after five minutes of scrolling a feed, and a 3-line TL;DR when you're reading a long article. It tells these apart from timing, the app, the tab's title and the site's name (like medium.com, never the address), with no screenshot, no page text and no model. The page is read only when you tap TL;DR, and that runs on a local model when you have one. See [docs/24](24-wellbeing-and-reading.md).

**Scheduled.** Under Settings → Assistant → Scheduled, a scheduled routine is a Markdown document in a folder, like a lab report: a goal, inputs to ask you, sources to check (URLs, folders, apps), your context, what to remember, numbered steps, checks, how to report, who to message and in what words, when to stop and what never to do. **New daily routine** and **New weekly routine** make an example; **Edit** opens it in Klip's own editor (tinted sections, the line a mistake is on, **Save**, **Test**, **Save and turn on**), and **Test** runs it once now. **Delete** (in the list and in the editor) asks first, then moves the file to the Trash, so you can put it back from there; Klip forgets that you approved it, so a file you put back needs your approval again. A file runs only after you review it and approve that exact text (Klip refuses if the file changed while you were reading it); any change, including one made by another program, stops it until you approve again. A file with a password or a key in it is rejected. A file can only make an agent more careful, never less: it can't set an approval mode, turn on auto-run or raise a limit (a file that tries is rejected), and everything the agent does still goes through the same approvals. Klip offers the routine at its time (`daily 08:30`, `weekdays`, `weekly mon 09:00`, `monthly 1 09:00`, or `on-wake` for the first time you're back at your Mac each day) and runs it when you tap **Run it**, or **Run now** in Settings. It runs only while Klip is open and you are at your Mac, and it uses your AI app. Time schedules fire at that minute, so `on-wake` is the one for "when I turn on my computer". The format is in `docs/16-routine-files.md`.

**Routines.** Panel → **Routines** keeps tasks you do again and again as Markdown files in the same format as scheduled ones, without a schedule: start from one of three generic starters (**Do a task**, **Fill in a form**, **Send a message**), each with every section already in it and a hint line (`<!-- … -->`, ignored when it runs) under the ones left empty, and press **Run now** (also in the quick bar's **+** menu, and in the **/** menu of the quick bar and the chat, after the agent's skills). A box asks for the routine's inputs first, lets you pick which agent runs it, and says how many people and channels it will write to and whether each send asks you; a run is a new incognito chat with **Pause** and **Stop**, and Esc stops it. **Schedule it** copies a routine into Scheduled at a time you pick; the copy runs only after you review it there, and the routine stays. A routine runs only after you approve that exact text (saving it in Klip's editor approves it; a change made anywhere else needs approving again), only your clicks can make, run or delete one, a file can't loosen any approval or limit or hold a password, and every send still goes through your approvals and stops at the per-task send limit. The format is in `docs/17-actions.md`.

**Labs.** Team up (one helper leads and hands parts of a task to the others) is off by default. Turn it on in Settings → Advanced → Labs.

## Tests

```sh
cd ghost-hands && uv run python -m pytest   # 281 tests: coordinate mapping, key combos, actuator safety, bridge, sensing, no screenshot on disk
cd app && npm test                          # 835 tests (81 files): policy, protocol, ghost state machine, tips, recipes, routine and action files, backend parsers, skills
cd app && npm run typecheck
```

Property-based tests use Hypothesis and fast-check. No test moves the real mouse or captures the screen. macOS calls sit behind a `Desktop` interface with a fake for tests.

## Repository layout

| Path | What |
|---|---|
| `app/src/main` | Electron main process: windows, bridge server, approvals, backends, store |
| `app/src/shared` | Pure, tested logic: protocol schemas, policy engine, ghost state machine, achievements, helper templates |
| `app/src/renderer` | Overlay (the ghosts) and panel (chat, Tasks, Style, Settings, New helper) |
| `ghost-hands/src/ghost_hands` | MCP server; `core/` is pure logic, `macos/` is the only code that touches macOS |
| `.kiro/` | Specs, steering docs, hooks and custom agents (`policy-auditor`, `spec-auditor`, `test-smith`) used to build this with Kiro |
| `docs/assets/ghost-sticker-sheet.png` | Source art for every ghost and status icon |
