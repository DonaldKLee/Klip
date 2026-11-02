# 👻 KiroGo: The Desktop Assistant, Back From the Dead (and It Finally Does the Work)

> **Category:** Resurrection
> **One line:** Up to five friendly ghosts live on your Mac. Give one a task and it does the work in your real apps while you watch. Anything risky waits for your OK, and Esc takes control back instantly.

---

## 💡 Inspiration

In 1997 Microsoft shipped Clippy. He could see you writing a letter, but all he could do about it was point at a menu. Desktop assistants were retired because they interrupted people without ever doing the work.

Almost thirty years later we have the opposite problem. AI agents like Kiro CLI can plan, reason and write code, but they live in a terminal. They can't copy totals from a PDF receipt into a web expense form, rename a pile of downloads, or click through an app that has no API, unless someone writes an integration for that one app.

We wanted the assistant we were promised in the 90s: a character on the desktop that does the boring part while you stay in charge. Kiroween's **Resurrection** category was the perfect excuse to dig it up. We kept the 90s charm and gave it something Clippy never had: hands, plus a set of rules in code that the AI can't talk its way around.

---

## 🎃 What it does

KiroGo is a macOS desktop companion. Small kawaii ghosts float at the edge of your screen, each with a Halloween name, its own color and its own conversation. Click a ghost, type (or say) a task, and it gets to work:

1. **It looks.** It takes a screenshot and reads the macOS accessibility (AX) tree, so it knows the real names and frames of buttons and fields.
2. **It shows you.** Before every click or keystroke, the ghost glides to the target on your real desktop. Its motion comes from real runtime events, so it never looks busy when it isn't.
3. **It asks.** A local **policy engine** decides every action: allow, ask, or deny. Pressing *Submit*, *Send*, *Pay* or *Delete* pops an approval card. If you don't answer within 60 seconds, the answer is no.
4. **It lets go.** Press Esc, move your mouse, or hit Stop, and the ghost releases the desktop in under a second.

**Hero task:** *"Copy the totals from receipt.pdf into the expense form, then file the PDF in Receipts."* The task crosses three apps (Preview, the browser and Finder), none of which offers an API to the others.

### ✨ Features

| | Feature | What it means |
|---|---|---|
| 👻 | **Up to five ghosts** | Each one is its own agent CLI conversation. Any number can chat, but only one can hold the desktop at a time. The others are told the desktop is busy and keep talking. |
| 🧠 | **Bring your own agent** | KiroGo has no AI of its own. It drives **Kiro CLI** (over ACP), **Claude Code** or **Codex**, and each ghost can use a different one. Each ghost wears its CLI's mascot. |
| 🛡️ | **Policy engine** | A pure TypeScript function with 17 rules. Terminals, Keychain, System Settings, password managers and password fields are always blocked. Risky labels and key combos ask first. Each task is capped at 120 actions, 10 minutes, or 5 failures in a row. |
| 🎚️ | **Three approval modes** | *Ask every time*, *Ask when risky* (default), and *Run free*. Run free turns asks into allows, but it never relaxes a deny, and a property test checks that. |
| ⚡ | **Quick bar + voice** | Press ⌥Space from any app to get a floating prompt bar that doesn't steal focus. ⌥⇧Space dictates using Apple's on-device speech recognition. |
| 👀 | **Glance** | Ask a question about whatever is on screen. The answer is look-only, and that rule lives in code: the policy engine denies every non-observation action. |
| 🤝 | **Crew** | One ghost leads and hands self-contained jobs to other ghosts (4 running at once, 8 per task). Every helper action still goes through the policy engine. |
| 🧙 | **Wardrobe** | The tokens your ghosts use become currency for 12 costumes and 6 hairstyles. It's cosmetic and stays on your Mac. |
| 🎭 | **Personalities** | Pick a pace (Quick, Balanced or Deep), which selects a real model where the CLI allows it. Add up to three traits based on the seven deadly sins (Thrifty = Greed, Shortcut = Sloth, Thorough = Pride…). Traits change how a ghost talks, never what it's allowed to do. |
| 🙈 | **Out of your screenshots** | Ghost windows are content-protected, and ghost-hands leaves KiroGo's own windows out of the screenshots it sends the model. |
| 💤 | **Idle play** | Idle ghosts drift around and visit each other ("Boo!"). They stop playing as soon as they get work. |

---

## 🧱 How we built it

### System architecture

```mermaid
flowchart LR
    user(["🧑 You"])
    subgraph mac["Your Mac"]
        subgraph kg["KiroGo.app (Electron)"]
            overlay["Overlay renderer<br/>👻 the ghosts"]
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
- **Honest animation.** The ghost moves because ghost-hands reported it is about to move.
- **A complete audit log.** Every action, decision and result is recorded, with typed text redacted to its length.

### One click, end to end

```mermaid
sequenceDiagram
    autonumber
    actor U as You
    participant M as KiroGo main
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
    G->>OS: ghost glides → hover 180 ms → click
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
    C -- no --> E{"Over limits?<br/>120 actions · 10 min · 5 errors"}
    E -- yes --> D3["❌ deny<br/>limit_*"]
    E -- no --> F{"Glance task and<br/>not observation?"}
    F -- yes --> D4["❌ deny<br/>observe_only"]
    F -- no --> G{"Risky label, key combo<br/>or messaging app?"}
    G -- yes --> H{"Approval mode"}
    G -- no --> I{"Ask every time?"}
    H -- "Run free" --> OK["✅ allow"]
    H -- otherwise --> ASK["🟣 ask: 60 s card,<br/>timeout = deny"]
    I -- yes --> ASK
    I -- no --> OK
```

The engine is a pure function in `app/src/shared/policy.ts`. It reads only structured action fields, never model prose, and nothing on the agent CLI side can configure it. Approval modes are set only by the user in the panel.

### Ghost state machine

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Playing: idle timer
    Playing --> Idle: got work
    Idle --> Thinking: task starts
    Thinking --> Observing: observe_screen
    Observing --> Thinking
    Thinking --> Moving: action allowed
    Moving --> Acting: reached target
    Acting --> Thinking: result
    Thinking --> AwaitingApproval: policy = ask
    AwaitingApproval --> Moving: approved
    AwaitingApproval --> Thinking: denied / 60 s
    Thinking --> Done: turn ends
    Done --> Idle
    Thinking --> Aborted: Esc / mouse / Stop
    Moving --> Aborted
    Acting --> Aborted
    Aborted --> Idle
```

A property test (fast-check) checks that no sequence of events reaches a working state without an active turn, and that an abort always lands in `aborted`.

### Tech stack

- **Electron + React + TypeScript** (electron-vite) for the transparent always-on-top overlay, the panel and the quick bar. Renderers run with `contextIsolation`, `sandbox`, a strict CSP and bundled assets only.
- **Python 3.12 + FastMCP** for **ghost-hands**, managed with `uv`. It exposes 11 tools: `observe_screen`, `click_element`, `click_point`, `drag`, `type_text`, `press_keys`, `scroll`, `open_app`, `wait`, `crew_delegate`, `crew_wait`.
- **Quartz events, pyobjc, AX API and Apple Speech.** All macOS code sits in one module (`ghost_hands/macos/`) behind a `Desktop` interface, with a fake implementation for tests.
- **`node:sqlite`** for chats, the audit log, wardrobe and settings, with no native module to rebuild.
- **Agent CLIs** run headless: `kiro-cli acp`, `claude -p --output-format stream-json`, `codex exec`.
- **No animation library.** The ghosts are PNG sprites cut from a hand-drawn kawaii sticker sheet, animated with CSS.

---

## 🛠️ How we used Kiro

We treated Kiro as a senior engineering partner, not just autocomplete. We worked the way a product team at a big tech company would: brainstorm, write a press release, design the system, plan each feature, then build with guardrails. Kiro was involved at every step.

```mermaid
flowchart LR
    A["💬 Vibe sessions<br/>brainstorm the idea"] --> B["📰 PR/FAQ<br/>working backwards"]
    B --> C["🏛️ High-level design<br/>architecture · threat model<br/>alternatives"]
    C --> D["🔩 Low-level design<br/>schemas · APIs · spikes"]
    D --> E["📋 Feature specs<br/>one per feature"]
    E --> F["⌨️ Build<br/>specs + vibe"]
    F --> G["🪝 Hooks run tests<br/>🧭 Steering keeps rules"]
    G -- "decision log D1–D22" --> C
```

### 1. 💬 Brainstorming in Vibe sessions

We started with a chat, not code. We asked Kiro to help pick a category and pressure-test ideas against the judging criteria. Kiro argued that our idea was a stronger **Resurrection** story than a Frankenstein one, because Electron + Python + MCP is a normal stack, while "the 90s desktop assistant that finally does the work" is a real comeback. We also used Kiro to list the risks before writing anything: Would Kiro CLI's headless mode load our MCP server? Would macOS credit the permissions to the right process when Electron starts a CLI that starts Python? Would clicks land on Retina displays? Those questions became our first-week spikes.

### 2. 📰 PR/FAQ, working backwards

With Kiro we wrote [`docs/01-project-overview.md`](docs/01-project-overview.md) in Amazon's PR/FAQ format: a launch-day press release, customer and internal FAQs, a risk table, and measurable success metrics (hero task in 4 of 5 runs, 90% click accuracy, kill switch under 1 s, **0** risky actions without approval). Our rule was that a feature we couldn't explain in the press release was out of scope.

The PR/FAQ also gave us six **tenets** in priority order. The first is *Visible over magical*, and the third is *The model proposes, the policy decides*. We used them to settle every later disagreement.

### 3. 🏛️ High-level design

Next, Kiro helped us write [`docs/02-high-level-design.md`](docs/02-high-level-design.md): functional and non-functional requirements, the container diagram, sequence diagrams for click, approval and abort flows, a **STRIDE threat model**, Electron hardening, failure modes, and an *Alternatives Considered* table. Kiro researched the trade-offs for that table. For example, it found that nut.js's prebuilt packages had moved to a paid license and robotjs is unmaintained, which is why desktop control is written in Python.

The HLD stayed alive for the whole build. Every time the design changed, Kiro recorded it in the same change as a numbered decision: **22 decisions (D1–D22)**, each with the reason behind it and whether it's easy to reverse. A few examples:

- **D1:** ghost tasks connect *only* ghost-hands, because any other MCP tool would act outside the policy engine.
- **D6:** the overlay never takes focus. We found this bug in the audit log, after an approved Return keypress landed in KiroGo instead of the target app.
- **D16:** Claude Code's MCP config, which contains the bridge token, goes in a 0600 temp file instead of argv, because other local users can read argv.

### 4. 🔩 Low-level design

For each component in the HLD, Kiro wrote the low-level design: bridge NDJSON message schemas, the SQLite schema and its migrations, the coordinate mapping from screenshot pixels to screen points, the snapshot rules (only the latest snapshot can be acted on, it expires after 2 minutes, and any input action invalidates it), and the property-test list linked back to requirements.

### 5. 📋 Specs for every feature

We planned every feature with Kiro before building it. Each spec states the problem, the API, the behavior step by step, error codes, policy impact, and an ordered implementation plan:

| Spec | What Kiro planned |
|---|---|
| [`drag`: press, hold and drag](docs/03-drag-gesture.md) | Quartz mouse-down / dragged / mouse-up events, recipes for iPhone Mirroring and Finder, a release that is guaranteed in a `finally` so an abort never leaves the button stuck, and policy checks on **both** ends of the drag |
| [Quick bar, voice, Glance, Crew](docs/04-crew-voice-glance.md) | Non-activating `NSPanel`, an on-device Speech helper process, `observeOnly` enforced in code, crew limits as pure rules, desktop-lease sharing |
| [Ghost identity, wardrobe, roster](docs/05-ghost-identity-and-roster.md) | One agent per ghost, the pace → model mapping per CLI, the seven deadly-sin traits, the token economy |
| Core components | ghost-hands, overlay and ghost, backend adapter, policy and approvals |

Because each spec ended with a file-by-file plan ("1. `core/coords.py`: pure `drag_path`, Hypothesis properties… 5. App: protocol parser, policy engine with fast-check arbitraries…"), Kiro could implement a spec from top to bottom in one pass, tests included.

### 6. 🧭 Steering docs

Four steering files sit in `.kiro/steering/` and are always in context:

| File | What it enforces |
|---|---|
| `product.md` | Tenets in priority order, hackathon scope, and fixed **terminology** (agent CLI, backend, bridge, possession, snapshot…) so docs and code use the same words |
| `tech.md` | Layout, commands, strict TS, no `any` in `src/shared`, validate every message that crosses a process boundary, and ask before adding a dependency |
| `security.md` | 8 non-negotiable rules. **Any change that weakens one must be recorded as a decision in the HLD.** |
| `testing.md` | The exact property-based tests each pure module must keep, and the rule that tests never move the real mouse |

`security.md` mattered most. Kiro writes a lot of code that crosses process boundaries, and the steering doc meant it never added a "development bypass" for the bridge, even when that would have made debugging easier. When we asked for a "Cluely-style" Glance feature, Kiro built the look-only part and declined the undetectable-cheating part, and recorded that as D20.

### 7. 🪝 Agent hooks

| Hook | Trigger | What it does |
|---|---|---|
| **Security review for safety-critical edits** | `PreToolUse` on writes | When Kiro is about to edit `policy.ts`, `protocol.ts`, `bridge-server.ts`, `bridge.py` or `actions.py`, the hook reminds it of the security rules and requires the matching property test to be updated in the same change. It stays silent for every other file. |
| **Test shared app logic on save** | `PostFileSave` `app/src/**/*.ts(x)` | Runs Vitest (fast-check properties) and the TypeScript typecheck |
| **Test ghost-hands on save** | `PostFileSave` `ghost-hands/**/*.py` | Runs pytest with Hypothesis properties |

The pre-write security hook is our favorite. It puts a security review in front of every edit to the five files where a mistake could let the AI click something it shouldn't.

### 8. 🧪 Property-based testing

Kiro wrote **146 tests (70 Vitest + 76 pytest)**, including **38 fast-check** and **11 Hypothesis** property suites, covering the parts that must not fail:

- **Policy:** secure targets and blocked apps are never `allow`. Exceeding a limit is always `deny`. No approval mode allows anything *Ask when risky* denies. A ghost without the desktop lease is denied in every mode.
- **Bridge protocol:** any message that fails the schema is rejected, never partially applied.
- **Coordinates:** image-to-point mapping always lands on the display and round-trips within one point.
- **Key combos:** `parse(format(combo)) == combo`.
- **Markdown renderer:** never throws, never links anywhere but http, https or mailto, and survives deep nesting.
- **Achievements:** evaluating the same session twice unlocks nothing new.

No test moves the real mouse or captures the real screen. All macOS calls go through a fake `Desktop`.

### 9. 🤖 Kiro CLI is the product's first backend

KiroGo doesn't only use Kiro as a dev tool. **Kiro CLI is the engine inside it.** KiroGo starts `kiro-cli acp`, passes ghost-hands in `session/new`, grants permission requests only for ghost-hands and read-only tools, and resumes each chat with ACP `session/load`.

---

## 🩸 Challenges we ran into

- **The approval that approved itself away.** Clicking *Approve* in the panel made KiroGo the frontmost app, so the approved Return keypress landed in KiroGo instead of the target app. We found it in the audit log. ghost-hands now remembers the app it's working in and brings that app forward before every input (D6).
- **Trackpad drift killed approved clicks.** Right after clicking Approve, a tiny drift on the trackpad looked like "the user grabbed the mouse" and aborted the click. ghost-hands now waits up to 1.2 s for your hand to be still before taking the cursor, and judges movement by distance from the route it drew (10 pt). Clicks also hover 180 ms and hold 60 ms, because some web apps ignore zero-length presses (D8).
- **MCP side doors.** If a ghost task loaded your other MCP servers, their tools would act outside the policy engine. Each CLI needed a different lockdown: Codex `--ignore-user-config` with a read-only sandbox, Claude Code `--strict-mcp-config` with only Read/Glob/Grep, and Kiro with ghost-hands in `session/new` (D1, D2).
- **Ghosts photobombing the model.** Screenshots sent to the model kept showing the ghosts and the panel, which confused the agent. We content-protect the overlay and build ghost-hands' screenshots from every window except KiroGo's (D13).
- **Five ghosts, one mouse.** Two agents moving the same cursor would fight. We added a desktop lease that the policy engine enforces (`desktop_busy`). Crew helpers wait for the lease instead of being denied (D10, D21).
- **One ghost, many chats, three CLIs.** Each CLI resumes conversations differently (Codex thread IDs, Claude session IDs, Kiro ACP sessions). Kiro designed the chat model and a tested SQLite migration from schema v2 to v3 (D22).

---

## 🏆 Accomplishments we're proud of

- **Safety lives in code, not in prompts.** Every input action needs an `allow` for its exact request ID over an authenticated socket. The AI can ask, but it can't decide.
- **The ghost never pretends.** Its motion comes from real bridge events, so you always know where it's about to click.
- **Control back in under a second**, every time, through Esc, mouse movement, Stop or Quit.
- **Three agent CLIs behind one adapter**, with Kiro CLI first.
- **About 15,700 lines of TypeScript, Python and CSS** with 146 passing tests, plus a written decision behind each of the 22 design changes.
- **A character people want to keep around.** The kawaii ghosts, mascots, costumes, hairstyles and idle visits make the 90s assistant fun again, without it ever getting in your way.

---

## 📚 What we learned

- **Write it down before you build it.** Starting with a PR/FAQ, then an HLD, LLD and feature specs felt slow on day one. It paid off by day three, because Kiro always knew *why* a rule existed and not just *what* it was.
- **A decision log is context for the AI.** Recording D1–D22 in the HLD meant a new Kiro session could pick up exactly where the last one stopped, including the bugs we'd already fixed and the reasons behind each fix.
- **Prompts are not enforcement.** Anything the model *shouldn't* do had to be impossible in code, not merely discouraged in the system prompt. Glance is look-only because the policy engine says so, not because the prompt asks nicely.
- **Property tests fit safety rules.** A rule like "no mode ever allows what Ask-when-risky denies" is a statement about every possible input, so we test it on generated inputs instead of a few examples we picked ourselves.
- **Hooks are cheap and useful.** A three-line pre-write hook in front of five files acted like a security reviewer on every change.

---

## 🔮 What's next for KiroGo

- **Allowlist for vetted MCP servers**, so ghosts can use your other tools without bypassing the policy engine.
- **Ghost Gym in CI:** an automated click-accuracy run against a fixed test page.
- **Teach-by-showing:** demonstrate a task once and let the ghost repeat it.
- **A larger roster:** keep more than five ghosts saved and swap which five are on screen.
- **Windows and Linux:** all platform code already sits behind one Python interface.

---

## 🚀 Try it

```sh
git clone <repo-url>
cd kiroween/app
npm install
npm run dev
```

You'll need macOS 14+, Node 22.13+, `uv` (`brew install uv`), and one agent CLI that's signed in (`kiro-cli login`). The setup checklist walks you through the Accessibility and Screen Recording permissions. Then click a ghost (or press ⌥⌘G) and give it something boring to do.

*KiroGo is open source under the MIT license.*
