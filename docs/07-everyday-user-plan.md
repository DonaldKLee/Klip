# KiroGo for Everyday People: Product Plan

| Field | Value |
|---|---|
| Status | Partly built: Phase 0 and the template gallery (section 0). The rest is in the [backlog](08-backlog.md) |
| Owner | Donald Lee |
| Last updated | October 30, 2026 |
| Scope | After the hackathon. Several items here (a phone app, paid plans) are out of scope in `.kiro/steering/product.md` for the hackathon build; this doc doesn't change that |
| Related | [Production readiness](06-production-readiness.md), [HLD](02-high-level-design.md) |

## 0. What's built

Built without new dependencies or services. Decisions D26–D30 in the [HLD](02-high-level-design.md) record the details.

| Plan item | Section | Built as |
|---|---|---|
| Remove "From Claude Code, 10 min. ago." | 4.1 | The model note shows only when a list couldn't be fetched |
| Agent CLI and model pickers, refresh | 4.1, 4.2 | Moved under **Advanced** in the helper's profile, as "Connected app" |
| Brain level | 4.3 | The pace, renamed Usual · Fast · Smart · Smartest |
| Approval mode in the composer | 4.1 | Gone. Each helper has its own setting in its profile (Important steps, Every step, or Same as Settings). Run free is only global, under Settings → Advanced, with a confirmation. A "Run free" chip shows in the composer when it applies |
| Token counts in Wardrobe | 4.1 | Replaced by milestone unlocks; renamed **Style**. Earlier finished tasks count |
| Activity's duplicate lines and seconds | 4.1 | **Tasks** view: steps grouped under the task, one line each, minutes only, a second line only when something went wrong |
| Seven-deadly-sins subtitles | 4.1 | Removed |
| MCP note in Settings | 4.1 | Moved to Settings → Advanced |
| Unlabeled header icons | 4.1 | Labeled sidebar: Tasks, Style, Settings, Hide helpers. Icons stay only in the narrow layout |
| Glance | 4.1 | "About my screen" in the quick bar, highlighted when the question mentions "this", "here" or the screen |
| Renames | 4.3 | Helper, Brain, Connected app, Tasks, Style, Team up, "Using your Mac", "off-limits for helpers". Code and docs keep the internal terms |
| Templates | 5.4 | Job Hunter, Inbox, Outreach, Design Critic (look-only, enforced by the policy engine), Errands, Blank. Each sets role, Brain level, traits, approval setting and starter tasks. Memory sources are asked for in the first message until Memory exists |
| Mascot size and costume anchors | 5.5 | Measured per sprite by `app/scripts/mascot-geometry.py`; each mascot is scaled to the same visual mass with a CSS transform, and each costume attaches to measured anchors with a per-mascot tune table. Checked on a contact sheet (`panel.html#contact` in development). Deviation: scaling happens at run time rather than by re-rasterizing the sprites, so the art files stay as drawn |
| Shortcuts | 5.6 | ⌘1–⌘5, ⌘⇧N, ⌘/ sheet, ⌘Return/⌘Delete on a focused approval card, ⌥⌘. stop every helper |
| Menu bar icon | 5.2 | Helper status, Open, Stop every helper, Hide, Quit |

Not built: first-run sign-in, task card with live steps, Memory, schedules and triggers, approval previews, the phone, the built-in Brain, payments, the installer, original mascots. See the backlog.

## 1. Who this is for

**Katie, 27, between jobs.** She has a MacBook and an iPhone. She has used ChatGPT, never a terminal, and has never heard of an "agent CLI" or "MCP".

What she wants, in her words:
- "Apply to these ten jobs for me. Use my résumé, and tell me before you hit Submit."
- "Answer from my stuff. What did the recruiter at Shopify say last week?"
- "Every Monday, find new UX jobs in Toronto and put them in my sheet."
- "Write cold emails to these five founders, and let me read them first."
- "Look at my portfolio site and tell me what's off with the design."
- "I'm on the bus. Did the applications go through? OK, approve that one."

What she won't do: install Node, run `kiro-cli login`, pick between Kiro CLI, Claude Code and Codex, or read "cached input doesn't count".

**Also served:** David, who runs a two-person shop and wants invoices filed and customers emailed. Ashley, a designer who wants a UI/UX critic that can see her screen.

### The test for every screen

> Could Katie use this the first time, without a tutorial, and trust it with her email?

Anything that fails that test is removed, renamed, or moved to an "Advanced" screen.

## 2. What the product does, in Katie's words

1. **Helpers.** Up to five little characters, each good at one thing: Job Hunter, Inbox, Outreach, Design Critic, Errands. Each has a name, a look and a personality. You start one from a ready-made template in two taps.
2. **Ask or assign.** Ask a question, or give it a task. It uses your Mac while you watch, or works in the background and tells you when it's done.
3. **It knows your stuff.** Point it at a folder, your résumé, or a few sites. It remembers what matters about you and your tasks, and you can see and delete what it remembers.
4. **It asks before anything that counts.** Sending, submitting, paying and deleting always wait for your OK, on your Mac or your phone.
5. **On repeat.** "Every Monday at 9" or "whenever a new email from a recruiter arrives".
6. **On the go.** Your phone shows what each helper is doing, lets you approve or decline, and lets you start a task that runs on your Mac.

## 3. What blocks Katie today, in order

| # | Blocker | Where it shows today | Fix |
|---|---|---|---|
| 1 | **Install needs a terminal.** Node, npm, uv and an agent CLI, each signed in separately. | README, setup checklist | One downloadable, signed `KiroGo.app` with everything inside (P0 in doc 06), and **a built-in agent with KiroGo sign-in** (section 9) so no CLI is needed. Bring-your-own CLI stays, under Advanced. |
| 2 | **Developer words.** "Agent CLI", "MCP servers", "ghost-hands", "tokens", "Claude Code default", "Installed and signed in". | Settings, Profile, Wardrobe | Plain words: Helper, Brain (model), Skills, Ask first. Glossary in section 5.4. |
| 3 | **Seven choices before the first task.** CLI, model, pace, three traits, approval mode, permissions, disclosure. | Profile, Settings, setup | Templates choose all of this. First task within 60 seconds of opening the app. |
| 4 | **No "what is it doing right now" for long tasks.** The Activity view is a raw action log. | Activity | A task card with steps in plain language and a live preview (section 6.4). |
| 5 | **Only works while the Mac is in front of her.** | Whole app | Phone companion for approvals and status (section 8). |
| 6 | **Nothing repeats.** Every task is typed in again. | Whole app | Saved tasks and schedules (section 6.6). |

## 4. Remove, hide or rename

Items are removed from what Katie sees. Most of the code stays, and moves behind **Settings → Advanced**.

### 4.1 Remove from the main UI

| What | Where | Why | Instead |
|---|---|---|---|
| "From Claude Code, 10 min. ago." and the cached-list notes | Profile → Model note | Plumbing, not information. Katie doesn't care where a list came from. | Nothing. Show a note only when something is wrong ("Couldn't reach your Brain. Using the usual one."). |
| The refresh button next to Model | Profile | Lists refresh on their own (D25). A manual refresh is a developer's tool. | Move to Advanced. |
| "Agent CLI" picker (Kiro / Claude Code / Codex) and the "Default" option | Profile and Settings | Katie doesn't know what these are, and picking one starts a fresh conversation without explaining it. | A **Brain** picker with plain options: "Fast", "Smart", "Smartest", plus "Use my own Kiro, Claude or Codex" under Advanced. Map the options to models per provider using the live catalogs (D25). |
| The "Ask every time / Ask when risky / Run free" mode menu in the composer | Chat composer | It's in every message box, and "Run free" next to Send invites a mistake. | One setting per helper: "Ask before sending, submitting, paying or deleting" (on, locked on for email and money templates). Run free moves to Advanced, with a confirmation. |
| Token counts and token prices | Wardrobe | "0 tokens to spend" and "cached input doesn't count" are API billing words. Spending money-like units to dress a character also confuses what's billed. | Costumes unlock by **milestones** ("first job applied", "10 tasks done"), the original design. Paid plans never touch costumes. |
| Seconds in timestamps, and the duplicate second line ("Look at the screen" / "observed the screen") | Activity | Twice the text for the same fact. | One line per step, minutes only, grouped under the task. |
| Seven-deadly-sins subtitles (Greed, Sloth…) | Profile traits | Fun once, but it reads as a joke on a screen where people set up their email helper. | Keep the traits, drop the sins. Templates set traits; most people never see them. |
| "KiroGo connects only its desktop tools… MCP servers…" | Settings | Correct, and meaningless to Katie. | Move to Advanced → Safety details. |
| Separate Eye, List, Hanger and Gear icons with no labels | Panel header | Four unlabeled icons. | Labeled sidebar items: Helpers, Tasks, Memory, Settings (section 6.1). |
| "Glance" as a mode name | Quick bar | Jargon. | "Ask about my screen". The quick bar offers it automatically when the question mentions "this" or "here". |

### 4.2 Hide behind Advanced (keep the code)

Bring-your-own agent CLI, model names, pace, Crew (already in Labs, D24), approval modes, MCP and "use my own setup" (the saved TODO), Activity's raw action log, ghost-hands error codes.

### 4.3 Rename

| Today | For Katie |
|---|---|
| Ghost | **Helper** (the character is still a ghost; the role is a helper) |
| Agent CLI / backend | Brain (under Advanced: "Connected app") |
| Model | Brain level: Fast · Smart · Smartest |
| Approval mode / Ask when risky | Ask before important steps |
| Possession / "Using your mouse" | "Using your Mac" |
| Glance | Ask about my screen |
| Activity | Tasks |
| Wardrobe | Style |
| Crew | Team up |
| Policy denied / blocked app | "That's off-limits for helpers" + a reason in one line |

## 5. UI design

### 5.1 Principles

1. **One obvious next step on every screen.** The message box is focused when the window opens (already true, D23).
2. **Show progress as the person would describe it.** "Opening LinkedIn · Filling in the form (3 of 6) · Waiting for you", not "observe_screen, click_element".
3. **The character means status.** The helper's face and pose say what it's doing, so the dock row reads at a glance. Text always says it too (accessibility).
4. **Never surprise with money, messages or deletion.** Those steps always show a preview card.
5. **Consistent geometry.** Every helper is the same visual size, and every costume sits correctly on every mascot (section 5.5).

### 5.2 Windows

| Window | Opens with | Purpose |
|---|---|---|
| **Quick bar** (exists) | ⌥Space from anywhere | Ask or assign in one line. Pick a helper with ⌘1–⌘5. Answers show inline; long tasks become a task card. |
| **Home** (the panel, centered, D23) | Clicking a helper, ⌥⌘G, the Dock | Everything else. Opens in the same place every time, ready to type. |
| **Desktop helpers** (overlay, exists) | Always on | The characters. They walk to where they're working and show approval bubbles. |
| **Menu bar icon** (new) | Click | Status of every helper, Pause all, Quit. A Mac app without one feels broken when the window is closed. |

### 5.3 Home layout (860 × 720)

```
┌───────────────────────────────────────────────────────────────────────────┐
│  ● ● ●                                         [Pause all]   Katie ▾      │
├────────────────────┬──────────────────────────────────────────────────────┤
│  HELPERS           │  Job Hunter · Working · step 3 of 6       [Stop]     │
│  🟧 Job Hunter  ●  │  ┌────────────────────────────────────────────────┐  │
│  🟦 Inbox      2   │  │ ▶ Applying to "Product Designer, Shopify"      │  │
│  🟪 Outreach       │  │   ✓ Opened the job page                        │  │
│  🟩 Design Critic  │  │   ✓ Filled in name, email, phone               │  │
│  ＋ New helper     │  │   ● Uploading your résumé…                      │  │
│                    │  │   ○ Answer "Why Shopify?" (asks you first)     │  │
│  TASKS             │  │   ○ Submit (asks you first)                    │  │
│  ⟳ Mondays 9:00    │  └────────────────────────────────────────────────┘  │
│    UX jobs → Sheet │                                                      │
│  ✓ Yesterday       │  (chat with Job Hunter below the card)               │
│    Cold emails ×5  │                                                      │
│                    │                                                      │
│  MEMORY            │  ┌────────────────────────────────────────────────┐  │
│  📄 Résumé.pdf     │  │ Message Job Hunter…                      🎤  ↑ │  │
│  📁 Job search     │  │ ＋ Attach   📅 Repeat   👀 About my screen     │  │
│  ⚙ Settings        │  └────────────────────────────────────────────────┘  │
└────────────────────┴──────────────────────────────────────────────────────┘
```

**Sidebar:**
- **Helpers:** character, name, and one status word or an unread count.
- **Tasks:** running, scheduled and done; replaces Activity.
- **Memory:** files and folders the helpers may read, plus the facts they remember.
- **Settings.**

**Main area:**
- **Header:** the helper's name, its current state in words, and Stop.
- **Task card:** pinned on top while a task runs.
- **Chat:** below the card.

**Composer row:**
- Attach adds a file, folder or link to this task or to Memory.
- Repeat turns this message into a schedule.
- "About my screen" is today's Glance.

The approval mode, Brain and Crew controls are gone from the composer.

### 5.4 Helper templates (the "make an agent" screen)

"New helper" opens a gallery, not a form.

| Template | What it's set up to do | Brain | Asks before | Remembers |
|---|---|---|---|---|
| **Job Hunter** | Find jobs, fill in applications, track them in a sheet | Smart | Submit, Send | Your résumé, job preferences, applications so far |
| **Inbox** | Triage, draft replies, file receipts | Fast | Send, Delete, Archive all | Who matters to you, your sign-off |
| **Outreach** | Research people, write and send cold emails in your voice | Smartest | Every Send | Your pitch, past emails, who you've contacted |
| **Design Critic** | Look at a screen or URL and critique the UI/UX | Smartest | Nothing (look-only) | Your brand rules, past feedback |
| **Errands** | General Mac tasks: files, forms, settings in apps | Fast | Send, Submit, Pay, Delete | Nothing by default |
| **Blank** | Name it and describe it in a sentence | Smart | Send, Submit, Pay, Delete | What you tell it to |

**What a template contains:**
- name, look and costume suggestion
- a one-paragraph role (today's personality prompt)
- Brain level
- "ask before" rules: they can only make the policy stricter, never looser (tenet 3)
- Memory sources it asks for ("Add your résumé")
- 2–3 starter tasks shown as tappable examples

Templates map onto what exists: personality (traits.ts), the per-ghost model (D25), approval mode, and the policy engine.

**Creation flow:**
1. Pick a template.
2. Add the one thing it asks for (for example the résumé).
3. Tap a starter task.

No settings screen.

### 5.5 Mascot and costume consistency

**Measured today** (visible pixels in each 256 × 256 sprite):

| Mascot | Visible size | Fills | Top to bottom |
|---|---|---|---|
| Kiro ghost | 250 × 251 | 96% | y 2–253 |
| Claude crab | 229 × 154 | 54% | y 51–205 |
| Codex plush | 221–228 × 194–228 | 67–77% | y 14–242, differs per color |

So one helper looks about 1.6× bigger than another in the same row. The sidebar shows this today (the ghost next to the crabs). The costumes (`Costume.tsx`) are drawn in one coordinate box tuned for the ghost, so a hat floats above the crab and the scarf misses the plush.

**Fix:**
1. **Normalize every sprite** to the same visible box: the same height (for example 200 px in a 256 canvas), bottom-aligned on a shared baseline, horizontally centered. Do it once in an asset step; don't scale at run time.
2. **Give each mascot an anchor sheet** that costumes attach to, instead of fixed coordinates:

   ```ts
   interface MascotAnchors {
     crown: Point      // top of the head: hats, horns, halo, crown
     eyes: Point       // center between the eyes: shades
     eyeSpan: number   // distance between the eyes: scales shades
     neck: Point       // scarf, bow tie, bolts
     neckWidth: number // scales scarf and cape
     hand: Point       // pumpkin pail
     ears: [Point, Point] // headphones
     tilt: number      // degrees: some mascots lean
   }
   ```

   Then each costume is drawn once, relative to its anchor, and scaled by `eyeSpan` or `neckWidth`.
3. **Check it with a contact sheet:** every costume on every mascot in every color, rendered from tests. That's 3 mascots × 6 colors × 12 costumes = 216 tiles, reviewed by eye once per art change.
4. **Own the mascot.** The Claude crab and the Codex plush resemble other companies' characters. For anything sold, ship one original KiroGo character family (section 10.4).

### 5.6 Shortcuts

Each shortcut is shown next to its control the first time, then in a ⌘/ cheat sheet.

| Action | Shortcut | Notes |
|---|---|---|
| Quick bar | ⌥Space | Exists |
| Talk to a helper | ⌥⇧Space, again to send | Exists |
| Open Home | ⌥⌘G | Exists |
| Pick helper 1–5 | ⌘1–⌘5 | In the quick bar today; add to Home |
| New chat | ⌘N | Exists (D22) |
| New helper | ⌘⇧N | New |
| Ask about my screen | ⌘G in the quick bar | Exists (Glance) |
| Stop the helper using the Mac | Esc, or move the mouse | Exists; keep it the most prominent hint |
| Pause every helper | ⌥⌘. | New; also in the menu bar |
| Approve / Decline the visible card | ⌘Return / ⌘Delete | New; only while a card has focus, never global |
| Close the window | Esc | Exists (D23) |
| Shortcut sheet | ⌘/ | New |

There's no global hotkey for Approve. Approving must always be a deliberate act on a visible card.

## 6. What to build, by screen

### 6.1 Home: covered in 5.3.

### 6.2 First run (target: first task in under 60 seconds)

1. "Hi, I'm Mist." The character waves, with one button: Continue with Apple / Google / email. That creates a KiroGo account for the built-in Brain (section 9).
2. "To help on your Mac, I need two permissions." One button opens both System Settings panes in turn, and the screen ticks them off live (polling exists).
3. "What should I help with first?" Template gallery (5.4).
4. A starter task runs while she watches.

People who bring their own Kiro, Claude or Codex install choose "I have my own AI app" in step 1, which is today's checklist.

### 6.3 Approvals (exists: refine)

- **Preview what will happen:** for Send, the email itself (to, subject, body); for Submit, the filled-in form fields; for Pay, the amount and merchant.
- **Buttons:** Approve, Edit first, Decline.
- **Quiet countdown:** keep the 60 seconds (security rule 5), with a "Remind me" button that extends once by 5 minutes.
- **Same card on the phone (section 8):** whichever device answers first wins, and the other card disappears.

### 6.4 Task card

Steps come from the agent's plan plus real bridge events (tenet 1: never decorative). Each step shows done, running, next, or "asks you". After a task:
- a one-line result ("Applied to 6 of 8. 2 need a cover letter.")
- links to what changed (the sheet, the sent emails)
- "Do this every week?"

### 6.5 Memory

- **Folders and files:** read access only, per helper.
- **Facts:** "Prefers remote roles", "Signs emails 'Best, Katie'". Each fact can be edited or deleted, and comes with "Learned from: chat on Oct 30".
- **Never stored:** passwords, card numbers, anything typed into password fields (security rule 4, enforced today).
- **"Forget everything from this chat":** one button.

Built on the existing per-chat context (D22) plus a small per-helper fact store.

### 6.6 Repeat and triggers

- **Schedules:** every day or week at a time ("Mondays 9:00").
- **When something happens:** a new email from a sender or with a word, a file added to a folder, a calendar event starting.
- **If the Mac is asleep:** the schedule waits and runs at wake, with a notification. It never runs while the screen is locked (HLD non-goal).
- **Approvals still apply:** an unattended task that hits an "asks you" step sends the card to the phone, and times out to Decline.

## 7. Safety, made simple

The policy engine stays exactly as strict. The changes are in how it's explained:

- **Off-limits list in plain words:** "Helpers can never open Terminal, your passwords, Keychain or System Settings, and never type into password fields."
- **Undo where it's cheap:** moved files can be moved back; drafted emails stay drafts.
- **"Why did it stop?"** One sentence plus what to do ("Outreach wanted to send 5 emails. Approve them one by one, or all at once from the preview.").
- **"Approve all 5" for batches:** one card listing every item, each with its own checkbox. Each item is still a separate policy decision.
- **Kill switch stays the biggest promise:** Esc, move the mouse, or Pause all, on the Mac or the phone.

## 8. On the go: the phone companion

**What it does:**
- **Status:** every helper's state and the live task card. A screenshot preview appears only if the user enables it, and is blurred by default.
- **Approvals:** approve, edit or decline cards.
- **Start a task:** typed or spoken, run on the Mac.
- **Results:** notifications when tasks finish.

**What it doesn't do:** control the phone itself, or run helpers without the Mac.

**How it stays safe:**
- **Pairing:** pair once with a QR code shown on the Mac.
- **Relay:** messages go through a relay that only sees ciphertext. The phone and Mac hold the keys, and nothing listens on the local network.
- **Decisions stay on the Mac:** the Mac's policy engine checks every approval from the phone, exactly like a click on the Mac. The phone is just another approval surface, never a policy source (tenet 3).
- **Limits:** a lost phone can be unpaired from the Mac. Approvals from the phone expire on the same 60-second clock.

**Build order:**
1. Notifications plus approve/decline, which covers the "I'm on the bus" case.
2. Status and task cards.
3. Starting tasks.

## 9. The built-in Brain

Non-technical users won't install an AI CLI, so KiroGo needs an AI that works out of the box:

- **Built-in:** KiroGo account sign-in. Model calls go through KiroGo's service to a model provider (Brain levels map to models chosen by us, refreshed without app updates, the same idea as D25).
- **Bring your own (Advanced):** today's Kiro CLI, Claude Code and Codex support, unchanged.

**Honesty rules (tenet 5, "honest about the cloud"):**
- First run says plainly: "To work, your helper sends your request and screenshots to our AI service. We don't keep screenshots after the task."
- Show which helpers send what.
- Memory stays on the Mac unless the user turns on sync.

**Cost risk:** screen tasks send many screenshots. Measure cost per task on the hero tasks before setting prices (section 10.3).

## 10. Revenue

### 10.1 What people would pay for

The sources below are ordered by how directly they solve Katie's problem.

| Source | What the customer gets | Why they'd pay | Notes |
|---|---|---|---|
| **Subscription for the built-in Brain** | No setup, more tasks per month, the Smartest level, schedules | It removes the install problem, and gets the job done | Main revenue. Gross margin depends on model cost per task. |
| **Phone companion** | Approvals and status anywhere | "On the go" is the stated need | Bundle in the paid plan rather than selling separately. |
| **Helper packs** | Expert templates: "Job search pro" (tailored cover letters, tracking sheet), "Freelancer inbox", "Shop owner" | Faster results for a specific job | One-off purchase or in the top plan. Later, a store for creators with revenue share. |
| **Teams** | Shared helpers, shared Memory, an admin's off-limits list, audit export | Small businesses (David) | Per-seat. The audit log and policy engine already exist. |
| **Usage top-ups** | Extra tasks beyond the plan | Busy weeks (job-hunting season) | Simple packs, never surprise overage charges. |

**Not revenue:** costumes and styles stay free and earned. Selling cosmetics next to a tool that handles your email undercuts trust, and the current token economy should go (4.1).

### 10.2 Plans (hypothesis to test, not a decision)

| | Free | Plus | Pro |
|---|---|---|---|
| Helpers | 1 | 5 | 5 + packs |
| Tasks per month | A small number, to try it | Enough for daily use | High, plus top-ups |
| Brain | Fast | Fast, Smart | All, including Smartest |
| Schedules and triggers | — | ✓ | ✓ |
| Phone companion | Notifications only | ✓ | ✓ |
| Bring your own Kiro/Claude/Codex | ✓ (unlimited, you pay your provider) | ✓ | ✓ |

The numbers (task allowance, prices) come from measurement (10.3), not guesses. BYO stays free because those users already pay their provider, and they are the early adopters who make templates.

### 10.3 Before pricing: measure

1. **Cost per task:** model and relay cost for each hero task (job application, 5 cold emails, inbox triage, design critique), over 20 runs each.
2. **Success rate:** a task counts as successful when it completed without a human fix. Below about 80% on a template, don't sell that template yet.
3. **Willingness to pay:** test the paid plan with 20–30 people like Katie. Do it with a real checkout button that leads to a waitlist, not a survey.

### 10.4 Things that block selling

- **Name:** "KiroGo" uses Kiro's name. Rename before any paid launch.
- **Mascots:** Claude's crab and Codex's plush characters resemble other companies' brand art. Paid builds ship only original characters (5.5).
- **Sending on someone's behalf:** cold email at volume runs into anti-spam rules (for example CAN-SPAM, CASL in Canada). The Outreach template caps daily sends, includes an opt-out line, and keeps every Send behind approval.
- **Job sites' terms:** some prohibit automated applications. The Job Hunter fills forms but leaves Submit to Katie by default, and the template says so.

## 11. Roadmap

| Phase | Goal | Ships | Exit criterion |
|---|---|---|---|
| **0. Clean up** (built, section 0) | Katie can read every screen | Section 4 removals and renames, labeled sidebar, mascot normalization and anchors (5.5), milestone costumes | A non-technical tester gets through a task without asking a question |
| **1. Installable** | No terminal | Signed `KiroGo.app`, bundled ghost-hands (doc 06 P0) | Fresh Mac to first task in under 10 minutes, with BYO CLI |
| **2. Built-in Brain + templates** | No CLI | Account sign-in, task cards (Brain levels and the template gallery are built) | First task in under 60 seconds, ≥ 80% success on 3 templates |
| **3. Memory + repeat** | It saves the work | Memory screen, schedules, triggers | 30% of active users have a schedule after 2 weeks |
| **4. Phone** | On the go | Pairing, notifications, approvals, status | Approvals answered from the phone within 2 minutes, median |
| **5. Paid** | Revenue | Plans (10.2), helper packs | Measured margin per plan is positive |

## 12. Success metrics

| Metric | Target |
|---|---|
| Time from install to first finished task | < 60 s (built-in Brain), < 10 min (BYO) |
| Tasks finished without a human fix | ≥ 80% per sold template |
| Approvals that the user changed or declined | Tracked. Rising means helpers propose bad actions |
| Risky actions done without approval | 0 (property-tested today) |
| Week-4 retention | Measure first, then set a target |
| Support questions containing "CLI", "MCP" or "token" | Trend to 0 |

## 13. Open questions

1. Hosted Brain: build our own service, or partner with a provider? This decides margin and privacy wording.
2. Do triggers watching email need read access to Mail, or should helpers use the user's webmail in the browser? The first is more reliable; the second needs no new permission.
3. How much of Memory syncs to the phone? Proposal: none by default; the phone shows only task cards.
4. Which character family replaces the borrowed mascots, and who draws it?
