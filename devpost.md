# 👻 Klip: the desktop assistant, back from the dead, and this time it does the work

> **Category:** Resurrection
> **The dead technology:** the Office Assistant (Clippy, 1997 to 2003). It noticed what you were doing, then could only point at a help article. It interrupted, never learned from a "no", and was switched off by default in 2001.
> **One line:** Klip brings the paperclip back with hands. Little agents live at the edge of your Mac's screen, notice what you're doing, offer once, and then click and type in your real apps while you watch. Anything risky waits for your OK, and Esc takes control back within a second.
> **Built with:** Kiro IDE (specs, steering, hooks, the design documents), Kiro Crew (parallel build and review agents, memory across sessions), and Kiro CLI (the agent Klip drives, and the runner for our custom test agents).
> **Site:** https://donaldlee.xyz/Klip/ · **Repo:** https://github.com/DonaldKLee/Klip

---

## 🕯️ The idea in one sentence

**Your apps never got an API for each other, so Klip uses them the way you do.** You don't learn a new tool, write an integration or move your work into a chatbot. The assistant comes to the apps you already have open, on the screen you already use, and does the boring part while you watch.

### Who it's for

People who spend their day moving things between apps that don't talk to each other. The jobs below are ones Klip can do today; each one asks you before anything important.

| Who | The chore | What Klip does |
|---|---|---|
| **Anyone filing expenses** | A PDF receipt, a web expense form, a folder | Reads the totals, fills the form, asks before Submit, files the PDF (our hero task) |
| **A job seeker** | The same facts typed into every application | A saved Routine fills the form from the facts you wrote once, leaves blanks it doesn't know, and asks before Submit |
| **A team lead** | Weekly notes sent to Slack | A Routine drafts the message and asks before Send; it can run on a schedule |
| **Someone heads-down all day** | Hours without a break, a feed that ate 20 minutes | A stretch and eye rest after 50 minutes, a no-blame timer offer, "Welcome back, pick up where you left off?" |
| **Someone reading a long article** | No time to read it all | "Want a 3-line TL;DR?", read on a model on your own Mac when you have one |

---

## 🎬 The 60-second tour

<!-- Upload these to Devpost's gallery and paste them here. Record from a clean desktop, 1 to 2 s per step, under 8 MB each. -->
<!-- 1. hero.gif: the Klip glides Preview → browser → Finder for the receipt task, the purple Submit card, Approve. -->
<!-- 2. esc.gif: mid-task, press Esc; the Klip lets go and says so. -->
<!-- 3. tip.gif: copy from Preview into Safari a few times; "Copied from Preview to Safari 4 times. Take over?" -->
<!-- 4. gallery.png: five Klips in their colors and costumes at the screen edge (the 1997 Assistant Gallery, reborn). -->
<!-- 5. habits.png: Settings → What Klip knows, with habits.md open. -->

1. **Ask.** Click a Klip, or press ⌥Space in any app, and type or say the task.
2. **Watch.** The Klip glides to each button before it clicks or types, across Preview, the browser and Finder.
3. **Decide.** Before Submit, Send, Pay or Delete, a card waits for you. No answer in 60 seconds means no.
4. **Take over.** Press Esc or move the mouse and it lets go within a second.
5. **Let it notice.** With proactive mode on, it offers help from real facts, once, and learns when you say no.

---

## 💡 Inspiration

In 1997 Clippy could tell you were writing a letter. All it could do about it was open a wizard. Almost thirty years later we have the opposite problem: AI agents can plan and write code, but they live in a terminal. They can't copy the totals from a PDF receipt into a web expense form and file the PDF in a folder, because no app in that chain has an API for the others.

We wanted the assistant we were promised in the 90s: a character on the desktop that notices the boring part, does it, and leaves you in charge. Kiroween's Resurrection category was the excuse to dig it up and fix what killed it.

## 📎 What killed Clippy, and what Klip does instead

Clippy was the shipped, cut-down version of a much better idea. Microsoft Research's **Lumière** project (1990s) inferred what a user needed from what they were doing, with Bayesian models, and only offered help when it was confident. Office 97 shipped a character that reacted to keywords instead. The idea died with the bad version of it.

| Clippy (Office 97 to 2003) | Klip |
|---|---|
| Pointed you at help text. You did the work. | Does the task in your real apps: it looks, glides to each button, clicks and types while you watch. |
| Office only. | Any Mac app, through the screen and the macOS accessibility (AX) tree, not an app's own API. |
| Guessed from a keyword ("Dear"). | Counts real facts: you copied between two apps four times, an agent finished, you've worked 50 minutes straight, you've scrolled a feed for 5 minutes. It never reads what you copied or typed. |
| Popped up mid-sentence and took focus. | The bubble never takes focus, waits for a pause in typing, never shows in a meeting or full screen, and stays within a daily limit. |
| Never learned you said no. | "Not now" rests a tip for 1, 3, 7, then 30 days, then retires it. "Never" retires it at once. A bubble you didn't see doesn't count as a no. |
| On by default. | Proactive mode is off until you read a short pact listing exactly what it notices. Off again in one click. |
| You trusted a cartoon. | Every action passes a policy engine in code that the model can't change. Risky steps wait for your OK; no answer in 60 seconds means no. |

### Why this is a resurrection, not a remake

Bringing back the paperclip as a chatbot is a remake. We brought back the **job** the Office Assistant was meant to do, and kept what made it the Office Assistant:

| What we kept from 1997 | Then | Now |
|---|---|---|
| **A character that lives on your desktop** | An animated paperclip in the corner of Word | A paperclip-tailed ghost at the edge of the whole screen, over every app |
| **The Assistant Gallery** | Office let you swap Clippit for The Dot, Rocky, Links and others | Up to five Klips, each with its own name, color, costume and personality |
| **"It looks like you're…"** | "It looks like you're writing a letter." | "Copied from Preview to Safari 4 times. Take over?" from real facts, not a keyword |
| **Proactive help** | Offered a wizard | Offers once, then does the task while you watch |
| **The research idea behind it** | Lumière's goal of inferring needs from behavior, mostly cut | Habit memory and the proactive signals, with what Klip believes written in a file you can read and edit |

What changed is the technology underneath: agents that can see the screen through the accessibility tree and act in any app, an MCP server that gives any agent CLI those hands, and a policy engine that makes the polite behavior a rule instead of a hope. Those are why the idea can work now when it couldn't in 1997.

## 🎃 What it does

Up to five Klips live at the edge of your screen. Each has its own Halloween name, color, costume and conversation, and runs on the agent CLI you already have: **Kiro CLI**, Claude Code or Codex.

**Do the work, visibly.** Click a Klip (or press ⌥Space anywhere) and type or say a task. The Klip looks at the screen, glides to the target before every click or keystroke, and asks before Send, Submit, Pay, Delete or pressing Return. Esc, a touch of the mouse, or ⌥⌘. stops every agent; ⌥⌘P pauses them all.

**Hero task:** *"Copy the totals from receipt.pdf into the expense form, then file the PDF in Receipts."* Preview, the browser and Finder, none with an API to the others.

**Tools in the + menu and the quick bar:**

| Tool | What it does |
|---|---|
| **Remote control** | Lets an agent click, type and open apps. Off by default for a new agent: off, it only looks and points, and its reply offers "Turn on Remote control and do it". |
| **About my screen** | One look, then an answer. Look-only is enforced by the policy engine, not the prompt. |
| **Study this** | Watches the screen for 15 to 60 seconds, then explains what it saw. |
| **Break this down** | Writes a specs doc of how the thing on screen is built. |
| **Team up** | One agent leads and hands self-contained jobs to the others; only one holds the mouse. |

**Proactive, not pushy** (off until you accept the pact):

- **Help at the right moment:** a stuck dialog, a half-filled form, a copied tracking number or error, a copy-paste loop, an agent that finished or needs you.
- **Wellbeing:** after 50 minutes of continuous use, a stretch with an eye rest folded in ("look 20 feet away for 20 seconds"); "Welcome back, pick up where you left off?" after you step away mid-task; a no-blame 5-minute timer offer after steady scrolling on a feed. Health tips have their own small daily limit.
- **TL;DR:** after a couple of minutes reading a long article, "Want a 3-line TL;DR?". The page is read only after you tap.

**Routines and habits.** Save a task you repeat as a **Routine** (a Markdown file, run with one click, approved by its exact text), or **Schedule it**. Opt-in **habit memory** keeps a small log of facts (when, why, where, never content) and writes what it noticed as plain sentences in `habits.md`, which you can edit; deleting a line makes Klip forget it.

**Voice.** Talk with Klip (on-device speech to text with faster-whisper, replies with the Mac's own voice), push to talk with ⌥⇧Space, and an optional "Hey Klip" wake phrase.

**Local models.** Optional Ollama support: private background work (habits, tapped offers) runs on a model on your Mac by default when you have one, any agent can be set to **Local**, and the model is unloaded the moment a task ends.

**Your own MCP servers** (Connections), with every call gated by Klip, and your installed **skills** behind a / menu.

## 🧱 How we built it

### Architecture

```mermaid
flowchart LR
    user(["🧑 You"])
    subgraph mac["Your Mac"]
        subgraph kg["Klip.app (Electron)"]
            overlay["Overlay renderer<br/>👻 the Klips"]
            panel["Panel + quick bar<br/>chat · approvals · settings"]
            main["Main process<br/>policy engine · approvals<br/>bridge server · audit log"]
        end
        cli["Agent CLI<br/>Kiro CLI · Claude Code · Codex"]
        gh["ghost-hands<br/>Python MCP server"]
        sense["Sensor helper<br/>(proactive mode, facts only)"]
        apps["Your apps"]
        ollama["Ollama (optional)<br/>127.0.0.1 only"]
    end
    llm["Model provider<br/>(behind your CLI)"]

    user -- "task, Esc, approve" --> panel
    overlay & panel <-- "typed IPC (preload, schema-checked)" --> main
    main -- "spawn, prompt, cancel" --> cli
    cli -- "MCP stdio" --> gh
    cli -- "HTTPS" --> llm
    cli -. "local mode" .-> ollama
    gh <-- "🔒 bridge: Unix socket 0600 + per-session token" --> main
    gh -- "screenshots · AX tree · mouse · keys" --> apps
    sense -- "one JSON line every 2–15 s" --> main
```

The **bridge** is the core idea. The agent CLI owns the MCP channel to ghost-hands, so Klip can't see tool calls on it. ghost-hands opens a second, authenticated channel back to Klip and asks for a decision before every action. No `allow` for that exact request ID means no input, and if the bridge is down every tool returns `BRIDGE_UNAVAILABLE`. The same events drive the Klip's motion, so it never looks busy when it isn't, and they fill an audit log with typed text redacted to its length.

### One click, end to end

```mermaid
sequenceDiagram
    autonumber
    actor U as You
    participant M as Klip main
    participant C as Agent CLI
    participant G as ghost-hands
    participant OS as macOS
    U->>M: "File my receipt"
    M->>C: prompt
    C->>G: observe_screen
    G->>M: action.request (observe)
    M-->>G: allow
    G->>OS: AX tree (+ screenshot when needed)
    G-->>C: elements + snapshot_id
    C->>G: click_element("Submit")
    G->>M: action.request (click, browser, "Submit")
    M->>M: policy → ASK (risky label)
    M-->>U: 🟣 approval card (60 s)
    U->>M: Approve
    M-->>G: allow
    G->>OS: Klip glides → hover → click
    G->>M: action.result ok
    Note over U,G: Esc or Stop at any point → aborted in under 1 s
```

### The policy engine: the model proposes, the policy decides

```mermaid
flowchart TD
    A["action.request"] --> B{"Active task?<br/>Holds the desktop?"}
    B -- no --> D1["❌ deny"]
    B -- yes --> C{"Blocked app (terminal, Keychain,<br/>password manager) or password field?"}
    C -- yes --> D2["❌ deny"]
    C -- no --> E{"Over limits?<br/>200 actions · 15 min · 8 failures · 10 sends"}
    E -- yes --> D3["❌ deny"]
    E -- no --> F{"Remote control off<br/>and not a look?"}
    F -- yes --> D4["❌ deny (observe_only)"]
    F -- no --> G{"Risky label, key combo,<br/>messaging app, unknown target?"}
    G -- yes --> H{"Approval mode"}
    G -- no --> I{"Ask before every step?"}
    H -- "Full access (non-firm)" --> OK["✅ allow"]
    H -- otherwise --> ASK["🟣 ask: 60 s card, timeout = deny"]
    I -- yes --> ASK
    I -- no --> OK
```

It's a pure function in `app/src/shared/policy.ts`. It reads only structured action fields, never model prose, and nothing on the agent CLI side can configure it. Full access turns most asks into allows but never relaxes a deny, and a property test checks that for generated inputs.

### Stack

- **Electron + React + TypeScript** (electron-vite): a transparent always-on-top overlay that never takes focus, the panel and the quick bar. Renderers run sandboxed with context isolation, a strict CSP and bundled assets only.
- **Python 3.12 + FastMCP** for ghost-hands, managed with `uv` (bundled in the packaged app): `observe_screen`, `read_page`, `read_document`, `click_element`, `type_text`, `press_keys`, `scroll`, `open_app`, `quit_app`, `point_at` and more. All macOS calls sit behind one interface with a fake for tests.
- **Quartz events, pyobjc and the AX API** for eyes and hands; **`node:sqlite`** for chats, the audit log and settings.
- **Agent CLIs run headless:** `kiro-cli acp`, `claude -p --output-format stream-json`, `codex exec`.
- **Klip is drawn as layered SVG** (body, eyes, paperclip tail) animated with CSS only. After 20 quiet seconds the overlay goes still to save battery and the Klips only blink.

---

## 🛠️ How we used Kiro

Klip was built with **three Kiro products, each for what it's best at**:

| | Used for | What it changed |
|---|---|---|
| **Kiro IDE** | The document chain (PR/FAQ, HLDs, LLDs), all 14 specs, the 4 steering files, the 3 hooks, and the first build of every feature, task by task | Every session knew *why* a rule existed, and every feature had a checkable list |
| **Kiro Crew** | Long build sessions with memory across days; parallel Opus agents with separate file ownership; read-only review agents; on-screen checks; the PR and release workflow | Large features built in parallel waves without agents overwriting each other, and real bugs found by agents that couldn't edit what they reviewed |
| **Kiro CLI** | The agent Klip drives while we test it (Klip's first backend, over ACP), and the headless runner for our three custom agents | Kiro is both how Klip was built and the engine inside it |

We did not use Kiro Web or Powers, and we added no dev-time MCP servers. ghost-hands *is* an MCP server, but it's the product, not a dev tool.

### The document chain: idea → PR/FAQ → HLD → LLD → spec → code

```mermaid
flowchart LR
    A["💬 Vibe session<br/>pick the idea · list the risks"] --> B["📰 PR/FAQ<br/>docs/01"]
    B --> C["🏛️ HLD<br/>docs/02 · tenets · STRIDE<br/>decisions D1–D76"]
    C --> D["🔩 LLD per big feature<br/>file map · schemas · spikes"]
    D --> E["📋 Kiro spec<br/>requirements → design → tasks"]
    E --> F["⌨️ Build, tests first"]
    F --> G["🪝 Hooks run tests<br/>🧭 Steering keeps the rules"]
    G -- "every design change is a numbered decision" --> C
```

1. **💬 Vibe session in Kiro IDE.** We asked Kiro to pressure-test ideas against the category. "The 90s desktop assistant that finally does the work" beat a stitched-together Frankenstein idea. Before any code, we asked it what could kill the project: would Kiro CLI's headless mode load our MCP server, would macOS give permissions to the right process when Electron starts a CLI that starts Python, would clicks land on Retina displays. Those became our first spikes.
2. **📰 PR/FAQ** ([`docs/01-project-overview.md`](docs/01-project-overview.md)). A launch-day press release, FAQs, a risk table and measurable targets: the hero task in 4 of 5 runs, the kill switch under 1 s, **zero** risky actions without approval. It also set six tenets in priority order. The first is *Visible over magical*, the third *The model proposes, the policy decides*. Every later disagreement was settled by them.
3. **🏛️ HLD** ([`docs/02-high-level-design.md`](docs/02-high-level-design.md)). Requirements, the container and sequence diagrams, a **STRIDE threat model**, Electron hardening, failure modes, alternatives considered, and a decision log that grew with the build: **D1 to D76**, each with the reason and whether it's easy to reverse. Examples: D1, a task connects only ghost-hands, so no other tool acts outside the policy engine; D6, ghost-hands brings the target app forward before every input, after an approved Return landed in Klip itself; D16, the bridge token never goes on a command line, where other local users can read it; D73, a bubble that timed out unseen isn't a "no".
4. **🔩 LLDs.** Big features got their own design: proactive mode ([HLD](docs/09-proactive-mode-hld.md), [LLD](docs/10-proactive-mode-lld.md)), voice ([`docs/14`](docs/14-voice-conversation.md)), routine files ([`docs/16`](docs/16-routine-files.md)), Routines ([`docs/17`](docs/17-actions.md)), the hero-task eval ([`docs/18`](docs/18-hero-eval.md)), habit memory ([`docs/20`](docs/20-habit-memory.md)), local models ([`docs/22`](docs/22-local-models.md)), energy ([`docs/23`](docs/23-energy.md)), wellbeing and reading ([`docs/24`](docs/24-wellbeing-and-reading.md)). Each says what lives in pure `src/shared` code (tested without a Mac) and what lives at the edges.
5. **📋 14 Kiro specs** in `.kiro/specs/`, each with `requirements.md`, `design.md` and `tasks.md`. Every task names the requirement it closes and every phase ends in a typecheck-and-test checkpoint. **241 of 382 tasks are ticked.** The rest stay unticked on purpose: they need a real Mac, an Apple Developer account, or are designs we haven't built (the two Kiro Crew app specs, `crew-link` and `crew-app`, are written and not started).
6. **🧭 Steering** (`.kiro/steering/`, always in context): `product.md` (tenets, scope, fixed terminology), `tech.md` (layout, commands, no `any` in shared code, validate every message crossing a process boundary, ask before adding a dependency), `security.md` (8 non-negotiable rules; weakening one needs a recorded decision), `testing.md` (the property tests each pure module must keep; tests never move the real mouse). Because of `security.md`, no agent ever added a "development bypass" to the bridge, even when it would have made debugging easier.
7. **🪝 Hooks** (`.kiro/hooks/`): a pre-write security reminder whenever an agent is about to edit `policy.ts`, `protocol.ts`, `bridge-server.ts`, `bridge.py` or `actions.py`, and test-on-save for TypeScript (Vitest + typecheck) and Python (pytest). The security hook reminds, it doesn't block: the matching-test rule is enforced by steering and review.

### Kiro Crew: parallel agents with separate file ownership

The later features were built in Kiro Crew sessions that kept memory across days: our copy style, the "push through a PR, never to main" rule, and what each earlier wave had changed. The pattern we settled on:

- **Write a brief into the repo** (`.kiro/specs/<feature>/wave-*.md`), naming the files each agent owns and the ones it must not touch, what "done" means, and that it must not commit. (Our first attempt kept briefs in the session's scratch folder. The sub-agents' sandbox couldn't read it, so briefs now live in the repo and each agent deletes its own when it finishes.)
- **Run independent parts at the same time** on Opus agents. Example: habit memory had pure logic (1A) and a UI rename to Routines/Scheduled (1B) in parallel, then the main process (wave 2), then the UI (wave 3), because the UI needed wave 2's exact IPC names. The wellbeing features had sensor facts (A1) and break/welcome-back tips (A2) in parallel, then one agent to join them, add the doomscroll and TL;DR tips, and bump the pact (B).
- **Check every report ourselves.** After each wave the parent session re-ran typecheck and the full suites before saying anything was done, and read each agent's "not verified" list. Agents sometimes said a run was clean when it wasn't, so the parent's own run was the one that counted.
- **Resume, don't restart.** One agent hit its 100-turn limit halfway; we resumed its conversation with a list of what was left instead of starting over. When the host was low on memory, agents queued until it freed.
- **On-screen checks without touching your Mac.** UI agents loaded the *impeccable* design skill, ran Klip from source with a separate data folder (`KIROGO_USER_DATA`), screenshotted only Klip's own windows, fixed what they saw in one batch, and never moved the real mouse.
- **Ship through PRs.** Direct pushes to main are blocked, so finished work went through PRs merged with `gh`, and a GitHub Actions workflow builds `Klip-arm64.dmg` for releases.

### Custom agents: give the reviewer no pen

Three agents in `.kiro/agents/`, run headless on Kiro CLI's V3 engine (`kiro-cli chat --agent-engine v3 --agent policy-auditor --no-interactive …`):

| Agent | Can | Cannot |
|---|---|---|
| **policy-auditor** | Read the repo and the security rules | Write any file or run any command |
| **spec-auditor** | Read the repo; `git log`, `git ls-files`, `ls`, `wc` | Write, commit, push |
| **test-smith** | Write tests; run Vitest, pytest, typecheck | Edit the five safety files; commit; push |

- **policy-auditor** found two real input-path gaps. `type_text` reported a Return to the policy only for `"\n"`, while `\r`, `\u2028` and other line breaks also act as Return in many apps. `press_keys` checked for a password field before the app came to the front instead of after. Both were fixed test-first (D46).
- **spec-auditor** found `tasks.md` checklists that had fallen behind the code: one spec had a working CI workflow with every box still empty. We spot-checked its evidence before changing anything.
- **test-smith** wrote 12 tests against the real bridge server on a real Unix socket (0700 directory, 0600 socket, wrong tokens dropped, revoked sessions cut off). It found no bug, which is a useful result for a rule nothing tested.

### Property-based testing

**1,560 tests pass: 1,239 Vitest and 321 pytest.** fast-check is used in 84 test files and Hypothesis in 13, aimed at the rules that must not fail:

- **Policy:** blocked apps and password fields are never `allow`, over a limit is always `deny`, Full access never allows what the default mode denies, a Klip without the desktop is denied in every mode.
- **Bridge protocol:** a message that fails the schema is rejected, never partly applied.
- **Coordinates and keys:** clicks always land on the display; `parse(format(combo)) == combo`.
- **Proactive mode:** a health tip never exceeds its daily limit or shows in a meeting or full screen; an unseen bubble never backs a tip off; the overlay is never "calm" while anything is happening.
- **Habit memory:** `habits.md` round-trips; your Rules section survives regeneration byte for byte; a privacy sentinel test feeds window titles, URLs, prompts and clipboard text through every entry point and checks none reaches disk.
- **Local models:** a direct job never sends more than its budget, and only removes text, never adds it.

Properties caught things examples didn't: a file-name rule that failed about once in a hundred runs (on inputs like `SW0ez$..ar`), and the hidden line-break gap above. No test moves the real mouse or captures the real screen.

---

## 🩸 Challenges

- **The approval that approved itself away.** Clicking Approve made Klip the front app, so the approved Return landed in Klip. Found in the audit log; fixed by bringing the target app forward before every input (D6).
- **MCP side doors.** If a task loaded your other MCP servers, their tools would act outside the policy. Each CLI needed its own lockdown (D1, D2), and later, Connections let you add servers back with every call gated by Klip (D65).
- **Klips photobombing the model.** Screenshots showed the overlay and confused the agent. The overlay is content-protected and screenshots leave out Klip's windows (D13).
- **Proactive mode that went silent.** In daily use it showed 16 tips in a week, 11 of them timed out unseen at the screen edge, and each miss counted as a "no", so Klip went quiet. A missed bubble is no longer a no, bubbles stay 45 s, and "focused" now counts reading an agent's answer, not only typing (D73).
- **Battery.** A full-screen transparent window animating all day is expensive. The overlay goes still after 20 quiet seconds, its frame loop stops at rest, hidden windows throttle, and the sensor samples less often while you're idle (D72).
- **Local models and memory.** An agent run on a local model sends the CLI's long instructions every turn and needs a 32k window. Klip now unloads the model when a task ends, refuses a model too big for the Mac's memory, and sends small jobs (summary, yes/no, one line) straight to Ollama with code-trimmed input and a small window (D75).

## 🏆 What we're proud of

- **Safety in code, not prompts.** Every input action needs an `allow` for its exact request ID over an authenticated socket. Look-only is look-only because the policy engine says so.
- **The Klip never pretends.** Its motion comes from real bridge events.
- **A document chain you can follow:** a PR/FAQ, an HLD with 76 numbered decisions, ten feature designs, 14 Kiro specs, 4 steering files, 3 hooks, 3 least-privilege agents, and 1,560 passing tests over about 72,000 lines of TypeScript, Python and CSS, built from October 30.
- **Privacy you can check:** what proactive mode notices lives in memory and is wiped on lock, sleep or lid close; habit memory is a file you can read and edit; no screenshots or page text are read before you tap.

## 📚 What we learned

- **Write it down first.** The PR/FAQ, HLD, LLD and spec felt slow on day one and paid off by day three, because every new session knew why a rule existed.
- **A decision log is context for the AI.** D1 to D76 let a fresh session, or a fresh sub-agent, pick up exactly where the last one stopped.
- **Parallel agents need borders, not trust.** Naming the files each agent owns, and checking every report ourselves, is what made parallel waves safe.
- **Give the reviewer no pen.** The auditor that couldn't edit the safety code is why we trusted its report.
- **Measure from real use.** The proactive-mode fix came from reading Klip's own store after a day of use, not from a guess.

## 🔮 What's next

- Run the hero-task eval (`npm run hero:eval`) on a clean Mac and publish the score. The harness is built; we haven't run the full set yet.
- Developer ID signing and notarization, so the first launch needs no *Open Anyway*.
- The Kiro Crew app (`.kiro/specs/crew-app`, `crew-link`): a small Crew app that links Crew runs to a running Klip, so a Klip can tell you a Crew task finished or needs you.
- Test reading the site name from real Safari, Chrome and Arc tabs, and tune the reading and feed thresholds on real pages.

---

## 🚀 Run it and test it

### What you need

- A Mac on **macOS 14 or later** (Apple silicon for the prebuilt app; Intel works from source)
- **Node.js 22.13+** and **uv** (`brew install uv`; it installs Python 3.12 for ghost-hands on first run)
- **One agent CLI, installed and signed in.** We test with Kiro CLI:
  - Kiro CLI: install from https://kiro.dev/cli, then `kiro-cli login`
  - or Claude Code (`claude`, sign in on first run), or Codex (`codex login`)

### Option A: the app

1. Download `Klip-arm64.dmg` from the site's Download button, or build it yourself: `cd app && npm install && npm run dist` (the dmg lands in `~/Klip-dist/`).
2. Drag Klip to Applications. The build is ad-hoc signed, not notarized: the first time, right-click Klip → **Open**, or System Settings → Privacy & Security → **Open Anyway**.

### Option B: from source

```sh
git clone https://github.com/DonaldKLee/Klip.git
cd Klip/app
npm install
npm run dev
```

In development, macOS lists the permissions under **Electron**, not Klip.

### First run (about 3 minutes)

1. The panel opens with a setup checklist. It finds your agent CLI and builds ghost-hands (needs a network connection the first time).
2. Grant **Accessibility** (read button names, move the mouse) and **Screen Recording** (see the screen; screenshots stay in memory) when asked. If macOS gets stuck, Settings → This Mac has **Reset and try again**.
3. Accept the **practice task**: a Klip fills in a practice expense form from a practice receipt, using made-up files, and asks you before the last step.

### Things to try

| Try | How | What you should see |
|---|---|---|
| A task | Click a Klip (or ⌥⌘G), turn on **Remote control** in the + menu, ask it to do something in an app | The Klip glides to each target before it clicks or types |
| An approval | Ask it to fill a form and submit | A purple card before Submit; ignore it 60 s and it counts as no |
| Take control back | Press **Esc** or move the mouse mid-task; **⌥⌘.** stops all; **⌥⌘P** pauses all | It lets go within a second |
| A blocked app | Ask it to type in Terminal or a password field | Denied by the policy, with the reason |
| Quick bar | **⌥Space** from any app | A prompt bar that doesn't steal focus; **↑** recalls recent tasks, **/** lists skills and Routines |
| About my screen | + menu → About my screen, ask a question | One look, an answer, and no clicks |
| Voice | **⌥⇧Space** to talk (Settings → Voice) | Your words in the chat, the reply read aloud |
| Proactive mode | Settings → Assistant → turn on, accept the pact, **Allow** under Sites and scrolling | Tips from real facts; "Lately" lists what Klip tried to tell you |
| Routines | Panel → Routines → New routine (a form), Save, Run now | A fresh incognito run with Pause and Stop |
| Habit memory | Settings → Assistant → What Klip knows → Habit memory | A status line, and `habits.md` you can edit |
| Local model (optional) | Install Ollama, Settings → Local models → Get a local model, then set an agent's AI app to **Local** | "Running on {model}, a model on this Mac" at the start of each task |

### Run the tests

```sh
# App: typecheck and the Vitest suite (single run, includes fast-check properties)
cd app
npm install
npm run typecheck
npm test

# ghost-hands: pytest with Hypothesis properties
cd ../ghost-hands
uv run pytest
```

Expected today: **1,239** Vitest tests and **321** pytest tests passing. No test moves the mouse or captures the screen; all macOS calls go through a fake.

### The hero-task eval (moves your real mouse)

```sh
cd app
npm run hero:eval -- --runs 5 --yes-i-am-away-from-my-mac
```

It builds Klip, opens a practice receipt in Preview, a local expense form and a Receipts folder, and runs the hero task 5 times on an agent. Klip's code scores each run: the form values equal the receipt, the PDF is in Receipts byte for byte, and every step was allowed by the policy or went through a card. Results go to `.local/hero-eval/<time>/report.md` and `runs.json`. It refuses to start without the flag, can't run in the packaged app, and takes about 5 minutes a run. Don't touch the Mac while it runs.

---

*Klip is free and open source under the MIT license. Built for Kiroween 2026, starting October 30, 2026.*
