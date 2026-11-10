# 👻 Klip: The Desktop Assistant, Back From the Dead (and It Finally Does the Work)

> **Category:** Resurrection
> **Why Resurrection:** the dead technology is the Office Assistant (Clippy, 1997 to 2003), a proactive helper that died because it interrupted, never learned from a "no", and could only point at help text. Klip brings it back with what was missing: an agent that does the work, and rules in code that keep it polite and in check.
> **One line:** Klip brings back the paperclip from 1997, and this time it actually helps. Little agents notice what you're working on, offer once, then click and type in your real Mac apps while you watch. Anything risky waits for your OK, and Esc takes control back instantly.
> **Site:** https://donaldlee.xyz/Klip/

---

## 💡 Inspiration

In 1997 Microsoft shipped Clippy, the Office Assistant. It could see you writing a letter, but all it could do about it was point at a menu. It was retired because it interrupted people without ever doing the work (more on that [below](#-clippy-in-review-what-it-was-meant-to-do-and-where-it-fell-short)).

Almost thirty years later we have the opposite problem. AI agents like Kiro CLI can plan, reason and write code, but they live in a terminal. They can't copy totals from a PDF receipt into a web expense form, rename a pile of downloads, or click through an app that has no API, unless someone writes an integration for that one app.

We wanted the assistant we were promised in the 90s: a character on the desktop that notices the boring part, does it, and leaves you in charge. Kiroween's **Resurrection** category was the right excuse to dig it up. We kept the idea (a character that notices what you're doing) and fixed what the paperclip got wrong. It never steals your typing, it learns when you say no, and it can finish the job. It also has something Clippy never had: hands, plus a set of rules in code that the AI can't talk its way around.

---

## 📎 Clippy, in review: what it was meant to do, and where it fell short

**The dead technology is the Office Assistant** (Clippy, "Clippit"), the proactive helper that shipped with Office 97. It watched for moments a wizard or shortcut might help and spoke up: type "Dear" and it said, "It looks like you're writing a letter. Would you like help?" The idea was sound. It came from research showing that people treat computers as social actors, so Microsoft gave the help system a face.

It died for four reasons:

- **It interrupted.** It popped up mid-sentence, and its advice didn't fit the situation.
- **It never learned.** It guessed from a keyword and forgot that you had waved it away.
- **It could only point.** It linked to help text, and you still did the work.
- **It was on by default.** Office XP turned it off by default in 2001, Office 2003 was the last version to include it, and Office 2007 removed it.

The question it asked is still the right one: what if your computer noticed you were stuck and helped? Thirty years later, AI agents can finally answer it. That's the **resurrection**.

### Where Klip is better

| | Clippy (Office 97 to 2003) | Klip |
|---|---|---|
| **What it did** | Pointed you at help articles and wizards. You did the work. | Does the task: it moves the mouse, clicks and types in your real Mac apps while you watch. |
| **Where it worked** | Inside Microsoft Office only. | Any Mac app, because it uses the screen and the accessibility tree instead of an app's own API. |
| **What it noticed** | A keyword, like "Dear". | Real signals: copying between apps again and again, an agent finishing a turn, a meeting starting. It counts events and never reads their content. |
| **Interrupting** | Popped up mid-sentence. | The bubble never takes focus. It waits for a pause in typing, speaks a few times a day at most, never in a meeting, and leaves on its own after 20 seconds. |
| **Learning** | Never learned that you said no. | A tip you dismiss rests for 1, 3, 7, then 30 days, and is retired after that. "Never" retires it at once. |
| **Default** | On, and hard to find the off switch. | Off until you read a short pact and switch it on. One click turns it off. |
| **Trust** | You trusted a cartoon. | Every action passes a policy engine in code that the model can't change. Risky steps wait for your OK, and no answer in 60 seconds means no. |
| **Control** | Right-click and turn it off. | Esc, a touch of the mouse, or ⌥⌘. and it lets go within a second. |
| **Privacy** | Its roving eyes felt like watching. | What it notices lives in memory and is wiped when you lock the screen, close the lid or quit. No account, no telemetry. |
| **Brains** | A fixed set of tips. | Whichever agent you already use: Kiro CLI, Claude Code or Codex. |
| **Personality** | One paperclip, unchangeable. | Up to five Klips, each with its own name, color, costume and conversation. Moods follow real usage limits and idle time. |

The short version: Clippy had the right idea and no hands, and bad manners. Klip keeps the paperclip, and adds hands and a rule book that lives outside the model. It asks once and takes no for an answer.

---

## 👀 AI that works where you can see it

Most AI agents work out of sight. You hand over a task, wait, and get a result back, with no idea what happened in between. That's fine for a paragraph of text. It's not fine when the agent is about to press Send in your email or Pay in your browser.

Klip doesn't ask you to trust a black box. It earns trust in front of you: **see it work, stop it any time.** Each part of that is a feature, not a promise:

| You can... | Because |
|---|---|
| **See every step** | The Klip glides to each button before it clicks or types, and its badge shows whether it's thinking, acting, waiting for you or done. Its motion comes from real events, so it never looks busy when it isn't. |
| **Stop it instantly** | Press Esc or touch the mouse, and it lets go within a second. ⌥⌘. stops every Klip at once. |
| **Decide the risky parts** | Send, Submit, Pay and Delete wait for your OK, and so does anything in Mail, Messages or Slack. No answer in 60 seconds counts as no. |
| **Rely on hard limits** | Terminals, password managers and password fields are blocked by a policy engine in code, which the AI can't talk its way around. |
| **Know it can't run away** | Every task is capped at 120 actions, 10 minutes, 5 failures in a row and 10 sends. |

**Klip is slower on purpose.** An agent working in the background through APIs will usually finish first. Klip moves your real cursor one step at a time, because you should be able to see what an AI does with your computer. It isn't a sandbox: inside an app it's allowed to use, it can do what that app can do. What it gives you is guardrails you can see, and a hand you can pull back.

---

## 🎃 What it does

Klip is a macOS desktop companion. Up to five little agents, called Klips, live at the edge of your screen. Each has its own Halloween name, color and conversation. Click one, type (or say) a task, and it gets to work.

### Proactive, not pushy

1. **Notices.** With tips switched on, it notices when you copy from one app into another again and again. It counts the copies and never reads them.
2. **Offers once.** A bubble that never steals your typing. Ignore it and it leaves in 20 seconds.
3. **Does it, visibly.** It moves to each spot before it clicks or types, so you see every step coming.
4. **Asks first.** It stops before Send, Submit, Pay or Delete and waits for you. No answer in 60 seconds counts as no.

### What changed since the paperclip

| 1997 | Klip |
|---|---|
| Took your focus, every time | The bubble never takes focus. A few times a day at most, never during a meeting, and it leaves on its own |
| Guessed from keywords | Tap *Look* and your agent reads your actual screen, then answers about what's there |
| Never learned that you said no | Dismiss a tip and it rests for 1, 3, 7, then 30 days, and is retired after that. Say *never* and it's gone |
| On by default, hard to turn off | Tips stay off until you read a short pact and switch them on. Off again in one click |
| Offered help, then left the work to you | Say yes and a Klip does the task while you watch |

What a Klip notices about your day lives in memory and is wiped when you close the lid, lock the screen or quit. Quiet hours run 10 PM to 8 AM by default. Tips come in groups you can switch on separately: helping hand, productivity, focus, health and shortcuts.

### Doing the work

Click a Klip, type a task, and:

1. **It looks.** It takes a screenshot and reads the macOS accessibility (AX) tree, so it knows the real names and frames of buttons and fields.
2. **It shows you.** Before every click or keystroke, the Klip glides to the target on your real desktop. Its motion comes from real runtime events, so it never looks busy when it isn't.
3. **It asks.** A local **policy engine** decides every action: allow, ask, or deny. Pressing *Submit*, *Send*, *Pay* or *Delete* pops an approval card. If you don't answer within 60 seconds, the answer is no.
4. **It lets go.** Press Esc, move your mouse, or hit Stop, and it releases the desktop within a second. ⌥⌘. stops every agent at once.

**Hero task:** *"Copy the totals from receipt.pdf into the expense form, then file the PDF in Receipts."* The task crosses three apps (Preview, the browser and Finder), none of which offers an API to the others. The site has a live demo of it: Wisp files your receipts.

### ✨ Features

| | Feature | What it means |
|---|---|---|
| 👻 | **A crew of up to five** | Each Klip is its own agent CLI conversation with its own name, color and costume. Any number can chat, but only one uses the mouse at a time. The others are told the desktop is busy and keep talking. |
| 🧠 | **Bring your own agent** | Klip has no AI of its own. It drives **Kiro CLI** (over ACP), **Claude Code** or **Codex**, and each Klip can use a different one. Every Klip looks the same shape; its name tag says which agent it runs on. |
| 🛡️ | **Policy engine** | A pure TypeScript function outside the model. Terminals, Keychain, System Settings, password managers and password fields are always blocked. Risky labels and key combos ask first. Each task is capped at 120 actions, 10 minutes, 5 failures in a row, and 10 sends. |
| 🎚️ | **Three approval modes** | *Ask every time*, *Ask when risky* (default), and *Run free*. Run free turns asks into allows, but it never relaxes a deny, and a property test checks that. |
| ⚡ | **Quick bar + voice** | Press ⌥Space from any app for a floating prompt bar that doesn't steal focus. Dictation uses Apple's on-device speech recognition. |
| 👀 | **About my screen** | Ask a question about whatever is on screen. The answer is look-only, and that rule lives in code: the policy engine denies every non-observation action. The chat opens as soon as the screen has been read. |
| 🤝 | **Crew** | One Klip leads and hands self-contained jobs to the others. Every helper action still goes through the policy engine. |
| 🧙 | **Wardrobe** | Costumes and hairstyles unlock as your Klips work. They're cosmetic, free and stay on your Mac. |
| 🎭 | **Personalities** | Pick a pace (Quick, Balanced or Deep), which selects a real model where the CLI allows it. Add up to three traits based on the seven deadly sins. Traits change how a Klip talks, never what it's allowed to do. |
| � | **Moods from real limits** | Klip reads each agent's own usage limit. A Klip with energy to spare bounces and sparkles; a bored one sits with its feet dangling; after 30 idle minutes it naps. Hovering, clicking or any work wakes it. |
| 🚶 | **Calm wandering** | When nothing else is happening, an idle Klip may take a slow walk at the screen's edge. It stops the moment it gets work. |
| � | **Out of your screenshots** | Klip's overlay is content-protected, and ghost-hands leaves Klip's own windows out of the screenshots it sends the model. |

---

## 🧱 How we built it

### System architecture

```mermaid
flowchart LR
    user(["🧑 You"])
    subgraph mac["Your Mac"]
        subgraph kg["Klip.app (Electron)"]
            overlay["Overlay renderer<br/>👻 the Klips"]
            panel["Panel renderer<br/>chat · approvals · activity"]
            main["Main process<br/>policy engine · approvals<br/>bridge server · audit log"]
        end
        cli["Agent CLI<br/>Kiro CLI · Claude Code · Codex"]
        gh["ghost-hands<br/>Python MCP server"]
        apps["Your apps<br/>Preview · Safari · Finder"]
    end
    llm["Model provider<br/>(behind your CLI)"]

    user -- "task, Esc, approve" --> panel
    overlay & panel <-- "typed IPC (preload)" --> main
    main -- "spawn, prompt, cancel" --> cli
    cli -- "MCP stdio" --> gh
    cli -- "HTTPS" --> llm
    gh <-- "🔒 bridge: Unix socket 0600 + token" --> main
    gh -- "screenshots · AX tree · mouse · keys" --> apps
```

The **bridge** is the core of the design. The agent CLI owns the MCP stdio channel to ghost-hands, so the app can't see tool calls on it. ghost-hands therefore opens a second, authenticated channel back to the app and asks for a decision before **every** action. That one channel gives us three things:

- **Enforcement outside the model.** No `allow` for that exact request ID means no input. If the bridge is down, every tool returns `BRIDGE_UNAVAILABLE`.
- **Honest animation.** The Klip moves because ghost-hands reported it is about to move.
- **A complete audit log.** Every action, decision and result is recorded, with typed text redacted to its length.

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
    G->>OS: screenshot + AX tree
    G-->>C: elements + snapshot_id
    C->>G: click_element("Submit")
    G->>M: action.request (click, Safari, "Submit")
    M->>M: policy → ASK (risky label)
    M-->>U: 🟣 approval card (60 s)
    U->>M: Approve
    M-->>G: allow
    G->>OS: Klip glides → hover 180 ms → click
    G->>M: action.result ok
    Note over U,G: Esc or mouse movement at any point → ABORTED in < 1 s
```

### The policy engine: the model proposes, the policy decides

```mermaid
flowchart TD
    A["action.request"] --> B{"Active task?<br/>Holds desktop lease?"}
    B -- no --> D1["❌ deny<br/>no_task · desktop_busy"]
    B -- yes --> C{"Blocked app or<br/>password field?"}
    C -- yes --> D2["❌ deny<br/>blocked_app · secure_field"]
    C -- no --> E{"Over limits?<br/>120 actions · 10 min · 5 errors · 10 sends"}
    E -- yes --> D3["❌ deny<br/>limit_*"]
    E -- no --> F{"Look-only task and<br/>not observation?"}
    F -- yes --> D4["❌ deny<br/>observe_only"]
    F -- no --> G{"Risky label, key combo,<br/>messaging app or unknown target?"}
    G -- yes --> H{"Approval mode"}
    G -- no --> I{"Ask every time?"}
    H -- "Run free" --> OK["✅ allow"]
    H -- otherwise --> ASK["🟣 ask: 60 s card,<br/>timeout = deny"]
    I -- yes --> ASK
    I -- no --> OK
```

The engine is a pure function in `app/src/shared/policy.ts`. It reads only structured action fields, never model prose, and nothing on the agent CLI side can configure it. Approval modes are set only by the user in the panel.

### Tech stack

- **Electron + React + TypeScript** (electron-vite) for the transparent always-on-top overlay, the panel and the quick bar. Renderers run with `contextIsolation`, `sandbox`, a strict CSP and bundled assets only.
- **Python 3.12 + FastMCP** for **ghost-hands**, managed with `uv` (bundled in the packaged app). It exposes tools such as `observe_screen`, `click_element`, `click_point`, `drag`, `type_text`, `press_keys`, `scroll`, `open_app`, `wait`, `crew_delegate` and `crew_wait`.
- **Quartz events, pyobjc, the AX API and Apple Speech.** All macOS code sits in one module behind a `Desktop` interface, with a fake implementation for tests.
- **`node:sqlite`** for chats, the audit log, wardrobe and settings, with no native module to rebuild.
- **Agent CLIs** run headless: `kiro-cli acp`, `claude -p --output-format stream-json`, `codex exec`.
- **Klip is drawn in layers** (body, eyes, paperclip tail) as SVG from one set of shapes, so it blinks, its eyes follow the pointer, its tail waves and its feet swing, all with CSS and no animation library.

---

## 🛠️ How we used Kiro

We used Kiro the way a product team uses a design process: **idea → PR/FAQ → high-level design → low-level design → spec → implementation**, with every step written down and each one feeding the next. Kiro helped write every document, and then built from them. The documents are in the repo, so you can follow the chain.

### At a glance: how we used Kiro

| Kiro feature | What we did with it | What it changed | Details |
|---|---|---|---|
| **Kiro IDE** | Built the project: PR/FAQ, HLD, LLD, all 11 specs, steering and hooks, then every feature task by task | One written chain from idea to code, so each new session knew why a rule existed | Sections 1 to 7 and 11 |
| **Kiro CLI** | Klip's first backend (`kiro-cli acp`), and the runner for our custom agents on the V3 engine | Kiro is both how we built Klip and the engine inside it | Sections 8 and 10 |
| **Kiro Crew** | One audit-and-fix session: ran the agents, fixed what they found, repaired the specs | Two real security gaps closed and 24 stale checkboxes corrected in a day | Sections 5, 8 and 9 |
| **Kiro Web** | Not used | | |
| **Specs** | 11, each with requirements, design and tasks. Every task names the requirement it closes | Checkable progress. A drift-audit caught checklists that had fallen behind the code | Section 5 |
| **Steering** | 4 always-on files: product tenets and terminology, tech conventions, 8 security rules, testing rules | Kiro never added a "development bypass" to the bridge. Weakening a rule needs a recorded decision | Section 6 |
| **Hooks** | 3: a pre-write security reminder on 5 safety-critical files, and test-on-save for TypeScript and Python | Red tests show up seconds after an edit. We tested the hook by hand and say it only reminds | Section 7 |
| **Custom agents** | 3 with least-privilege permissions: a read-only security auditor, a read-only spec auditor, and a test writer that cannot edit safety code | Found 2 real input-path bugs; wrote 12 real-socket bridge tests; corrected the spec checklists | Section 8 |
| **Property-based testing** | 778 tests; fast-check in 48 files and Hypothesis in 8, aimed at the safety rules | Caught a flaky `safeFileName` bug and the hidden line-break gap that example tests missed | Section 9 |
| **MCP** | `ghost-hands` is a FastMCP server that gives any agent CLI eyes and hands | The product itself: Kiro, Claude Code and Codex all drive the same hands. We added no dev-time MCP servers | Sections 10 and 11 |
| **Powers** | Not used | | Section 11 |

```mermaid
flowchart LR
    A["💬 Vibe session<br/>brainstorm · risks"] --> B["📰 PR/FAQ<br/>docs/01"]
    B --> C["🏛️ HLD<br/>docs/02 · tenets<br/>threat model · D1–D46"]
    C --> D["🔩 LLD<br/>file map · schemas<br/>spikes · tests"]
    D --> E["📋 Kiro spec<br/>requirements → design → tasks"]
    E --> F["⌨️ Implementation<br/>task by task, tests first"]
    F --> G["🪝 Hooks run tests<br/>🧭 Steering keeps rules"]
    G -- "decisions and drift flow back" --> C
```

### 1. 💬 Vibe sessions: pick the idea and list the risks

We started with a chat, not code. We asked Kiro to help pick a category and pressure-test ideas against the judging criteria. Kiro argued that "the 90s desktop assistant that finally does the work" was a stronger **Resurrection** story than a stitched-together Frankenstein one. Then we asked it to list what could kill the project before writing anything: Would Kiro CLI's headless mode load our MCP server? Would macOS credit permissions to the right process when Electron starts a CLI that starts Python? Would clicks land on Retina displays? Those questions became our first spikes.

### 2. 📰 PR/FAQ: write the press release first

With Kiro we wrote [`docs/01-project-overview.md`](docs/01-project-overview.md) in Amazon's PR/FAQ format: a launch-day press release, customer and internal FAQs, a risk table and measurable success metrics (hero task in 4 of 5 runs, kill switch under 1 s, **zero** risky actions without approval). A feature we couldn't explain in the press release was out of scope.

It also produced six **tenets** in priority order. The first is *Visible over magical*, and the third is *The model proposes, the policy decides*. We used them to settle every later disagreement.

### 3. 🏛️ High-level design: architecture, threats and a decision log

Next, Kiro helped write [`docs/02-high-level-design.md`](docs/02-high-level-design.md): requirements, the container diagram, sequence diagrams for click, approval and abort flows, a **STRIDE threat model**, Electron hardening, failure modes, and an *Alternatives Considered* table. Kiro researched the trade-offs for that table. For example, it found that nut.js's prebuilt packages had moved to a paid license and robotjs is unmaintained, which is why desktop control is written in Python.

The HLD stayed alive for the whole build. Every design change was recorded in the same change as a numbered decision, now **D1 to D46**, each with the reason behind it and whether it's easy to reverse. A few examples:

- **D1:** ghost tasks connect *only* ghost-hands, because any other MCP tool would act outside the policy engine.
- **D6:** the overlay never takes focus. We found this in the audit log, after an approved Return keypress landed in Klip instead of the target app.
- **D16:** Claude Code's MCP config, which holds the bridge token, goes in a 0600 file instead of argv, because other local users can read argv. A later decision gave every session its own token.
- **D20:** Kiro built the look-only half of a "Cluely-style" screen feature and declined the undetectable-cheating half.

Big features got their own HLD. [`docs/09-proactive-mode-hld.md`](docs/09-proactive-mode-hld.md) sets out what proactive mode is allowed to do: the tenets, the sensors, the pact, the daily budget, and what leaves the Mac.

### 4. 🔩 Low-level design: file by file

For each HLD, Kiro wrote the low-level design. [`docs/10-proactive-mode-lld.md`](docs/10-proactive-mode-lld.md) is a file map, the data types, the bridge and IPC message schemas, the sensor helper, the SQLite migrations, the property-test list, and a list of **spikes** for things we couldn't know without trying (for example, which hook events a real Codex install fires). The LLD says what lives in pure `shared/` code and what lives at the edges, so tests don't need a real Mac.

### 5. 📋 Kiro specs: requirements → design → tasks

Then the LLD became a Kiro spec. Each one has three files in `.kiro/specs/<name>/`:

- `requirements.md`: a glossary and numbered requirements with acceptance criteria.
- `design.md`: how each requirement is met, with files and types.
- `tasks.md`: an ordered checklist. Each task links back to the requirement numbers it satisfies, and every phase ends in a checkpoint that runs typecheck and tests.

We have eleven specs. The first one, **proactive-mode**, turns the HLD and LLD above into phases. Phase 1 (quiet by default: signal classes, a pause gate, back-off memory, rewritten wording) is built. So are agent watching (a quiet cue when your own Claude Code session stops to ask you something, then one bubble after two minutes for all waiting agents together) and study mode (no tips at all, by switch or by a window title such as "midterm"). Structured reads instead of screenshots, form help and developer signals are specified and left unchecked on purpose: each one starts with a spike that needs a real Mac. Six more came from a written review of our own code ([`docs/13-existing-features-review.md`](docs/13-existing-features-review.md)), where Kiro read every subsystem and listed where the code was weaker than our docs claimed:

| Spec | What it closes |
|---|---|
| `safety-hardening` | Esc registration failures, unknown click targets skipping the risky-word check, a short blocked-app list, no cap on sends per task, takeover time that wasn't measured |
| `security-hygiene` | Bridge tokens off argv, a stricter IPC schema, and no screenshots on disk by default |
| `backend-reliability-and-ci` | Parsers for all three agent CLIs tested against fixtures, an idle watch, "Try again", and CI |
| `snapshot-performance` | A throttled, per-window snapshot so the overlay stays smooth |
| `docs-single-source` | One source for numbers like limits and shortcuts, and a test that fails when a doc drifts from the code |
| `first-run-and-release` | A practice task on made-up files, a bundled `uv`, and the install path |
| `approval-preview`, `study-tools`, `task-notes`, `panel-polish` | The newest four, from user stories: typed text shown on the approval card, reading a page and watching the screen, saving a note, and panel fixes with a guide mode |

Kiro then worked each `tasks.md` from top to bottom: write the code, write the tests, tick the box, and run the checkpoint. Because each task named its requirement, we could check at the end that every requirement was covered by a test. Tasks we couldn't finish without a real Mac or an Apple account stayed unchecked, with a Status section saying so, instead of being quietly dropped.

**The checklists drifted, and an agent caught it.** By day ten several `tasks.md` files had fallen behind the code: `backend-reliability-and-ci` had a working CI workflow and about a dozen finished tasks, with every box still empty. We built a read-only **spec-auditor** agent (below) that compares each box with the repository and cites the file. It found 11 under-ticked boxes in `first-run-and-release`, 13 in `backend-reliability-and-ci`, and two parent boxes ticked too early. We spot-checked its evidence before changing anything, and added a Status section to both files. A spec that disagrees with the code is worse than no spec.

**Docs checked against code.** The `docs-single-source` spec exists because spec-driven work only helps if the specs stay true. A test now reads the numbers in the README and the docs and fails if the code disagrees. We proved it works by changing `maxActionsPerTask` and watching it fail.

### 6. 🧭 Steering docs

Four steering files sit in `.kiro/steering/` and are always in context:

| File | What it enforces |
|---|---|
| `product.md` | Tenets in priority order, hackathon scope, and fixed **terminology** (agent CLI, backend, bridge, possession, snapshot…) so docs and code use the same words. It also says: if a change conflicts with the PR/FAQ or HLD, update the doc in the same change or don't make it |
| `tech.md` | Layout, commands, strict TS, no `any` in `src/shared`, validate every message that crosses a process boundary, and ask before adding a dependency |
| `security.md` | 8 non-negotiable rules. **Any change that weakens one must be recorded as a decision in the HLD.** |
| `testing.md` | The exact property-based tests each pure module must keep, and the rule that tests never move the real mouse |

`security.md` mattered most. Kiro writes a lot of code that crosses process boundaries, and the steering doc meant it never added a "development bypass" for the bridge, even when that would have made debugging easier.

### 7. 🪝 Agent hooks

| Hook | Trigger | What it does |
|---|---|---|
| **Security review for safety-critical edits** | `PreToolUse` on writes | When Kiro is about to edit `policy.ts`, `protocol.ts`, `bridge-server.ts`, `bridge.py` or `actions.py`, the hook reminds it of the security rules and requires the matching property test to be updated in the same change. It stays silent for every other file. |
| **Test shared app logic on save** | `PostFileSave` on `app/src/**/*.ts(x)` | Runs Vitest (fast-check properties) and the TypeScript typecheck |
| **Test ghost-hands on save** | `PostFileSave` on `ghost-hands/**/*.py` | Runs pytest with Hypothesis properties |

The pre-write security hook is our favorite. It puts a security review in front of every edit to the files where a mistake could let the AI click something it shouldn't.

Two honest notes. First, the security hook only reminds; it does not block, and the matching-test rule is enforced by `security.md` and review, not by the hook. Second, we checked the hook's command by hand, piping a tool-call payload into it: it prints the reminder for `actions.py`, `policy.ts` and `bridge-server.ts`, and stays silent for `controller.ts` and `core/keys.py`. The two save hooks are why a red test shows up seconds after an edit instead of at the end of a day.

### 8. 🕵️ Custom agents

Three agents live in `.kiro/agents/`. Each one's `permissions.rules` match its job, so a mistake in the prompt can't turn into a mistake on disk. A `deny` always beats an `allow`.

| Agent | Can | Cannot |
|---|---|---|
| **policy-auditor** | Read the whole repo and the security steering | Write any file or run any command |
| **spec-auditor** | Read the repo; run `git log`, `git ls-files`, `ls`, `wc` | Write any file, commit, push, reset |
| **test-smith** | Write test files; run only Vitest, pytest and the typecheck | Edit `policy.ts`, `protocol.ts`, `bridge-server.ts`, `bridge.py` or `actions.py`; commit; push |

The idea is separation of duties. The reviewer can't "fix" what it reviews, and the test writer can't weaken the code under test to turn a red test green.

We wrote them late, on day ten, once the codebase was big enough to need a second pair of eyes. We ran them headless on Kiro CLI's V3 engine (`kiro-cli chat --agent-engine v3 --agent policy-auditor --no-interactive …`). What they did:

- **policy-auditor** read the eight rules in `security.md` against the code and gave each one a verdict with file and line. It found two real gaps. `type_text` told the policy engine about a Return only for `"\n"`, but Klip sends `\r`, `\u2028` and other line breaks to the app as Unicode, which many apps treat as Return, so those skipped the approval. And `press_keys` checked focus before the app came to the front, not after, so a password field that took focus late could receive a key. We confirmed both in the code, wrote failing tests first, fixed them, and recorded the change as decision **D46**. It also listed rules that held but had no test to catch a regression. We pinned three as properties: a note title or caption never changes a verdict, and an on-screen label can only make the engine more careful.
- **spec-auditor** found the stale checklists described under *Kiro specs*.
- **test-smith** took the last gap the auditor found, security rule 7, and wrote `app/src/main/bridge-server.test.ts`: 12 tests against the real `BridgeServer` on a real Unix socket. They check the 0700 directory and 0600 socket, that any wrong token string is dropped with its request never decided, that revoking a session destroys its peers and kills its token, and that one session never receives another's decisions. It found no bug in `bridge-server.ts`, which is a result worth having for a rule nothing tested. It also made two mistakes: it said the typecheck was clean when four lines weren't, and the test command we gave it didn't load the project config. We fixed both by hand.

The auditors are not oracles. The first spec-audit stopped halfway when a repo-wide search hung, so we reran it one spec at a time, and we spot-checked every claim before editing a file.

### 9. 🧪 Property-based testing

Kiro wrote **778 passing tests (576 Vitest and 202 pytest)**. The pure logic is covered by property tests: 48 test files use **fast-check** and 8 use **Hypothesis**. They cover the parts that must not fail:

- **Policy:** secure targets and blocked apps are never `allow`. Exceeding a limit is always `deny`. No approval mode allows anything *Ask when risky* denies. A Klip without the desktop lease is denied in every mode.
- **Bridge protocol:** any message that fails the schema is rejected, never partially applied.
- **Coordinates:** image-to-point mapping always lands on the display and round-trips within one point.
- **Key combos:** `parse(format(combo)) == combo`.
- **Ghost state machine:** no event sequence reaches a working state without an active turn, and an abort always lands in `aborted`.
- **Achievements:** evaluating the same session twice unlocks nothing new.

No test moves the real mouse or captures the real screen. All macOS calls go through a fake `Desktop`.

**What properties caught that examples didn't.**

- **A file-name rule that was almost always true.** `safeFileName` promises that an attachment name never contains `..`. The property for it failed about one run in a hundred, on inputs like `SW0ez$..ar`, and passed the rest of the time, so a hand-written example set would have missed it. Re-running the property 200,000 times found the counterexample, and a second property built from dots and a few other characters failed on `" .."`. The fix collapses dots, and a cut in a long name can no longer glue two together. Nothing could escape the folder, since there was no `/`, but the documented contract was false.
- **Hidden line breaks.** The new Hypothesis property "any line break anywhere in the text is reported to the policy engine" fails against the old `"\n" in text` check, and passes against the fix. The example tests all used `\n`.
- **Rules that held but weren't pinned.** The policy-auditor listed invariants with no test. They now run as fast-check properties: a note title or caption never changes the decision, and a label can only raise a verdict.

One more property test, in the proactive service, failed once in a full run on a busy machine and has passed in every run since, alone and together. We haven't found the cause, so it is not claimed as a catch.

### 10. 🤖 Kiro CLI is the product's first backend

Klip doesn't only use Kiro as a dev tool. **Kiro CLI is the engine inside it.** Klip starts `kiro-cli acp`, passes ghost-hands in `session/new`, grants permission requests only for ghost-hands and read-only tools, and resumes each chat with ACP `session/load`.

### 11. 🔌 MCP, Powers and which Kiro we used

**MCP is the spine of the product, not a dev-time add-on.** ghost-hands is a Python FastMCP server that gives an agent CLI eyes and hands: `observe_screen`, `click_element`, `type_text`, `press_keys`, `point_at`, `crew_delegate` and more. Kiro CLI is the MCP client. The interesting part is what MCP made *hard*. The agent CLI owns the stdio channel, so Klip can't see tool calls on it. We added a second authenticated channel (the bridge) so a decision happens before every action, and we locked each CLI down so no other MCP server can act around the policy engine (D1, D2). Without MCP we would have written a separate integration for every agent CLI. With it, Kiro, Claude Code and Codex all drive the same hands.

**We did not add dev-time MCP servers to Kiro itself, and we did not use Powers.** We would rather say so than pad this section. A docs-lookup MCP server for the macOS accessibility APIs is the first one we would add.

**Which Kiro, and for what.**

- **Kiro CLI** is Klip's first backend, and it ran our custom agents headless on its V3 engine.
- **Kiro Crew** ran the audit-and-fix session on day ten: the agents above, the failing-test-first fixes, and the spec clean-up all happened there.
- **Kiro IDE** is where the project was built. We wrote all eleven specs in `.kiro/specs/` in the IDE, wrote the PR/FAQ, the high-level design and the low-level designs there, and then built every feature from those specs, task by task. The steering files and hooks are the IDE's own formats. The last round (panel polish) is walked through below as a worked example.
- **Kiro Web** was not used. Everything ran on a Mac, which Klip needs for the screen, the accessibility tree and the mouse, so a cloud sandbox would not have helped.
- **Specs, steering, hooks, custom agents and the document chain** live in `.kiro/` and `docs/`.

#### Kiro IDE, in practice: the panel-polish round

Every feature in Klip followed the same loop in Kiro IDE: write the design docs, turn them into a spec, then build the spec's tasks one at a time with tests. The most recent run of that loop is the clearest to show: the last round of work on Klip's panel (`.kiro/specs/panel-polish/`). It started as a 21-item brief: six real bugs, nine ways to make the panel calmer, and six small polish items, with rules attached (UI only, don't commit, don't touch the files other work was using).

- **Brief to spec first.** We asked Kiro IDE for a spec before any code. The brief became numbered requirements with acceptance criteria, a design, and a `tasks.md` in three groups, each ending in a typecheck-and-test checkpoint. Every task names the requirement it closes, so "is item 12 done?" has a checkable answer.
- **Read the steering before touching anything.** The four steering files were in context, so the rules held without being repeated: pure logic in `src/shared` with tests, no new dependency without asking, and no edits to `protocol.ts`, `policy.ts`, `bridge-server.ts` or `ghost-hands/`.
- **Audit before building.** Earlier work had already put part of this in the uncommitted tree. Before writing code, Kiro read the diff and sorted the 21 items into done, partly done and not started. Six were already done (scroll sticking, approval focus, the copy button, the close-confirm text, the low-battery text and the "one word for agent" check), so they were left alone, and the rest were built. That avoided redoing work and overwriting someone else's edits.
- **Two sessions, one tree, clear borders.** The approval-preview and study-tools work was being built in the same repository at the same time. The spec's constraints, and the steering, kept the panel work out of those files, and the shared files it did touch got small additive changes only.
- **Pure rules, thin components.** Where a change had logic in it, the logic went into `src/shared` with a test: when a chat should stick to the bottom, how a routine becomes a one-line summary (with a property test that no `{placeholder}` ever reaches the screen), how a line break gets a gap before a bold label, and how usage labels are capitalized. The markdown change did not touch the parser's safety rules, and the existing safety tests ran unchanged.
- **Tests as the gate.** Typecheck and the full Vitest run after each group. The final run of that round was 61 test files and 528 tests passing (the suite is larger now, see the testing section), plus a test that reads every user-visible string in the renderer and fails on "helper" or "ghost".
- **The dev build.** Kiro started `npm run dev` in a background process, read its log, and confirmed that the Electron app came up.

What the IDE did not do, and we say so: it cannot click through the app for us. A packaged Klip was holding the single-instance lock, so the UI checks (the composer menu, the Full access styling, the Style grid) stayed a manual pass, and the spec's final verification task is left unticked until that is done. We also caught Kiro making a mistake in the spec: it ticked every task box at once, including the verification task, and the box had to be put back by hand. The same lesson as the spec-auditor story above applies: a checklist is only worth reading if the boxes are true.

**What we'd tell the next team.** Custom agents need their permissions spelled out. Our first `test-smith` could not even read a file when run headless, because we gave it write and shell rules but no read rule, and a headless run can't ask. Name every capability the agent needs.

---

## 🩸 Challenges we ran into

- **The approval that approved itself away.** Clicking *Approve* in the panel made Klip the frontmost app, so the approved Return keypress landed in Klip instead of the target app. We found it in the audit log. ghost-hands now brings the target app forward before every input (D6).
- **Trackpad drift killed approved clicks.** Right after clicking Approve, a tiny drift on the trackpad looked like "the user grabbed the mouse" and aborted the click. ghost-hands now waits for your hand to be still before taking the cursor, and judges movement by distance from the route it drew. Clicks also hover 180 ms and hold 60 ms, because some web apps ignore zero-length presses (D8).
- **MCP side doors.** If a task loaded your other MCP servers, their tools would act outside the policy engine. Each CLI needed a different lockdown: Codex `--ignore-user-config` with a read-only sandbox, Claude Code `--strict-mcp-config` with only read tools, and Kiro with ghost-hands in `session/new` (D1, D2).
- **Klips photobombing the model.** Screenshots sent to the model kept showing the overlay and the panel, which confused the agent. We content-protect the overlay and build ghost-hands' screenshots from every window except Klip's (D13).
- **Five Klips, one mouse.** Two agents moving the same cursor would fight. We added a desktop lease that the policy engine enforces (`desktop_busy`). Crew helpers wait for the lease instead of being denied.
- **A helper that's helpful and not annoying.** The first proactive version fired too often. We set a rule that a tip earns its slot only if a tap saves work, then added a pause gate (it waits until you stop typing), a daily budget, a back-off ladder, and quiet hours.
- **Spec drift.** Docs and code slowly disagreed, which is how we found nine wrong statements in our own README and HLD. That is why numbers now come from one source and a test checks the docs.
- **Making rest look cute, not sad.** Our first tired sprite had drooping eyes and a sweat drop, and it made the whole app feel worse. Low energy is now said in text and the battery only. The bored face got softer eyes, and its drips swing like dangling feet.

---

## 🏆 Accomplishments we're proud of

- **Safety lives in code, not in prompts.** Every input action needs an `allow` for its exact request ID over an authenticated socket. The AI can ask, but it can't decide.
- **The Klip never pretends.** Its motion comes from real bridge events, so you always know where it's about to click.
- **Control back in under a second** through Esc, mouse movement, Stop or Quit.
- **Three agent CLIs behind one adapter**, with Kiro CLI first.
- **A document chain you can read:** a PR/FAQ, two HLDs (one with 46 numbered decisions), an LLD, eleven Kiro specs, three custom agents, and 778 passing tests over about 38,000 lines of TypeScript, Python and CSS.
- **A character people want to keep around.** Klip, its costumes, hairstyles, moods and idle walks make the 90s assistant fun again, without it ever getting in your way.

---

## 📚 What we learned

- **Write it down before you build it.** Starting with a PR/FAQ, then an HLD, an LLD and a spec felt slow on day one. It paid off by day three, because Kiro always knew *why* a rule existed and not just *what* it was.
- **Each layer answers a different question.** The PR/FAQ says why, the HLD says what must be true, the LLD says where it lives, and the spec says in what order to build it. When we skipped a layer, we ended up redoing work.
- **Give the reviewer no pen.** The agent that audited our safety code could not edit it, and that is why we trusted its report. It found two real input-path gaps that more than 700 passing tests had missed, and the fixes came from us with a failing test first.
- **A decision log is context for the AI.** Recording D1 to D46 in the HLD meant a new Kiro session could pick up exactly where the last one stopped, including bugs we'd already fixed and the reasons behind each fix.
- **Specs need an audit.** A spec is only as good as its match to the code. Asking Kiro to read the code and list where it disagreed with the docs produced our best specs.
- **Prompts are not enforcement.** Anything the model *shouldn't* do had to be impossible in code, not merely discouraged in the system prompt. Look-only is look-only because the policy engine says so, not because the prompt asks nicely.
- **Property tests fit safety rules.** A rule like "no mode ever allows what Ask-when-risky denies" is a statement about every possible input, so we test it on generated inputs instead of a few examples we picked ourselves.
- **Hooks are cheap and useful.** A short pre-write hook in front of five files acted like a security reviewer on every change.

---

## 🔮 What's next for Klip

- **Developer ID signing and notarization**, so the first launch doesn't need *Open Anyway*.
- **Ghost Gym in CI:** an automated click-accuracy run against a fixed test page.
- **Recorded agent fixtures** from the real CLIs, to replace our hand-written ones.
- **Allowlist for vetted MCP servers**, so Klips can use your other tools without bypassing the policy engine.
- **Intel Mac builds.** The download is Apple silicon only for now.
- **Windows and Linux:** all platform code already sits behind one Python interface.

---

## 🚀 Try it

Download the `.dmg` from the site, or build from source:

```sh
git clone <repo-url>
cd kiroween/app
npm install
npm run dev
```

You'll need a Mac on macOS 14 or later, Node 22.13+, `uv` (`brew install uv`) for a source build, and one agent CLI that's signed in (`kiro-cli login`). The setup checklist walks you through the Accessibility and Screen Recording permissions, then offers a practice task on made-up files. Click a Klip (or press ⌥⌘G) and give it something boring to do.

*Klip is free and open source under the MIT license.*
