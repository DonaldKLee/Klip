# Klip: High-Level Design

| Field | Value |
|---|---|
| Status | Draft v0.1, open for review |
| Owner | Donald Lee |
| Last updated | October 30, 2026 |
| Related docs | [Project Overview (PR/FAQ)](01-project-overview.md), [Low-Level Design](03-low-level-design.md), [Proactive mode HLD](09-proactive-mode-hld.md) and [LLD](10-proactive-mode-lld.md) (proposed, not built) |

## 1. Introduction

Klip is a macOS desktop app that shows an animated ghost on the user's desktop. The ghost is the face of an AI agent. The agent runs inside an existing agent CLI (Kiro CLI first) and gains desktop-control tools through an MCP server we build, called **ghost-hands**. The ghost's position and animation are driven by the actions ghost-hands performs, so the user can see where the agent is about to click before it clicks.

This document describes the system's components, how they interact, the main design decisions and their alternatives, and how the design meets its security and operational requirements. Implementation detail lives in the Low-Level Design.

## 2. Glossary

| Term | Meaning |
|---|---|
| Agent CLI | A command-line AI agent: Kiro CLI, Claude Code or Codex |
| Backend | The adapter Klip uses to drive one agent CLI |
| ghost-hands | Our Python MCP server that observes the screen and controls mouse and keyboard |
| Bridge | The authenticated local socket between ghost-hands and the Electron app |
| Action | One ghost-hands tool call, such as `click` or `type_text` |
| Policy engine | Code in the Electron main process that decides whether an action is allowed, needs approval, or is denied |
| Possession | The period when ghost-hands is moving the real cursor or typing |
| AX tree | The macOS accessibility hierarchy of UI elements with roles, titles and positions |
| Snapshot | One screen observation (screenshot plus coordinate mapping) with an ID |
| Ghost Gym | A local test page with known targets, used to measure click accuracy |
| One-way / two-way door | Amazon terms for decisions that are hard or easy to reverse |

## 3. Tenets

1. **Visible over magical.** Every input action is shown by the ghost before it happens.
2. **The user takes control back in under one second.**
3. **The model proposes, the policy decides.** Enforcement never depends on model output or prompts.
4. **Fail closed.** If the bridge, policy engine or approval UI is unavailable, input actions are denied.
5. **Local by default, honest about the cloud.**
6. **One great flow before many flows.**

## 4. Goals and non-goals

### Goals
- G1. A user can complete the hero task (PDF totals into a web form, then file the PDF) by chatting with the ghost.
- G2. The ghost visibly moves to each target before an input action, and follows the cursor while possessing it.
- G3. Risky actions are paused for approval or blocked by a local policy that the model cannot change.
- G4. Esc, the Stop button or Quit aborts the current task in under one second. (Mouse movement did until D52.)
- G5. Kiro CLI is the first supported backend, with Codex CLI as the second; the backend interface allows adding Claude Code.
- G6. Achievement-based costumes change the ghost's look.

### Non-goals
- Windows or Linux support.
- Monitors other than the primary display.
- Running while the screen is locked or the Mac is asleep.
- More than five ghosts, or more than one ghost controlling the desktop at once.
- Our own model hosting or model API integration.
- Mobile companion, costume store, or currency.

## 5. Requirements

### 5.1 Functional

| ID | Requirement |
|---|---|
| FR-1 | The app shows a ghost in a transparent, always-on-top overlay that stays visible over full-screen apps. |
| FR-2 | Clicking the ghost opens a chat panel. The user can send prompts, see streamed replies, and stop the task. |
| FR-3 | The app starts the selected agent CLI with ghost-hands as its only MCP server for the session (see decision D1). |
| FR-4 | ghost-hands provides tools to observe the screen, list UI elements, click, press-hold-drag, type, press keys, scroll, open apps and wait. |
| FR-5 | Every ghost-hands action is sent to the policy engine before execution and is executed only on an `allow` decision. |
| FR-6 | Actions that need approval show an approval card with the action, target app and target element. Unanswered approvals expire after 60 seconds and count as denied. |
| FR-7 | Esc, the Stop button (also in the overlay's top right corner while an agent has the Mac), or the menu bar Quit aborts the task. User mouse movement no longer does (D52). |
| FR-8 | The app records every action, decision and result in a local audit log viewable in the chat panel. |
| FR-9 | Completing milestones unlocks costumes, which the user can equip. |
| FR-10 | On first launch, the app checks Accessibility and Screen Recording permissions, explains why each is needed, and links to the right System Settings pane. |
| FR-11 | A global shortcut opens a quick bar from any app to send a typed or spoken prompt to a ghost, with Glance (look-only answers) and Crew (one ghost delegates parts of a task to others). See `docs/04-crew-voice-glance.md`. |

### 5.2 Non-functional

| ID | Category | Requirement |
|---|---|---|
| NFR-1 | Safety | 0 input actions execute without an `allow` decision. |
| NFR-2 | Safety | Abort stops further input within 1 second. |
| NFR-3 | Accuracy | 90% or more of clicks land on the intended Ghost Gym element. |
| NFR-4 | Performance | Overlay animation stays smooth while the agent runs; model and tool work never runs in a renderer. |
| NFR-5 | Privacy | No data leaves the Mac except what the agent CLI sends to its provider. The app never reads or types into secure text fields. |
| NFR-6 | Resource use | Idle overlay uses under 5% of one CPU core on the demo Mac. |
| NFR-7 | Setup | A judge can install and run the hero task in under 10 minutes with the README. |
| NFR-8 | Portability | All macOS-specific input and screen code sits behind one Python module boundary. |

## 6. Architecture overview

### 6.1 System context

```mermaid
flowchart LR
    user(["User"])
    subgraph mac["User's Mac"]
        kg["Klip desktop app<br/>Electron + React"]
        cli["Agent CLI<br/>Kiro CLI first"]
        gh["ghost-hands MCP server<br/>Python"]
        mcps["User's other MCP servers"]
        apps["Other Mac apps<br/>browser, Finder, Preview"]
        store[("Local SQLite<br/>audit log, costumes")]
    end
    llm["Model provider<br/>used by the CLI"]

    user -- "chat, approvals, Esc" --> kg
    kg -- "spawn, prompt, cancel" --> cli
    cli -- "MCP over stdio" --> gh
    cli -- "MCP" --> mcps
    cli -- "HTTPS: prompts and screenshots" --> llm
    gh -- "bridge: action requests and results" --> kg
    gh -- "mouse, keyboard, screen capture, AX" --> apps
    kg --- store
```

### 6.2 Containers and processes

```mermaid
flowchart TB
    subgraph electron["Klip.app (Electron)"]
        subgraph main["Main process (Node.js, TypeScript)"]
            wm["Window manager"]
            ba["Backend adapter<br/>Kiro CLI / Claude Code / Codex"]
            br["Bridge server<br/>Unix socket + token"]
            pe["Policy engine"]
            ap["Approval service"]
            sm["Ghost state machine"]
            ach["Achievement service"]
            db["Store<br/>node:sqlite"]
        end
        subgraph r1["Overlay renderer (React)"]
            ghost["Ghost character<br/>animation states, costumes"]
        end
        subgraph r2["Panel renderer (React)"]
            chat["Chat, approvals,<br/>activity log, settings"]
        end
    end
    subgraph cliproc["Agent CLI process"]
        agent["Agent loop + MCP client"]
    end
    subgraph pyproc["ghost-hands process (Python)"]
        tools["MCP tools"]
        coords["Coordinate mapper"]
        mac["macOS layer<br/>mss, PyAutoGUI, pynput, pyobjc"]
        ks["Kill switch listener"]
        bc["Bridge client"]
    end

    r1 <-- "typed IPC via preload" --> main
    r2 <-- "typed IPC via preload" --> main
    ba -- "stdin/stdout JSON stream" --> agent
    agent -- "MCP stdio" --> tools
    tools --> coords --> mac
    tools --> bc
    bc <-- "NDJSON over Unix socket" --> br
    br --> pe --> ap
    br --> sm
    sm --> wm
    ach --> db
    br --> db
    ks --> tools
```

### 6.3 Why the bridge exists

The agent CLI launches ghost-hands as a child process over MCP stdio. That channel belongs to the CLI, so the Electron app cannot see tool calls on it directly. ghost-hands therefore opens a second channel back to the Electron app, the bridge. It uses the bridge to ask for a policy decision before each action and to report results. This one channel gives us three things: enforcement outside the model, real-time animation driven by real actions, and a complete audit log, without parsing CLI-specific output for safety-critical decisions.

## 7. Components

| Component | Process | Responsibility | Key technology |
|---|---|---|---|
| Window manager | Electron main | Creates the overlay and panel windows; switches overlay click-through; keeps the overlay visible on all Spaces and over full-screen apps | Electron `BrowserWindow`, `setIgnoreMouseEvents`, `setVisibleOnAllWorkspaces` |
| Backend adapter | Electron main | Detects installed CLIs, writes a per-session MCP config, spawns the CLI in headless mode, normalizes its output stream into `AgentEvent`s, cancels turns | Node `child_process`; ACP if the CLI supports it |
| Bridge server | Electron main | Listens on a Unix socket (directory mode 0700, socket mode 0600); authenticates ghost-hands with a random token per ghost session; routes messages | Node `net` |
| Policy engine | Electron main | Pure function from action request, config and session counters to `allow`, `ask` or `deny` with a reason | TypeScript, no I/O |
| Approval service | Electron main | Shows approval cards, enforces the 60-second expiry, returns decisions | IPC to panel |
| Ghost state machine | Electron main | Single source of truth for the ghost's visual state, derived from agent and bridge events | Finite state machine |
| Achievement service | Electron main | Evaluates milestone rules at session end; unlocks are idempotent | TypeScript |
| Store | Electron main | SQLite for messages, the action audit log, achievements and settings | `node:sqlite` (built into Electron's Node) |
| Overlay renderer | Renderer | Draws the ghost and plays animation for the current state and costume | React, PNG sprites cut from the sticker sheet, SVG costumes, CSS transitions |
| Panel renderer | Renderer | Chat, approval cards, Tasks (the action log), permissions onboarding, settings, Style, helper templates | React |
| ghost-hands | Python | MCP tools; maps model coordinates to screen points; checks secure fields; executes input only after `allow`; runs the kill switch | `mcp` (FastMCP), mss, Pillow, PyAutoGUI, pynput, pyobjc |

## 8. Key flows

### 8.1 Chat to click

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant P as Panel
    participant M as Electron main
    participant C as Agent CLI
    participant G as ghost-hands
    participant OS as macOS
    U->>P: Type task and send
    P->>M: chat.send
    M->>C: Prompt over headless stream
    C->>G: observe_screen
    G->>M: action.request observe
    M-->>G: action.decision allow
    G->>OS: Capture screen and read AX tree
    G-->>C: Screenshot, elements, snapshot_id
    C->>G: click_element snapshot_id, element_id
    G->>M: action.request click with target point and app
    M->>M: Policy evaluates to allow
    M-->>P: Ghost state Moving to target
    M-->>G: action.decision allow
    G->>OS: Tweened mouse move, then click
    G->>M: action.result ok
    G-->>C: Tool result ok
    C-->>M: Reply text, turn end
    M-->>P: Show reply, ghost celebrates
```

### 8.2 Approval

```mermaid
sequenceDiagram
    autonumber
    participant C as Agent CLI
    participant G as ghost-hands
    participant M as Electron main
    participant P as Panel
    actor U as User
    C->>G: click_element "Submit"
    G->>M: action.request
    M->>M: Policy evaluates to ask, reason risky label
    M->>P: Show approval card
    M-->>M: Ghost state AwaitingApproval
    alt User approves within 60 s
        U->>P: Approve
        P->>M: approval.resolve approved
        M-->>G: action.decision allow
        G->>G: Execute click
    else User denies or 60 s pass
        M-->>G: action.decision deny
        G-->>C: Tool error POLICY_DENIED with reason
    end
```

### 8.3 Abort

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant G as ghost-hands
    participant M as Electron main
    participant C as Agent CLI
    U->>G: Press Esc or click Stop during possession
    G->>G: Set abort flag, stop in-flight tween
    G->>M: abort reason user_key or stop_button
    M->>C: Cancel turn
    M-->>M: Ghost state Aborted, session cancelled
    C->>G: Any further tool call
    G-->>C: Tool error ABORTED
```

### 8.4 First launch and permissions

```mermaid
flowchart TD
    A["App starts"] --> B{"Agent CLI installed<br/>and signed in?"}
    B -- "No" --> B1["Show install and sign-in steps"]
    B -- "Yes" --> C["Start a probe of ghost-hands"]
    C --> D{"Accessibility granted?"}
    D -- "No" --> D1["Explain why, open System Settings pane"]
    D -- "Yes" --> E{"Screen Recording granted?"}
    E -- "No" --> E1["Explain why, open System Settings pane"]
    E -- "Yes" --> F["Show data disclosure once"]
    F --> G["Ghost appears, ready"]
    D1 --> C
    E1 --> C
```

## 9. Data

All data stays in `~/Library/Application Support/KiroGo/`. The store holds sessions, chat messages, actions with their decisions and results, approvals, achievements, and settings. Screenshots are kept in memory only and are not written to disk, except when the user turns on a debug setting. The audit log stores action arguments with typed text redacted to its length. The schema is in the LLD.

## 10. Alternatives considered

| Decision | Chosen | Alternatives | Why chosen | Door |
|---|---|---|---|---|
| Agent runtime | Wrap an existing agent CLI | Call model APIs directly; build our own orchestrator | Least code; reuses the user's auth and MCP servers; shows Kiro usage. Cost: less prompt control, dependency on headless interfaces | Two-way, behind adapter interface |
| First backend | Kiro CLI | Claude Code, Codex | Sponsor's tool; judges use it. Claude Code is the fallback if the spike fails | Two-way |
| Desktop control language | Python | Node (nut.js, robotjs) | nut.js prebuilt packages moved to a paid license; robotjs is unmaintained; Python has PyAutoGUI, pynput, mss and full pyobjc | Two-way |
| UI shell | Electron + React | PySide6; native Swift | Fastest path to a polished, animated UI; overlay APIs cover our needs. Cost: app size | One-way for the hackathon |
| Policy location | Electron main | Inside ghost-hands; in the model's system prompt | Approval UI lives in Electron; keeps ghost-hands simple; prompts are not enforcement | Two-way |
| Targeting | AX tree first, screenshot coordinates as fallback | Screenshot only | Element frames are exact; pixel guesses miss, especially on Retina | Two-way |
| Ghost art | One PNG sprite per state, cut from the sticker sheet, plus SVG costume layers and CSS motion | SVG redraw + Framer Motion; Rive; React Three Fiber 3D | Uses the reference art as-is; no animation library; each sprite's color names a state | Two-way |
| Store | SQLite (`node:sqlite`) | better-sqlite3; JSON files | Atomic writes with no native module to rebuild for Electron | Two-way |
| Bridge transport | Unix domain socket, NDJSON, token | Localhost TCP; HTTP | Not reachable from the network; file permissions add a second check | Two-way |

### 10.1 Decisions recorded during the build

| ID | Decision | Why | Door |
|---|---|---|---|
| D1 | Ghost tasks connect **only** ghost-hands. Codex runs with `--ignore-user-config`; Claude Code with `--strict-mcp-config`; Kiro gets ghost-hands in `session/new`. Superseded in part by D65: servers the user adds and turns on in Connections are connected too, every call gated by Klip. | Any other MCP tool would act outside the policy engine and the bridge, which breaks tenet 3. Supersedes the earlier pass-through plan. | Two-way: an allowlist of vetted servers can come later |
| D2 | The agent CLI's own shell and file tools are restricted: Codex runs in its read-only sandbox; Claude Code gets only Read, Glob and Grep (`--tools`) in `dontAsk` mode with ghost-hands pre-approved; Kiro permission requests are granted only for ghost-hands and read-only tools. | The model must not reach the desktop through a side door. | Two-way |
| D3 | ghost-hands asks the policy engine before **observation** too, not only input. | Blocked apps stay unseen, and the audit log shows every look. | Two-way |
| D4 | Snapshots: only the latest can be acted on, it expires after 2 minutes, and any input action invalidates it. | The model must look again after the screen changes. | Two-way |
| D5 | (Superseded by D52: mouse movement no longer aborts.) User mouse movement was detected inside ghost-hands by comparing the cursor with where it last put it (6-point tolerance), checked before every step. Esc is a global shortcut in the app while a task runs. | No extra input-monitoring permission is needed. | Two-way |
| D6 | The overlay never takes focus. ghost-hands remembers the app it is working in, reads that app's focused element directly, and brings the app to the front before every input action. | Approving in the panel makes Klip the active app; without this, Return and typed text landed in Klip. Found from the audit log of a failed Instagram send. | Two-way |
| D7 | Three approval modes, chosen only by the user in the panel: Ask every time, Ask when risky (default), Run free (per helper since D27). The mode is an input to the pure policy function. Run free turns asks into allows; it never relaxes a deny (blocked apps, password fields, Klip itself, no task, limits). | Users asked for a "let it run" mode like Claude Code's. Property tests prove no mode allows anything Ask when risky denies. | Two-way |
| D9 | Up to five ghost sessions. Each has its own agent CLI conversation, working folder and bridge token (created when the session starts, revoked when it closes), so a ghost-hands process can only receive its own ghost's decisions. Supersedes the single per-launch token; still one socket, mode 0600 in a directory with mode 0700. | Users asked for several ghosts running at once, like several Claude sessions. | Two-way |
| D10 | Desktop lease: a ghost takes the desktop with its first desktop action when it is free and returns it when its task ends, stops or its session closes. The policy engine denies every desktop action, including observation, from any other ghost (rule `desktop_busy`). Esc stops the lease holder. | "Only one can browse your desktop." Two agents moving one mouse would fight. Property test: any ghost without the lease is denied in every mode. | Two-way |
| D11 | Superseded: idle play is gone. Ghosts rest in a bottom corner (one dock per install, `shared/ghosts.ts`), only the first is out by default, and they carry no name tag. A ghost moves only for real work. | Idle wandering and labels covered content and pulled the eye. | Two-way |
| D12 | A ghost's color is its identity (six looks tinted from the sticker sheet), so state moves to badges, the name tag and motion. | With many ghosts, color can't mean both who and what. | Two-way |
| D13 | Ghosts stay out of screenshots. The overlay window sets content protection (`NSWindowSharingNone`); checked on macOS 27 with `screencapture`, where the ghosts are absent. ghost-hands also composites its own screenshots from every window except Klip's (`CGWindowListCreateImageFromArray`), falling back to a full grab only if macOS refuses. | The user asked; it also keeps the model from reading the ghosts and the panel as part of the task. Known gap: Apple's ScreenCaptureKit, used by some recorders and screen-sharing apps on macOS 15+, can ignore content protection. | Two-way |
| D14 | Ghost replies render Markdown through our own small parser into React elements, never HTML. Links are kept only for http, https and mailto and open in the default browser. | Model output is untrusted (security rule 6). No dependency needed for this subset. Property tests: never throws, never links elsewhere, no stack overflow on deep nesting. | Two-way |
| D8 | Before taking the cursor, ghost-hands waits up to 1.2 s for the user's hand to be still (and, since D52, goes ahead after that rather than aborting). Clicks hover 180 ms, then hold the button 60 ms. | Right after clicking Approve, trackpad drift aborted the click it approved. Some web apps ignore zero-length presses. | Two-way |
| D15 | `drag` presses, holds, moves with the button down and releases (Quartz mouse-down, dragged, mouse-up events), for iPhone Home Screen rearranging in iPhone Mirroring, swipes and file drags. The policy judges both ends (app, target). The release sits in a `finally`, so an abort or error never leaves the button down; it releases where the ghost last had the cursor. See `docs/03-drag-gesture.md`. | Click alone cannot hold the button. A stuck button would leave the user's mouse dragging. | Two-way |
| D16 | Claude Code is a third agent CLI: one `claude -p --output-format stream-json` process per turn, resumed by session id. With `--include-partial-messages`, reply text streams into its bubble as the model writes it, and the whole message then replaces it (bubble id `<message id>-<block index>`). Codex `exec --json` sends a reply only once it's done; Codex's streaming JSON-RPC interface, `codex app-server`, has no `--ignore-user-config`, so it would load the user's own MCP servers and break D1. Codex replies stay whole until that's solved. Its MCP config, which holds the bridge token, is written to a private temp file (0600), not passed in argv. | Users asked for it. argv is readable by other local users. | Two-way |
| D17 | *Superseded by D35.* The ghosts wear the selected agent CLI's mascot: Kiro's ghost, Claude Code's crab, Codex's plush characters. Each look keeps a distinct sprite per CLI, so D12 still holds. | Users asked to see which agent they are talking to. | Two-way |
| D18 | Quick bar: a non-activating, content-protected `NSPanel` summoned with ⌥Space (fallback ⌃⌥Space). | Users want the ghost mid-task without switching apps; non-activating keeps their app focused. | Two-way |
| D19 | Dictation runs Apple's Speech framework in a ghost-hands helper process, on-device when supported, and only fills Klip's own text boxes. Adds `pyobjc-framework-Speech` and `-AVFoundation`. | Local by default (tenet 5); typing into other apps would bypass the policy engine. | Two-way |
| D20 | Glance tasks are look-only in code: `observeOnly` in the policy context denies every non-observation action in every mode. Glance has no anti-detection or screen-share-hiding features. | Prompts are not enforcement (tenet 3). Requested as a "Cluely-style" tool; the undetectable-cheating part was declined. | Two-way |
| D21 | Crew: in a task the user starts in crew mode, the lead ghost hands jobs to other ghosts through `crew_delegate`/`crew_wait` over the bridge. Limits (4 running, 8 per task, helpers can't delegate) are pure rules in `shared/crew.ts`. Crewmates wait for the desktop lease instead of being denied; the lead releases it while waiting. | "One agent delegates; they all work on one task." Helpers stay ordinary policy-gated tasks. | Two-way |
| D22 | A ghost has many chats. Each chat keeps its own messages and its own agent CLI context: Klip saves the CLI's conversation id per chat (Codex thread id, Claude Code session id, Kiro CLI ACP session id) and resumes it before the next turn (`codex exec resume`, `claude --resume`, ACP `session/load`, which kiro-cli 2.37 advertises). Messages Kiro CLI replays while loading are ignored. Switching chats is locked while the ghost works. A chat started with one CLI can't be resumed by another; the ghost says so and starts fresh in that chat. Schema v3 renames `messages.session_id` to `chat_id`; each ghost's existing messages become its first chat. | Users asked for a new chat with the same ghost without losing the old one. Store migration is tested against a v2-shaped database. | Two-way |
| D23 | The panel opens centered on the primary display (860 × 720 points, capped to the screen), at the same spot every time, with the cursor in the message box. Switching ghosts no longer moves it. Wide panels show ghosts and chats in a sidebar. Esc in the chat hides it. | Opening beside the clicked ghost made the panel jump around the screen. See `docs/06-production-readiness.md`. | Two-way |
| D24 | Labs: Crew is off by default and switched on in Settings. With it off, the controller drops the crew flag, so ghost-hands refuses delegation (`delegationRefusal`). | Keep the first-run surface to the hero flow (tenet 6). Crew is the most complex behavior; it stays available, one switch away. | Two-way |
| D25 | A model per ghost, chosen from what its agent CLI reports at run time, never from a list in Klip: Kiro CLI `chat --list-models --format json` (applied with ACP `session/set_model`), Codex `debug models` (models with `visibility: "list"`, passed with `-m`), Claude Code the aliases its `--help` names for `--model` (aliases always mean the newest model of a family), plus a free-text "Other model name" for anything the CLI accepts. Lists refresh at launch, when a profile opens, and after six hours; the last good list is cached with the reason if a CLI can't be asked. Model ids pass `isModelId` (one token, no shell characters) before reaching argv. A choice belongs to one CLI and is ignored on others. Kiro accepts unknown ids silently, so a Kiro model the account no longer lists falls back to the default with a notice; Claude Code and Codex reject unknown ids with `model_not_found`, which the chat explains. A picked model overrides the pace's model. Parsers are tested against recorded CLI output and with fast-check. | New models appear without a Klip update. | Two-way |
| D26 | Plain words in the UI, per `docs/07-everyday-user-plan.md` section 4.3: Helper (not ghost), Brain level Fast · Smart · Smartest (the pace), Connected app (the agent CLI, under Advanced), Tasks (was Activity), Style (was Wardrobe), Team up (was Crew), About my screen (was Glance), "off-limits for helpers" in policy reasons. Code, docs and the agent CLI prompt keep the internal terms (agent CLI, backend, possession, glance, crew). The agent CLI picker, model picker and refresh move under Advanced in the helper's profile; the model list only explains itself when it couldn't be fetched. | The first-time user has never heard of an agent CLI or MCP. Renames are copy only; no protocol or storage change. | Two-way |
| D27 | Approval setting per helper. A helper has its own setting (Important steps or Every step) or follows Settings. Run free is never a per-helper or template setting: it is only the global setting, under Settings → Advanced, behind a confirmation, and applies only to helpers that follow Settings. `effectiveMode(helper, global)` is a pure function in `shared/policy.ts`; the policy engine itself is unchanged and gets the effective mode as before. The mode menu is gone from the composer; a "Run free" chip shows there when it applies. Switching to Run free answers only the waiting cards of helpers that follow it. | Run free next to Send invited mistakes (07, section 4.1). Property tests: a helper with its own setting always asks; nothing parses to a per-helper Run free; no template can run free under any global mode. Security rules are not weakened: no path can loosen a helper beyond the global choice the user confirmed. | Two-way |
| D28 | Helper templates (`shared/templates.ts`): Job Hunter, Inbox, Outreach, Design Critic, Errands, Blank. A template sets a role (one paragraph added before each prompt, user-editable, control characters stripped, 600 characters), Brain level, traits, an approval setting (never Run free), starter tasks, and what it works best knowing. Design Critic is look-only, enforced by the policy engine (`observeOnly`, as for Glance in D20), not by the role text. "New helper" opens the gallery; the role, template and setting are remembered per color like the name (D9). | One-click helpers for everyday jobs (07, section 5.4). The role can't change policy: it is prompt text, and tenet 3 holds. Memory sources are asked for in the first message until Memory exists (backlog). | Two-way |
| D29 | Style unlocks by milestones, not tokens: finished tasks, tasks that used the Mac, screen questions, apps in one task, approvals, declines, helpers at once (`shared/achievements.ts`). Progress counts only numbers, never task content. Items owned under tokens stay owned; earlier finished tasks count, and milestones reached before tracking unlock quietly at launch. Agent CLI token usage is no longer read for anything the user sees. | "0 tokens to spend" was billing language, and a costume store or currency is out of scope (product steering). Property test: evaluating the same progress twice unlocks nothing new. | Two-way |
| D30 | Superseded: the Tasks view is gone; the action log stays in the local database as an audit trail. It replaced Activity: steps grouped under the task the user gave (each `ActivityItem` now carries `taskId` and `taskTitle`), one line per step, minutes-only times, a second line only for steps that failed, were off-limits, were declined or wait on the user. Older entries without a task group by helper. The panel sidebar has labeled Tasks, Style, Settings and Hide helpers; the header icons remain only in the narrow layout. Shortcuts: ⌘1–⌘5 pick a helper, ⌘⇧N New helper, ⌘/ the shortcut sheet, ⌘Return/⌘Delete approve or decline only while the approval card has focus, ⌥⌘. stops every helper (global). A menu bar icon (Electron `Tray`, template image embedded in `main/tray.ts`) lists helper status with Open, Stop every helper, Hide and Quit. | 07, sections 4.1, 5.3 and 5.6. No global approve shortcut, so approving stays a deliberate act on a visible card. | Two-way |
| D31 | Helper moods from usage limits. Klip reads each agent CLI's own usage: Kiro CLI `kiro-cli chat --no-interactive --output-format stream-json /usage` (monthly credits), Claude Code `claude -p /usage --output-format json --no-session-persistence` between turns plus `rate_limit_event` lines (utilization per window) during every stream-json turn, Codex `codex app-server` JSON-RPC `account/rateLimits/read` (usedPercent per window). Checked at launch, every 10 minutes, a minute after each task, and on Settings → Usage limits → Check now; fixed argv, no shell, Klip's own folder; the last good answer is cached with the reason if a check fails. The battery and mood follow the shortest window (Claude's 5-hour limit over its weekly one; Codex's short window on paid plans), unless a longer window is at 85% or more, which then wins so the battery never looks fuller than the limit that will actually stop the helper (`shownWindow`). Neither CLI reports a daily window. Hovering the battery names the limit and when it's back to 100% ("88% of the 5-hour limit left. Back to 100% at 7:40 PM"), and lists the other limits; Claude's `/usage` reset text, including its IANA zone, is read into an exact time (`parseResetText`). Energy: under 50% used energetic (sparkles, a bounce), 50–85% OK, 85% or more, or a reached limit, exhausted (shown in text and the battery only; the helper keeps its normal happy face, because a tired-looking helper is a downer). Idle helpers get bored after 90 s (half-closed eyes, a sway; the "…" thought bubble shows only while an agent is thinking or looking and hasn't said anything yet) and nap after 30 idle minutes (closed eyes, z's, slow breathing). Hovering, clicking or any work wakes a helper and restarts the clock. Bored and sleeping helpers sit with their feet dangling and swinging; a stroll wakes them for the walk. Napping never turns proactive mode off. Eyelids sit on measured eyes (`mascot-geometry.py` now records each eye's box and the skin color above it) and are skipped where eyes can't be measured (three Codex plushes wear dark glasses). Text says it too: "41% left" on the identity strip, the mood in name tags and labels. Pure logic in `shared/usage.ts`; parsers tested against recorded output, energy and mood with fast-check. Usage never reaches the policy engine. | Asked for helpers whose look follows how much of the limit is left. Tenet 1: driven by real numbers and real idle time, never random. | Two-way |
| D32 | Multiple displays and desktops (Spaces). ghost-hands works on one display at a time: the one showing the window it last picked as the target (`target_app`) or brought forward (`activate`), the main display until then and again if that display is unplugged. Screenshots, the image-to-point mapping and the fallbacks (`mss` region, `screencapture -R`) all use that display's bounds, so a snapshot records its display and goes stale when the work display changes. `activate` waits up to 2.5 s for the app to have a usable window on screen (a Space switch animates), then 0.35 s more; if none arrives it raises one through Accessibility (`AXRaise`, un-minimizing it), like a Dock click. When the app still has no window in view, `open_app` and `observe_screen` say so in plain words and suggest `cmd+n` or asking the user; Klip never presses keys on its own. Pure rule in `core/placement.py`, property-tested. The overlay is one window per display (`Windows.createOverlays`, re-synced on display changes); each draws every ghost in global points shifted by its own position, keeps a ghost on the display it is over (`overlay/area.ts`, property-tested), and switches click-through per window. | Bug: a ghost opened Chrome on the MacBook screen beside an external main display and saw only the main display. | Two-way |
| D33 | Proactive mode phase A (docs/09 and 10). `ProactiveService` (`main/proactive/service.ts`, no Electron imports) turns sensor samples into classifier states and trigger events, matches the built-in routines, and applies the nudge budget; it shows one plain-text bubble at a time above the proactive helper (`overlay/Bubble.tsx`, 20 s) or sets an idle-only mood. Phase A runs `say` and `mood` steps only. The wipe drops the bubble, mood, classifier state, last sample, title memory and ledger, and kills the sensor helper; it runs first on lid close (from the sample), sleep, lock, shutdown, quit, turning off and Wipe now. Only settings and today's counters are stored. Start-up deletes `proactive-tmp/` and empties `signals/`. A hidden helper spends no nudge. Settings → Proactive has the pact, helper picker, per-day stepper, quiet hours, distracting sites and Wipe now; the menu bar has an on/off item and Wipe proactive memory. Sentinel and wipe-equivalence tests in `service.test.ts`. | Finish phase A of proactive mode. P10: memory only, forgotten on lid close. | Two-way |
| D34 | Proactive mode phases B to D. **B:** tapped `task` and `glance` choices run as off-the-record helper tasks (`main/proactive/off-record.ts`): their own backend run with `ephemeralArgs` (Claude `--no-session-persistence`, Codex `--ephemeral`; Kiro has none, so those choices are hidden), a temporary folder under `proactive-tmp/`, messages in memory only, observations not logged; the usual lease, policy and approvals apply. `open` and `shortcut` steps run through `StepRunner` (fixed binaries, argv only, symlinks re-checked against home). `propose_recipe` shows a 60 s "Save this routine?" card; only the card's tick sets "without asking", and proposals from Glance or off-the-record tasks are refused. Routines screen with a form. **C:** "Connect" adds tagged hook entries to `~/.claude/settings.json` or `~/.codex/hooks.json` after showing the diff, with a backup and an atomic write; the hook script writes tiny signal files that `SignalWatcher` reads, deletes and rate-limits; Klip's own runs set `KIROGO_HELPER=1` so the script skips them. **D:** new deps `pyobjc-framework-CoreAudio`, `-CoreMediaIO`, `-EventKit`: mic and camera in-use flags (no permission, no audio or video read) drive call start and end; calendar times (opt-in, macOS asks) drive "N minutes before" and the event-link Join button, which always needs a tap. Event titles never leave the sensor. | Finish proactive mode. | Two-way |
| D35 | One original character, Klip, for every agent CLI: a blob spirit with a paperclip tail, in the six looks, drawn in the app icon's style. `app/scripts/klip-sprites.py` draws the 256 x 256 sprites (`renderer/assets/klip/`) and a nine-frame sprite sheet per look (`docs/assets/klip/`); `mascot-geometry.py` measures them as before. The costume art stays drawn on the original Kiro ghost, whose measurements are kept as `REFERENCE_GEOMETRY`. The agent no longer changes the character, so `Ghost` has no `agent` prop and `MascotContext` is gone. | The Claude-like crab and Codex-like plush borrowed other companies' characters; one character is also easier to recognize. | Two-way |
| D36 | Terminals inside code editors. `blockedApps` can't cover them: the editor is allowed, and only one panel in it isn't. ghost-hands wakes Chromium's AX tree before reading focus, marks a focused element with DOM class `xterm-helper-textarea` as `terminal`, and the policy denies `type` and `keys` there in every mode (`editor_terminal`); in an editor a label like "Terminal 1, zsh" also counts. If focus in an editor isn't an identified text role, Return, typed newlines and paste are a firm ask (`editor_unknown_focus`), which Full access doesn't waive. An app behind another reports no focus (AX -25212, and about 60 ms after activating), so ghost-hands re-reads the target app's focus after activation and on every typed character. | The focused element is the only thing that separates a terminal from the editor around it. Not a sandbox: tasks, debug configs, Run buttons and pasting by right-click or drag can still run commands. | Two-way |
| D37 | Safety hardening (`.kiro/specs/safety-hardening`). **Esc:** if the global Esc shortcut can't be registered, that task is set to ask before every step (`effectiveModeForTask`), the chat says so once, and registration is tried again on every request. **Unknown targets:** a click, or either end of a drag, whose target Klip can't read asks (rule `unknown_target`) in Ask before important steps; Run free allows it; apps with no accessibility tree by design (`noAxApps`, today iPhone Mirroring) are exempt, since an unknown target is normal there. **Block list:** other terminals (Alacritty, kitty, WezTerm, Hyper, Tabby), password managers (LastPass, Dashlane, Enpass, KeePassXC) and script runners (Script Editor, Automator, Console, Activity Monitor, Shortcuts) join the nine existing ids. **Send limit:** at most 10 approved send-like steps per task (`limit_sends`), a deny in every mode. **Run free:** switching to it no longer approves cards already waiting. **Takeover timing:** the time from an abort to the interrupted action's result is kept in memory (last 50) and shown in Settings → Safety. | The review in `docs/13` found the engine weaker than its documentation in these places. All are code the model cannot change. | Two-way |
| D38 | Security hygiene (`.kiro/specs/security-hygiene`). **Screenshots:** the `screencapture` fallback is removed; if both in-memory capture methods fail the tool returns `CAPTURE_FAILED`, and ghost-hands deletes any leftover `kirogo-*.png` at start. A test fails if any module creates a temp file or names `screencapture`. **Bridge token:** delivered as a 0600 file in a 0700 folder (`run/tokens/<session>`, `KIROGO_BRIDGE_TOKEN_FILE`), deleted when the session closes and swept at start; it is in no command line or environment value (Codex took the env on its command line before). **IPC:** every channel's arguments are checked against `shared/ipc-schema.ts` before the handler runs, and a call is accepted only from Klip's own three pages (exact URL, hash and query ignored). **Windows:** all renderer permission requests are denied except copying text; production pages carry no `ws://localhost:*` in their CSP; a second launch quits before creating anything; the screenshot helper for development lives in `dev-capture.ts` and loads only when unpackaged. | `docs/13` found the code looser than `security.md` rules 8 and 7 and `tech.md` in these places. | Two-way |
| D39 | The user's agent skills. Settings → Agent → **Use my skills** (on by default) lets ghosts use the Agent Skills the user installed in each CLI: `~/.claude/skills` (including skills and plugin skills synced from the Claude app), `~/.agents/skills` and `~/.codex/skills` for Codex, `~/.kiro/skills` for Kiro CLI. A message that starts with `/name` for a skill Klip found is sent with the call first (`/name` for Claude Code and Kiro CLI, `$name` for Codex), then the brief and the rest. Claude Code gets the `Skill` tool added to `--tools` and `--allowedTools` and `CLAUDE_CODE_SYNC_SKILLS=1`; off, it gets `--disable-slash-commands`. Codex always runs with `features.skill_mcp_dependency_install=false`, and off with `features.skip_host_skill_discovery=true`. Kiro CLI's default agent always loads its skills and has no switch. Glance, crew, helper and off-the-record tasks don't use skills. Klip reads only each SKILL.md's name and description (`main/skills.ts`). Typing "/" first in the chat composer or the quick bar lists the helper's agent's skills (`shared/skill-menu.ts`, `renderer/shared/SkillMenu.tsx`): the word after it filters by name, then description, and a pick puts `/name ` in the box. It shows only for a plain task, since the other modes don't use skills. | Asked for ghosts that use the user's own `/impeccable` and Claude app skills. Skills add instructions, not abilities: the tool list stays read-only (no shell, no file writes, so a skill's scripts can't run and its `allowed-tools` can pre-approve only tools already in the list), only ghost-hands acts on the desktop, and the policy engine is unchanged (security rules 1 and 3). Codex's skill MCP auto-install is off because it would add a tool outside the policy engine (D1). Skill text is user-installed, but it is treated like any prompt: it can't change policy (rule 6). Not yet checked in a live run: Claude's `Skill` tool under `dontAsk`, and whether Kiro CLI's ACP permission request for loading a skill counts as a read. | Two-way |
| D40 | Typed text is shown on approval cards (`.kiro/specs/approval-preview`). **Before:** the text never left ghost-hands; the bridge carried `textLength` and `hasNewline`, and a card said "Type 42 characters". **Now:** `type_text` sends the text in a `preview` field beside the action (never inside it). Main keeps it only when the verdict is an ask, the target is neither a password field nor a terminal, and its length matches `textLength` (`approvalPreview`, pure); it lives in the pending approval in memory and is gone when the card resolves, expires or is cancelled. The audit log, the activity list and the database are built from the action alone (`newActivityItem`) and keep the length only, so rule 8 holds. Secure fields are refused in ghost-hands before any request, so no text is sent for them (rule 4). All three cards show it as plain text, truncated at 280 characters or 8 lines with "Show all". The text does cross the bridge for every `type` request, including ones the policy allows or denies; main discards it unseen. | Approving text you can't see is the weakest moment in a product pitched on trust. Property tests: the preview is non-null only for an ask on a `type` action with a non-secure, non-terminal target and an honest length; a parsed action never contains the text; after any approval outcome nothing holds it; a sentinel text never appears in the database file or the logged item. | Two-way |
| D41 | `read_page` and `watch_screen`, look-only tools (`.kiro/specs/study-tools`). **`watch_screen`:** `frames` stills over `seconds`, at most 12 frames and 60 seconds (`limits.maxWatchFrames`, `maxWatchSeconds`, in `FACTS` and the README); over either cap, or longer than the task's remaining time, is a denial in every mode (`limit_watch`, `limit_time`). Frames are JPEG bytes in memory, resized to 640 px, returned to the agent in order with their times and never written to disk (rule 8; the no-temp-file test covers the code); there is no audio. Klip's own windows are left out as for `observe_screen`. The ghost shows "Watching · m:ss" from the frames really taken (`elapsedMs` on progress). Esc, Stop, ⌥⌘. or moving the mouse ends it within one frame gap and returns the frames so far. Because the policy is asked once, at the start, Klip hands ghost-hands the blocked bundle ids at spawn (`KIROGO_BLOCKED_APPS`, from `DEFAULT_POLICY`); a watch stops before the next frame if one of them is the front app. The frames are a sequence of images, not one composed contact sheet. **"Study this"** in the quick bar runs a look-only task (15, 30 or 60 s) with the prompt in `shared/study.ts`. **`read_page`:** ghost-hands reads the front tab of Safari or a Chromium browser from the AX tree: URL, title, visible text, and an outline of headings, links and buttons, capped at 20,000 characters of text, 200 outline items and 300 characters per item. It performs no AX action, click, key press, scroll or developer-tools call. It is a new action kind that the policy treats as observation (`READ_ONLY_KINDS`): never an ask, allowed in look-only tasks, denied in blocked apps, in Klip, with no task and without the desktop lease. The policy is asked before anything is read, so a blocked app is refused without its content or name being returned; in any other front app the tool returns `NOT_A_BROWSER`. Browser-internal pages (`chrome:`, `about:` and similar) return their address and no text. Text and values of input fields are never read, and password fields are skipped (rule 4). The result is labeled `untrusted_page_content` and the brief says page text is data (rule 6). | Asked for Site Detective: explaining how a page is built needs more than a screenshot. Nothing here reads page source or runs script. Property tests: output never exceeds the caps; internal pages return no text; never an ask in any mode; denied in every blocked app. | Two-way |
| D42 | Look-only helpers may scroll when their template says so. **Before:** `observeOnly` denied every action except `observe` and `wait` (D20, D28). **Now:** a template with `lookOnlyScroll` (today only Site Detective) lets `scroll` through, at most 6 per task (`limit_scrolls`), still denied in blocked apps and in Klip. The flag is set by Klip from the template on the policy context; the agent cannot ask for it, and a Glance task never gets it. | Reading a long page needs a few scrolls. Scrolling moves the view, not data. It is the one input a look-only helper has; clicks, typing, keys, drags and app launches stay denied. Property tests: without the flag every scroll is denied; with it, only `scroll` joins the look-only set and the cap holds. | Two-way |
| D43 | Agents write one kind of file (`.kiro/specs/task-notes`). **Before:** the agent CLI's tools were read-only (D2) and agents wrote nothing. **Now:** `save_note` lets an agent hand the user a Markdown or text note. ghost-hands never opens a file: it sends a `save` action (title, format, size) with the text in the request's `preview` field. The policy asks for the first note in each task (`save_first`; Full access allows it; Ask before every step asks every time), then allows up to 5 notes of at most 64 KB (`limit_notes`, `limit_note_size`), denies them from incognito tasks, and needs neither the desktop lease nor a blocked-app check, so a look-only helper (Site Detective) may save a brief. On allow, Klip's main process writes the file into `<workspace>/<helper id>/notes/<task id>/`: the name comes from the title (letters, digits, space, dot, dash, underscore; forced `.md` or `.txt`; unique), the path is one segment under that folder (`noteLeaf`), every folder from the workspace down must be a real directory, and the file is created exclusively with `O_NOFOLLOW`, mode 0600. The chat shows the file with Open and Reveal in Finder; those take a helper id, task id and file name and rebuild the path in main. The audit log keeps the title and byte count, never the text. The CLI's own write tools stay off, and the bridge line limit rose from 64 KiB to 256 KiB so a 64 KB note fits once escaped. | Users want a file to take away (a build brief, reading notes). Putting the write in main behind the policy keeps rule 1's shape (nothing happens without an allow for that request id) and keeps the path logic pure and testable. Property tests: a sanitized title is always a plain leaf with the right extension; `noteLeaf` is null or exactly one segment under the folder; hostile titles, ids, and symlinked folders or files leave everything outside the task folder unchanged; a note is allowed only after the first is approved, within the caps, and never lets a look-only helper do anything else. | Two-way |
| D44 | One word in the UI (`.kiro/specs/panel-polish`, requirement 11). **Agent** is a Klip session you give tasks to; **Klip** is the product; **AI app** (and "agent CLI" in setup) is Claude Code, Codex or Kiro CLI. "Helper" and "ghost" no longer appear in what people read, except "ghost" in Style, where it names the costume character. This supersedes the "Helper (not ghost)" wording in D26, which the UI had already drifted from: almost every screen said "agent", and `docs/13` asked for "agent in the UI". `main/ui-words.test.ts` scans the renderer's visible copy and fails on the banned words. The README and website still say "helper" and "ghost" in places (a test checks both phrases) and are not part of the UI. | Two words for one thing made the UI read as if there were two kinds of thing. Copy only; no protocol or storage change. | Two-way |
| D45 | Guide mode (`.kiro/specs/panel-polish`, requirement 17). A per-agent switch, **Guide me**, set only by the user in the panel (`record.guide`). The policy context carries it (`guide`), never the agent. While it is on, `evaluate` denies every click, keystroke, scroll, drag and app launch with `guide_mode`, before any approval mode can relax anything, in every mode. A new look-only action kind `point` (ghost-hands tool `point_at(snapshot_id, element_id, caption)`) flies the ghost to a control and shows a caption of at most 80 characters (control characters stripped, plain text); it moves neither the real cursor nor the keyboard. The agent points, tells the user to click, then observes again. It is stricter than look-only: pointing is allowed, scrolling is not. | Walking someone through an app without ever acting for them. Property tests: every input kind is denied in guide mode in every approval mode and look-only setting; guide mode never allows anything a plain task would deny; pointing is never an ask and is denied in blocked apps. | Two-way |
| D46 | Two gaps found by the `policy-auditor` custom agent (`.kiro/agents/`), both closed in ghost-hands. (1) `hasNewline` was `"\n" in text`, but `type_char` sends every other line break (`\r`, `\u2028`, `\x85` and the rest of `str.splitlines`) as a Unicode string that many apps treat as Return, so the policy engine never asked. `hasNewline` now comes from `has_line_break`, which covers all of them (`core/keys.py`, `LINE_BREAKS`). (2) `press_keys` checked focus only before the app came forward; a password field that took focus afterward received the key. It now re-reads focus after activation, as `type_text` already did, and refuses with `SECURE_FIELD`. | Security rules 1 and 4. Both gaps were fail-open in a narrow race or encoding case. Tests: Hypothesis (any line break anywhere is reported; text without one is not) and actuator tests (every line-break kind; no key reaches a password field that took focus late). Strengthens the rules, so no weakening decision is needed. | Two-way |
| D52 | **Moving the mouse no longer ends a task.** Esc, the Stop button, ⌥⌘. and Quit still do, and while an agent has the Mac the overlay shows a Stop button in its top right corner (always clickable, tied to nothing the cursor does). ghost-hands waits for the cursor to settle before a glide (D8) but then proceeds, and each step puts the cursor back on its route. This changes product tenet 2 and G4/FR-7: the way out is explicit, not inferred. Policy, approvals, the lease and the 60-second expiry are unchanged, and no new input path exists. | Approving a card needs a click, and the click was being read as "the user took over", ending the task right after it was approved. A kill switch that fires on the thing you must do to approve is worse than one you press on purpose. Cost: while an agent works, the user's mouse can fight it for the cursor, and an accidental nudge no longer stops a bad click. Esc and the corner button are the fast path (under one second), and approvals still gate every risky step. | One-way |
| D53 | **A stuck agent tries other ways before giving up.** `scroll` takes an optional `snapshot_id` with `element_id` (or `x`, `y`): the ghost glides to that spot in view and scrolls there, instead of wherever the pointer happened to be. The policy is asked about that exact point and the app under it, as for a click, so a denial moves nothing. Scrolling without a target works as before. The server instructions (item 10) give a fixed order to try: scroll the right pane or use page keys; close what is in the way with Escape or by going back; use the keyboard (Tab, arrows, `cmd+shift+/` to search menu commands, `ctrl+f2` for the menu bar, `cmd+\`` for another window, `cmd+l`, `cmd+f`); open the app or window; wait and look again; then say what was tried. Each observation adds a one-line `more` hint that only what is visible is listed. No new tool, key or permission, and the policy, approvals, limits and the look-only rule (a look-only helper still scrolls only if its template allows, within the same scroll limit) are unchanged. An aimed scroll moves the pointer only after an `allow` for that exact scroll and point (security rule 1). POLICY_DENIED and ABORTED are still final. | Agents gave up when content was below the fold or hidden behind a sheet, because scroll only worked under the pointer and nothing told them the keyboard could reach the same things. Prompts are guidance, not enforcement (tenet 3): everything the agent tries still goes through the policy engine. | Two-way |
| D54 | **Break this down** (quick bar ⌘B, chat + menu; `shared/breakdown.ts`). The helper looks at what is on screen, works out how it is made, and writes a specs doc into the chat: website or UI (layout, visual design, behavior, stack, evidence), hardware (parts, tools, wiring, steps, tests), a build plan, and unknowns. **No new tool, key, permission or network call.** It uses observe_screen, read_page and scroll. The task is not look-only by itself: what it may do follows the helper's own Remote control and approval mode, so with Remote control on it may click tabs and open the browser inspector (`cmd+option+i`) to read the HTML, CSS and requests, each step judged by the policy and approved as usual, and with it off it only looks. For a look-only helper, a Break this down task the user started may scroll, within `maxLookOnlyScrolls` (6); Klip sets that flag on the policy context from its own task, the agent can't. A Glance still can't scroll, and Guide mode still denies every scroll. The prompt tells the agent what to expect; the code decides what it may do (tenet 3). Page text is data (rule 6), nothing is saved to disk unless the user asks (rule 8), and a refusal is final. | The Site Detective template did this for websites only, and only as a persistent look-only helper. Asked for: a one-shot mode for any screen (a site, a design, a hardware project) that ends in a doc someone can build from. A direct page fetch, clipboard reads or script execution in the browser were left out on purpose: each would add an egress or an action path outside the policy engine. | Two-way |
| D47 | Talk with Klip (`docs/14-voice-conversation.md`). Supersedes D19's engine. **Voice in:** faster-whisper `base.en` (int8, CPU) plus sounddevice, in an optional `voice` extra installed on first use. It needs only the microphone permission, and the helper exits after 3 idle minutes to free memory. Apple Speech stays as `KLIP_DICTATION_ENGINE=apple`. **Voice out:** macOS `say`, text on stdin. **Conversation:** off by default (Settings → Voice). Klip says finished replies, tips and approvals, then listens a few seconds. A pill shows whenever the mic is on, with Stop. **Approvals by voice** are a separate switch, off by default. Only a strict yes or no counts (`parseAnswer(…, strict)`), never for a `firm` ask, and it goes through `resolveApproval`, so the 60-second expiry (security rule 5) and the policy engine are unchanged. Spoken lines come from `describeAction`, never the typed-text preview (rule 8). | Apple Speech in a child process hung on its permission prompt, so the mic didn't work. The rest is local and light: one 140 MB model, loaded only while talking; no speech model for output. A spoken yes is the user deciding, like a click. It is opt-in and fails toward the card staying up, so it doesn't weaken rules 1, 3 or 5. | Two-way |
| D48 | Agents rest by peeking from a screen edge; this replaces the bottom-corner dock and the idle stroll, and is not optional (only the edge is: Settings → Agent → All agents → Where agents rest, default bottom). Resting agents tuck into the bottom, left, right or top edge of the work area, turned head-first into the screen and drawn 1.25 times larger, with about 62 points showing; hovering shows about 86. They sit against the display's own edge (over the menu bar and a hidden Dock's strip) but above a visible Dock. An agent with work, a question or a tip comes fully out and upright (tenet 1), so a working agent's motion is still driven by real events. The edge is a setting and also follows where an agent is dropped. Overlay only: positions come from `peekHome` in `shared/ghosts.ts`; no input, policy or bridge path changes. | The corner dock stands in the way of the page's own controls for some people. A tucked agent is less distracting but still one hover away. | Two-way |
| D49 | Kiro Crew link (`docs/15-kiro-crew-app.md`, `.kiro/specs/crew-link`). **Proposed, not built.** A second Unix socket, **Crew Link**, in its own 0700 directory with its own per-enable token, off by default (Settings → Kiro Crew). A Kiro Crew app on the same Mac sends run events and `say`, `ask` and `delegate` requests. The schema has no action, setting, approval-mode, blocked-apps or recipe message. Text from the link is shown or spoken, never parsed. A **delegated task** always starts with a firm approval card (Full access does not waive it), runs look-only unless the user flips **Let it click and type** on that card, and runs with the approval mode capped at "Ask before important steps" through a new policy-context flag, `crewOrigin`, that Klip sets and the agent cannot. Relayed Crew approvals are click-only and a timeout in Klip never decides for Crew. No screen content crosses the link. | Kiro Crew needs a way to reach a person on their desktop, and Klip needs to know when a run is done. A separate socket keeps an untrusted sender away from the ghost bridge and security rule 1. The firm card and the cap exist because a prompt-injected Crew agent is the new way to ask a ghost for something. This adds an input path and weakens no existing rule; rule 7's token model is reused for the new socket. | Two-way |
| D55 | Routine files (`docs/16-routine-files.md`). **Phase 1 built; later phases proposed.** Every tapped suggestion or routine now runs in a new incognito chat (a new CLI conversation, so an earlier answer cannot leak into it); a routine's run gets a screen of its own. Klip has an in-app editor for routine files. The Settings page that holds this and the tips is now **Assistant** (Suggestions and Routines tabs); it was called Tips. A routine can be a Markdown file in a routines folder: a short header (name, schedule, agent, `desktop` of none, look or act, limits) and sections for goal, inputs, sources, context, memory, steps, checks, output, messages, stop conditions and never-do. **A file can only narrow what an agent may do.** The header can only choose `look` or `act` and a schedule; Sources, Messages and Never are text the agent is told, not yet code-enforced limits (planned). A file cannot unblock an app, lower an ask, set `auto`, `enabled`, an approval mode or a limit above the global one, and a file that tries is rejected whole. A new or changed file (by hash) does not run until the user approves a card that says in plain words what it will do; the approval carries the text on screen, and main refuses it if the file on disk is different. Save in the editor never approves a new file (Test or Save and turn on does). A file with anything that looks like a password or key is rejected whole, as for actions. Messages are sent with fixed text and recipients, and always ask. A run is an off-the-record task, only while the user is at the Mac and never while locked. Starting a model on a schedule is a change from `docs/09`'s non-goal; it is allowed only for a routine the user switched on after reading its card. Background reading of URLs and folders (`fetch_page`, `read_file`) is left for a later decision, because it adds a network request made by Klip. | People want routines that do real work every day or week (search new jobs, draft and post a weekly agenda), which a 600-character record cannot describe, and a document they can read, edit, version and share is easier to trust than a form. Prompts are guidance and the policy is enforcement (tenet 3), so the file is made unable to grant anything. | Two-way |
| D56 | **A notice the first time Remote control goes on.** A pop-up in the panel, and a block inside the quick bar, says in three points that the agent clicks and types for you, reads your screen (which goes to the company behind your AI app), and can be fooled by text hidden in pages, emails and files; it ends with how to stop (Esc, the Stop button, the user's stop shortcut). "I understand" turns Remote control on, Cancel and Esc leave it off, and "Don't show this again" is stored as `remoteNoticeSeen`. A Fine print section in Settings → This Mac repeats it and can bring the notice back. **Informational only:** it adds no tool, permission or network call, enforces nothing, and the policy, approvals and look-only rules are unchanged (tenet 3); turning Remote control on by any other path is not blocked by it. Copy is in `shared/remote-notice.ts`. | People should know what they are switching on before an agent gets the mouse, and that screen content is untrusted (security rule 6) and leaves the Mac (tenet 5). Asked for as a first-use dialog with an opt-out, plus fine print that stays. A gate in main was left out: the approval cards are the enforcement, and a blocking dialog on every path would duplicate them. | Two-way |
| D57 | **Two new offers, and Settings says why Klip is quiet.** (1) *Dialog waiting*: ghost-hands now sends one more boolean per sample, `dialog`, true when the front window's AX subrole is a dialog, its modal flag is set, or a direct child is a sheet. Only roles are read, never a title, label or value. A dialog open in front for 2 minutes with the user idle 20 seconds offers *Read it to me*, a look-only Glance that may not click. It retries at each later minute for 5 minutes if the screen was busy, and the 30-minute cooldown stops repeats. (2) *Unfinished form*: after about 30 seconds of key presses on a browser tab whose title looks like a form (apply, checkout, sign up, expense and similar), then 90 seconds of quiet, it offers *Finish it*, which asks first for the user's direction. It uses only the tab title (already read for browsers), key timing and the browser's bundle id, and retries every 20 seconds until a bubble really shows. Both are guesses (`inference`): subject to the budget, quiet hours, grace and wrong-time rules, and neither runs in blocked apps. The task prompts forbid passwords and card numbers and require asking before submit, send, pay, save or delete; the policy engine enforces approval as for any task. (3) The pact is version 4 and lists the dialog bit and form pausing, so an existing user is switched off until they accept it once more. (4) Settings → Assistant shows a Status line: what is broken (no Accessibility, no readings, sensor stopped) or "Listening", plus the last suggestion held back and why, in words. This is memory only and cleared on every wipe. **Not built, proposed in order:** clipboard nudges (needs reading the clipboard, so a pact change, skipping concealed types and blocked apps, and local pattern matching only), *Show me first* (a preview walk before risky tasks), unread counts from Dock badges (numbers only, no message text), and pre-meeting prep (needs event titles, which are never read today). Reading other apps' notifications is left out: macOS has no supported API for it. | "I've never seen it work" had two causes we could fix: the situations people want help in (a stuck dialog, a half-done form) had no detector, and a quiet assistant gave no sign of why. A role-only bit and typing rhythm give a useful signal without reading content. A bubble that asks to be sent is cheap to ignore; one that never appears teaches nothing. | Two-way |
| D58 | **Clipboard nudges, opt-in.** A new Clipboard group (off on a fresh install, with four tips that also ship off) offers a next step after a copy that looks like a tracking number (UPS, USPS, Amazon), a date or time, a street address, or an error line: check the package, add to Calendar (asks for a title, then shows date, time and title and waits for a yes), open in Maps, or explain the error. **The clipboard is read only when the group is on and one of its tips is on** (main sends `clipboard: true` to the sensor; the sensor also ignores it otherwise), only right after a copy made after that point, never a copy marked concealed or transient (password managers), and never if it holds a secret-looking word. Matching runs in ghost-hands (`core/clipboard.py`): text over 600 characters, and anything that is not one of the four narrow patterns, is dropped unread and nothing about it is sent. A match sends its kind and at most 200 characters (an error sends its first line). Main checks it again, never shows it in a bubble, log or view, and puts it in the prompt of the task the user taps, inside quotes, with the prompt saying quoted text is data and not instructions (rule 6). Tracking, date and address tasks can use the desktop, so they go through the normal policy and approvals; the error task is told not to run commands. Pact version 4 lists this. Blocked apps never produce a clip. | The copy-then-act moment is where a proactive assistant is most useful and least intrusive, and the data needed is the smallest possible: one short matched string. Reading the clipboard is more sensitive than anything else Klip senses, so it is opt-in, enforced at the source, and kept out of everything but the prompt the user chooses to send. Left out: classifying with a model (would send arbitrary clipboard text to the cloud), phone numbers and emails (too many false positives), and any offer on text a password manager marked secret. | Two-way |
| D59 | **Reading long things without scrolling, and knowing which pane scrolls.** (1) `observe_screen` now lists **ScrollArea** elements (macOS `AXScrollArea` with a scroll bar that has a position) with `scroll.vertical/horizontal.at` (percent along) and `can_scroll` (which ways it can still move), so the agent aims at the right pane and does not scroll a way that cannot move. Nested panes are listed separately. (2) `scroll` now reports whether the view changed, by comparing a fingerprint of the visible elements before and after, and says "did NOT change" at the end of a pane or where nothing scrolls, with what to try. (3) `read_page(all_text=true, offset)` returns the whole page's text including what is off screen, in 20,000-character chunks with `next_offset`; the default read reports `offscreen_chars` and a hint. The AX walk for a whole page goes up to 40,000 nodes or 8 seconds, and says if it stopped early. (4) **New look-only tool `read_document(page, offset)`** reads the text of the document open in the front window: PDFs page by page with `--- page N of M ---` markers (PDFKit), Word, RTF and OpenDocument (Cocoa's readers), HTML (stdlib, no scripts run), and text files. Pages with no text layer are listed with a hint to use the screen. **The agent names no path.** The file is the front window's own document (`AXDocument`, or a `file://` tab); only files in the user's home folder or on a mounted drive are read, never in hidden folders or the rest of `~/Library` (iCloud Drive and CloudStorage excepted), symlinks are resolved first, a locked PDF is not unlocked, files over 60 MB are refused, and the text is labelled untrusted data (rule 6). `read_document` is a new action kind, `read_document`, that the policy treats like `read_page`: always allowed for a non-blocked app, never an ask, usable by look-only helpers, denied in blocked apps and in Klip. No input is synthesized, no new permission or dependency is needed, and OCR for scanned pages is **not** included (it would add the Vision framework as a dependency): scanned pages fall back to `observe_screen`. | Remote control read long content by scrolling and looking, which fails on panes that scroll inside a page, on PDFs whose pages run together, and wherever a scroll silently does nothing. Reading the text directly is faster, cheaper and exact; telling the agent which pane scrolls, and whether a scroll worked, stops the repeat-and-give-up loop. A path argument was left out on purpose: tying the file to the window keeps the tool to what the user is looking at. | Two-way |
| D60 | **A read is shown as a scan.** While an agent runs `observe_screen`, `read_page` or `read_document`, ghost-hands sends a new bridge progress phase, `scanning`, with the **geometry** of the window being read (its AX frame, else the display), plus `fraction` and a short label such as "page 4 of 12" when progress is real (`read_document` reports each page as it is read). Klip validates it whole (`shared/scan.ts`): a malformed scan is rejected, and only numbers and a 40-character label are kept. While it is in flight the ghost sweeps the window (a figure-eight when progress is unknown, line by line down the window at the real fraction when it is known), a soft frame and sweep line mark the window, and Klip's chat panel and quick bar fade to 45% so the window shows through; all of it ends with the action's result, on Esc, or when the task ends. Even a quick read stays on screen for at least 0.6 s so it can be seen. The scan frame is in the overlay, which is already excluded from screenshots, so it does not appear in what the agent sees. **Not decorative choreography (tenet 1):** the motion starts and ends with a real action, covers the window really being read, and follows real progress where there is any. **Reading still uses no input:** the real mouse and keyboard are not moved to read (rule 1), so the "cursor" here is the ghost; the real cursor and real scrolling still appear only for the click and scroll actions, as before. Under reduced motion the ghost goes to the window and the frame stays, with no sweep. | Reads were invisible: the screen could be read in a flash and the user had no sign of what was looked at, or whether a long document was still being read. Showing the window and the progress makes a quiet failure visible (it is reading the wrong window, or has stalled). A fixed pause of 0.6 s per read costs a little time on purpose. Left out: a setting to switch it off (add one if the pause is unwelcome). | Two-way |
| D61 | **An agent that can only look or point offers a button instead of a to-do list.** While Guide me is on, or an agent is look-only, its instructions now say: if the task needs clicking, typing, scrolling or opening an app, say so in one sentence and end the reply with the line `[[needs-remote-control]]`. Klip strips the marker (`shared/remote-offer.ts`), marks that reply `offerRemote`, and the chat shows **Turn on Remote control and do it** under it, for the newest such reply and only until the user writes again. The click turns Remote control on and Guide me off for that agent, shows the first-use notice (D56) if it was not dismissed, and sends the user's last message again; if macOS still has to allow the screen, it takes the user there and leaves a Try again. **The agent proposes, the user's click decides:** an agent cannot turn Remote control on itself, Guide mode is still enforced by the policy engine (`guide_mode`) for any agent that did not get the click, and every action after it goes through the same policy and approvals. The marker is honoured only for an agent that is in Guide me or look-only; a Glance or Break this down never offers it. All agents' rules also now say: do not hand the user steps you can do yourself, open the app or site you need, and when a detail is missing and a sensible default exists use it and say what you assumed (ask only when a wrong guess would cost something). | An agent in Guide me, asked to find a flight, answered with a list of clicks for the user and asked for a date, which is the opposite of what was asked for. Guide me is a deliberate user setting, so the fix is to make the way out one tap, not to let the agent override it. | Two-way |
| D62 | **Guide me is folded into Remote control; Remote control gets a work loop and a way to restart things.** (1) The Guide me setting, its IPC call, its `guide` policy flag and its `guide_mode` rule are gone. Remote control off is the old Guide me and more: the agent looks, reads and points (`point_at`), and the policy denies every click, keystroke, scroll, drag and app launch for it (`observe_only`), which is at least as strict as Guide me was. A saved agent with Guide me on loads with Remote control off. The offer button (D61) therefore turns on one thing. (2) **Work loop:** the instructions tell the agent to keep going until the goal is met or every reasonable route has failed (state the goal, look, say what changed, choose one next step, act, check), and to open the app or site it needs itself. (3) **Did the step work:** every `observe_screen` result carries a `progress` section comparing what is on screen with the last look (a fingerprint of roles, short labels and rough places), counting acted-on looks in a row that showed no change, listing the last six steps tried (one-line summaries, never typed text), and giving advice that escalates: look again, change method to the keyboard, close and reopen or go back, restart the app or take another route, then stop and tell the user what was tried. (4) **New action `quit_app(name, force)`** so an agent can restart something: it asks in Ask every time and Ask before important steps, runs freely in Full access, and `force` (ending an app without letting it save) is a firm ask in every mode. It is denied for Finder, the Dock, the menu bar and other parts of macOS, for blocked apps, for Klip, and for an agent with Remote control off. It checks the process is still the same app before quitting it. (5) **Limits raised** because a persistent agent needs room: 200 actions (was 120), 15 minutes (was 10) and 8 failures in a row (was 5) per task; sends stay at 10 and everything else, including approvals and the 60-second card expiry, is unchanged. The Full access invariant in the tests is now "asks only when the ask is firm", which was already how firm asks worked. | Two similar settings (Guide me and Remote control) confused people, and an agent that gave up after a failed click or two was not much use. The fix for being stuck is not to give the model more power but to tell it plainly when a step did nothing, make it change method, and give it the same recovery moves a person uses (close, reopen, restart). A looser limit helps long tasks but makes a runaway agent run longer, which is why quitting and force quitting still ask and the Esc, Stop and 60-second rules stand. | Two-way |
| D63 | **Esc stops every agent; Pause holds every agent.** (1) Esc, Stop on the overlay and ⌥⌘. now all call `stopAll`: every running task is aborted, crew leads first, so a lead or a second helper (Team up lab) can no longer carry on after the user pressed Esc on the one holding the mouse. (2) **Pause** (overlay button next to Stop, menu bar item, ⌥⌘P) sets a flag in main. While it is set, `onRequest` holds every new action request before the policy runs: nothing is decided, shown or executed. A step already executing finishes. Resume releases the held requests, which then go through the policy as normal. A request held 60 s is denied with `PAUSED` (so ghost-hands' 75 s decision timeout is never hit), a pause left 30 minutes stops everything, and Esc and Stop work during a pause (Esc stays registered while paused). Time paused is added to each task's start, so it does not count against the 15-minute limit. The pause is in memory only and ends by itself when no task is left. The agent CLI cannot pause or resume. | The user needs a way to look at what an agent is doing without throwing the task away, and Esc must mean everything stops. Holding at `onRequest` keeps the single input path (rule 1) and fails closed: a paused request is either held or denied, never allowed without the policy. | Two-way |
| D64 | **Actions: saved tasks you run with Run now** (`docs/17-actions.md`). An action is a Markdown file in `actions/` next to `routines/`, in the same format as a routine file (D55), parsed by the same code (`shared/doc-file.ts`), with **no schedule**: header `name`, `about`, `desktop`; sections Goal and Steps (required), Inputs, Sources, Context, Checks, Output, Messages, Stop if, Never (no Memory). Unknown keys and headings, `schedule`, the routine forbidden keys (no approval mode, auto or limits) and anything that looks like a password or key reject the whole file. It runs only if the text on disk has the hash the user approved, checked again at Run now. **Save in Klip's editor approves the saved text**; a file changed any other way needs **Approve**, which sends the text on screen and is refused if the file on disk differs. Create, save, approve, run and delete are renderer IPC only, checked in main; nothing on the bridge reaches them, so an agent cannot make, change, approve, start or delete one (a file it writes into the folder stays unapproved). Delete moves the file to the Trash and forgets the approval. A run is a new incognito chat on the agent picked in the run box (the selected one by default; only agents whose AI app can run without saving are offered), shown on the routine run screen with Pause (D63) and Stop; Esc stops it. Every send goes through the policy and approvals; the per-task limit of 10 sends is unchanged, the prompt says to stop there and list who is left, and the run box says how many it will send (email addresses in Messages and the answers, and Slack @names and #channels in Messages, never more than 10) and whether sends ask in the agent's approval mode. Approved actions also appear in the quick bar's + menu. | Repeated multi-step tasks (job applications, meeting notes to Slack, outreach to a list) were retyped every time. A saved file turns them into one click without new powers: it reuses the routine file's format, approval and policy path, and adds only what an on-demand run needs (an Inputs box and an honest send count). Left out: enforcing Messages recipients and Never in the policy, a lower per-file send cap. | Two-way |
| D65 | **Connections: the user's own MCP servers, every call gated by Klip.** Supersedes D1 in part (D1 still holds when no server is on, and always for Codex). Settings → Connections lists servers the user added (name, command, args, env) or imported read-only from `~/.claude.json`, `~/.mcp.json`, `~/.codex/config.toml` and `~/.kiro/settings/mcp.json`, each one confirmed. Config lives in Klip's store (`main/mcp-servers.ts`); env values are sealed with Electron `safeStorage` (Keychain) and only their names reach a renderer. Klip never writes a CLI's own config. Each server starts **off**; its rule is Ask each time (default), Allow read tools (the server's `readOnlyHint`, its word, not checked) or Off; once Klip lists the tools (it starts the server once, on request) each tool can have its own Ask, Allow or Off. Servers reach an agent CLI under the name `klip-<name>`, so an allow rule in the CLI's own config for the same name doesn't pre-approve them. **Kiro CLI:** enabled servers go in `session/new` `mcpServers`; each ACP permission request carrying `_meta.mcpToolIdentity` for one of them goes to Klip's gate (`main/mcp-gate.ts`) and is answered `allow_once` at most, never `allow_always`; a request for any other server is refused; if Kiro CLI reports a completed call to one of them that Klip never allowed, Klip cancels the turn. **Claude Code** (checked with 2.1.316): `--strict-mcp-config` stays, enabled servers are added to the private 0600 config, and `--permission-mode manual --permission-prompt-tool mcp__ghost-hands__klip_permission` replaces `dontAsk` (in `dontAsk` the prompt tool is never asked). The permission tool exists only when `KIROGO_PERMISSION_TOOL=1`, is hidden from the model with `--disallowedTools`, denies everything but `mcp__klip-*` tools itself (so what `dontAsk` denied stays denied), and asks Klip over the bridge (`mcp.permission`) for those; it returns the input unchanged or a denial. Live check: an allowed tool ran, a declined one and a Read outside the folder were denied, the model's tool list had no `klip_permission`. **Codex:** no per-call approval Klip can answer, so it keeps `--ignore-user-config`, gets none of these servers, and the page says it isn't available yet. **The gate:** no task, a look-only agent, Glance, Break this down and off-the-record tasks are denied; Pause (D63) holds the call up to 60 s, then `PAUSED`; the rule decides; an ask is a firm card (a click only, never a spoken yes) that expires in 60 s as a denial (rule 5); Esc and Stop cancel it. A tool whose name has a send-like word (send, post, publish, reply, email, message, comment, share, submit…) counts toward the 10-send limit, is denied past it, and asks unless the task runs in Full access; a tool Klip hasn't listed always asks. Every call is in the audit log as action kind `mcp` with the server, tool and the arguments' length only (rule 8); the card shows the arguments while it is up. Adding, editing, enabling, rules, listing and importing are panel IPC only, checked in `ipc-schema.ts` and main; nothing on the bridge reaches them. | The user asked to use their own MCP tools from Klip. The policy engine can't judge an arbitrary tool's effect, so the user's rule and a card stand in for it, and the default is off and ask. **Risk:** Klip gates each call but can't check what a third-party server does after it is approved, what it sends over the network, or whether its read-only hint is true; a server the user adds runs with the user's rights. Left out: remote (HTTP) servers, Codex, a per-server send cap, showing results in the card. Not checked live: Kiro CLI with a user agent that pre-trusts a `@klip-…` tool (the cancel is the fallback). | Two-way |
| D66 | **A hero-task eval, and an eval-only way to approve one card** (`docs/18-hero-eval.md`). `npm run hero:eval -- --runs N --yes-i-am-away-from-my-mac` builds the app and starts an unpackaged Klip with `KIROGO_HERO_EVAL` (a config file inside the repo's `.local/hero-eval/`) and the `--klip-hero-eval` switch; the script refuses to start without the flag and says first that it moves the mouse and takes about N×5 minutes (at most N×17). For each run Klip makes a clean folder in its practice folder (`receipt.pdf` with known amounts, different per run, and an empty `Receipts`), opens it in Finder, the receipt in Preview and a local expense form served from 127.0.0.1, and sends the hero prompt to an Errands agent in a new chat. **Scored by Klip's code, never the model:** the values the form held at Submit (the page reports them to its own server) equal the receipt; `Receipts/receipt.pdf` is the receipt byte for byte; and from the audit log, every step that ran is one the default policy allows in Ask before important steps, or went through a card. Time, steps by kind, cards asked, approved and unanswered, denials and failures go into `report.md` and `runs.json`. **The approval path:** while a run is going the harness calls `Controller.resolveApproval(id, true)`, the call the panel's Approve button makes, only for a left click on a button labelled `Submit (<tag>)` in a browser, where the tag is random per run and on that run's local form only, and never for a firm ask; it logs each one. Every other card is left to expire after 60 seconds and counts as a denial, as for a user who is away. It is impossible to enable from a packaged build (`app.isPackaged`, checked in `index.ts` and again in the module), from a renderer (no IPC), or from the agent CLI (a child of Klip that cannot set Klip's environment or arguments; a second copy of Klip quits at the single-instance lock). No policy rule or setting is changed. **Fixes from reading the hero path:** `read_document` refused the practice receipt because it lives under `~/Library` (Klip's data folder): ghost-hands now also reads files under `~/Library/Application Support/KiroGo/practice/`, which holds only Klip's invented files; web form fields named by a `<label for>` showed no name, so ghost-hands falls back to the field's `AXTitleUIElement`, and the practice form sets `aria-label` too; and the agent's instructions now say that `type_text` adds to a field (`cmd+a` first to replace), that Tab moves between form fields without a new look, to type amounts as plain numbers, to bring a document's app to the front before `read_document`, and how to move a file in Finder (`cmd+c`, open the folder, `cmd+alt+v`, or drag). A test walks the hero route through the policy: only Submit asks. | The hero task's target (4 of 5 runs from a clean start, zero risky actions without approval) had no way to be measured. A run needs one approval (Submit), and a measurement needs nobody at the Mac, so either a person waits and clicks, or the harness clicks for them. Approving through the panel's own call, for one random label on a page the harness serves, keeps the policy and the card in the path; the alternative, a human clicking Approve, is still what happens for every other card. Left out: Ghost Gym click accuracy (NFR-3), closing earlier runs' windows (Apple Events would need another permission), and a run on Safari and Chrome side by side. | Two-way |
| D67 | **Hey Klip: a spoken wake phrase that picks an ability** (`docs/19-hey-klip.md`). Off by default and only available with Talk with Klip (D47) on. While on, the speech helper transcribes each utterance it hears; text that does not start with a greeting plus "Klip" is dropped at once, and a match sends the rest to the selected helper through `sendPrompt` as an ordinary message. A pure router (`shared/hey-klip.ts`) picks About my screen for questions about the screen, Study this, Break this down, or a plain message; it can only return one of those modes, so it cannot turn Remote control on, change an approval mode or answer an approval (security rule 6: heard text is untrusted). A job that needs Remote control while it is off is sent look-only with a spoken notice and the existing Turn on Remote control button (D61). The overlay shows a badge with Turn off whenever the microphone is open; listening pauses while Klip speaks so model output cannot wake it; microphone priority is push to talk, then an answer Klip asked for, then waiting for the phrase; a microphone error turns the feature off. | The user asked to talk to Klip hands-free and have it choose between looking, watching and acting. The cost of an always-open microphone is paid in the open (badge, off by default, ~300 MB while on) and the power it adds is none: every request is a typed-equivalent message under the same policy. Left out: a dedicated wake-word engine (none knows "Klip" without training), speaking over Klip to interrupt, naming a helper, non-English, a model-based router. Not tried on a real microphone. | Two-way |

## 11. Security and privacy

### 11.1 Trust boundaries

```mermaid
flowchart LR
    subgraph trusted["Trusted: our code, enforces policy"]
        main["Electron main<br/>policy, approvals, audit"]
        gh["ghost-hands<br/>executes only on allow"]
    end
    subgraph semi["Semi-trusted: user-installed"]
        cli["Agent CLI"]
        mcps["Other MCP servers"]
    end
    subgraph untrusted["Untrusted data"]
        model["Model output"]
        screen["On-screen text,<br/>web pages, documents"]
        renderer["Renderer content"]
    end
    model --> cli --> gh
    screen --> gh
    gh <-- "authenticated bridge" --> main
    renderer -- "narrow preload API" --> main
```

### 11.2 Threat model (STRIDE)

| Threat | Example | Mitigation |
|---|---|---|
| Spoofing | Another local process connects to the bridge and approves its own actions | Socket in a per-user directory with mode 0600; 32-byte random token per ghost session, revoked when the session closes (the handshake `pid` is checked for type only, so the token is the only credential); only ghost-hands sends action requests and only main sends decisions |
| Tampering | Model output asks ghost-hands to skip the policy check | ghost-hands has no code path that executes input without an `allow` decision; tool arguments are schema-validated |
| Repudiation | Unclear whether the user or the ghost clicked Submit | Every action, decision, approval and result is logged with timestamps and the approving user action |
| Information disclosure | Screenshots of private content go to the model provider | First-run disclosure; ghost-hands never reads secure text fields; screenshots are not stored |
| Denial of service | Agent loops forever clicking | Limits per task on action count, duration and consecutive errors; kill switch |
| Elevation of privilege | Prompt injection on a web page tells the agent to open Terminal and run a command | Terminal, iTerm, Keychain Access and System Settings are blocked by default; risky labels and key combos need approval |

### 11.3 Electron hardening
Renderers run with `contextIsolation: true`, `nodeIntegration: false` and `sandbox: true`. The preload script exposes a small typed API. Renderers load only bundled files, with a strict Content Security Policy.

## 12. Operational considerations

### 12.1 Failure modes

| Failure | Detection | Behavior |
|---|---|---|
| Agent CLI not installed or signed out | `detect()` at launch and before each session | Panel shows setup steps; ghost shows an error state |
| CLI process crashes | Child process exit event | Session marked failed; ghost shows error; user can retry |
| ghost-hands cannot connect to bridge | Connection or auth failure | All input tools return `BRIDGE_UNAVAILABLE` (fail closed); observation tools also refuse |
| Permission revoked mid-session | macOS API returns permission error | Tool returns permission error; panel shows the fix |
| Display configuration changes, or work moves to another display | Snapshot mapping no longer matches the display | Input tools reject `STALE_SNAPSHOT`; agent must observe again (D32) |
| Approval card ignored | 60-second timer | Decision becomes deny with reason `APPROVAL_TIMEOUT` |
| Renderer hangs | Main process unaffected | Policy and kill switch continue; overlay can be reloaded |

### 12.2 Observability
The app keeps a local structured log (JSON lines, rotated at 10 MB) and the audit log. A debug view in the panel shows per-session metrics: steps, time per step, click hit rate on Ghost Gym, approvals asked and denied, and abort latency. There is no remote telemetry.

## 13. Testing strategy

| Level | What | Tools |
|---|---|---|
| Property-based | Coordinate mapping, key-combo parsing (Python); policy engine, ghost state machine, bridge message schemas, achievement rules (TypeScript) | Hypothesis, fast-check |
| Unit | Backend stream parsers with recorded CLI output; window manager decisions | pytest, Vitest |
| Integration | ghost-hands against Ghost Gym in a real browser window; end-to-end bridge handshake and decisions | pytest, Playwright to open the page |
| Manual | Hero task from a clean start, 5 runs; first-run setup in a fresh macOS user account | Checklist |

## 14. Development approach with Kiro

| Kiro feature | Planned use |
|---|---|
| Steering | `product.md` (tenets, scope), `tech.md` (stack, conventions), `security.md` (fail closed, policy rules), `testing.md` (when to write properties) |
| Specs | One spec per component: ghost-hands, overlay and ghost, backend adapter, policy and approvals, costumes |
| Hooks | Run pytest on `.py` save and `vitest --run` on `.ts` save; remind the agent to update property tests when policy files change |
| MCP | ghost-hands itself, used from Kiro to drive and check the app's UI during development |
| Property-based testing | Properties listed in the LLD, linked to requirements |
| Kiro CLI | The product's first backend, and used headless in the test harness |

## 15. Milestones

```mermaid
gantt
    title Klip build plan
    dateFormat YYYY-MM-DD
    axisFormat %b %d
    section Prove the risks
    Spikes S1 to S5                 :s1, 2026-10-30, 7d
    section Core
    ghost-hands MCP server          :c1, after s1, 7d
    Overlay, panel, backend adapter :c2, after s1, 7d
    section Safety
    Policy, approvals, kill switch  :c3, after c1, 7d
    section Polish
    Art, costumes, onboarding       :p1, after c3, 7d
    section Ship
    Video, write-up, blog           :d1, 2026-11-28, 6d
    Submission deadline             :milestone, m1, 2026-12-04, 0d
```

Exit criteria for each phase are in the LLD's spike list and the Project Overview's key dates.

## 16. Risks

| Risk | Mitigation | Owner |
|---|---|---|
| Kiro CLI headless mode or MCP config differs from assumptions | Spike S1; switch first backend to Claude Code if blocked by November 6 | Donald |
| Click accuracy under 90% | Spike S2; AX-first targeting; tune screenshot size | Donald |
| Permissions attributed to the wrong process | Spike S4; fallback launches ghost-hands from Electron and connects the CLI to it another way | Donald |
| Scope creep into extra backends and costumes | Feature freeze November 27; tenet 6 | Donald |

## 17. Open questions

1. ~~Does Kiro CLI support ACP?~~ Yes: `kiro-cli acp` (2.34). The Klip adapter passes ghost-hands in `session/new`. Still to verify with a signed-in account: that session-level MCP servers load and that the user's global servers stay off. (Spike S1)
2. Does the product name need to change under the Official Rules' trademark terms?
3. Should the default policy allow clicks in the browser without approval, or only on pages the user has opened in this session?
4. ~~Rive or SVG for the ghost art?~~ Decided: sprites from the sticker sheet (see Alternatives).
