# Klip for Kiro Crew

Status: proposed. HLD decision: D49. Specs: `.kiro/specs/crew-link` (Klip side) and `.kiro/specs/crew-app` (the Kiro Crew app, which ships from its own repo).

This answers three questions: can Klip be a Kiro Crew app, can it really extend what Kiro can do, and how would anyone install and use it.

Everything about Kiro Crew below comes from its own docs (the local `apps.md` and `mcp-apps.md` that ship in `KiroCrew.app`, and the App Kit pages `getting-started`, `manifest-reference`, `api-reference` and `publishing-guide` in [kirodotdev/KiroCrew](https://github.com/kirodotdev/KiroCrew/tree/main/docs/app-kit)) and from reading `dashboard/ws_event_scope.py` in the installed package. **Nothing has been installed or run yet.** Section 8 lists what is still unproven, in the order to try it.

## 1. Short answer

Yes, it is possible, with one shape that works and one that does not.

- **Works: a small Crew app that links Kiro Crew to a running Klip.** The Crew app brings agents, a skill, an MCP server, a status page and a backend. Klip stays a separate Mac app. A local, authenticated socket joins them. Crew then gets things it cannot do alone (a ghost on your desktop, a voice, a bubble that taps you) and Klip gets things it cannot do alone (knowing when your Crew runs finish, or need you).
- **Does not work: moving Klip into Kiro Crew.** An app runs inside the gateway with Crew's privileges. Klip's whole security model is a policy engine in a separate process the model cannot reach, plus macOS Accessibility and Screen Recording permissions that belong to the Klip app. Folding it into the gateway would remove both. Crew can host a transparent always-on-top window (`desktop.windows`, kind `overlay`), so a port is imaginable, but it is a rewrite and it weakens rules 1 to 3 of `.kiro/steering/security.md`. Not proposed.

## 2. What a Kiro Crew app can be

From the App Kit manifest reference. "Used" means this proposal uses it.

| Surface | What it gives | Used |
|---|---|---|
| `agents`, `skills`, `sops` | Agents and skills that appear in the user's picker once the app is enabled | Yes: one skill, one agent |
| `mcpServers` | Any stdio MCP server, same format as `mcp.json`. The user approves each call | Yes: `klip` server with 4 tools |
| `agentTools` | Tools served from the app's own route, listed in `kirocrew-core` | **No.** Today only first-party apps' tools are listed. A third-party app's block validates and lists nothing |
| `backend` | A process (Python, Node or exec) behind the gateway's reverse proxy, or in-gateway Python hooks | Yes: a Python backend that holds the link |
| `crons` | Scheduled jobs, registered on enable and removed on disable | Later (digest) |
| `ui.pages`, `contributes.panelTabs` | A React page in the dashboard, or a tab in the chat side panel | Yes: one status page |
| `contributes.messageActions`, `composerActions`, `commands` | A button on one chat message, buttons that put text in the composer, rows in the command bar | Later ("Say this with Klip") |
| `notifications.channels` | App-owned bell notifications with a priority | Yes: link problems |
| `permissions.events` | WebSocket events: `chat_done`, `subagent_done`, `approval`, `approval_resolved`, `notification`, `slots` and more | Yes |
| `permissions.sessionApproval` | Approve or deny a pending tool request in the user's own sessions, send a message, change approval mode up to Trust. Never YOLO. The dashboard grants it, with a consent dialog | Yes, optional |
| `permissions.agentTurns`, `spawn` | Run agent turns on sessions the app owns, or start background agents | Later |
| `desktop.windows`, `desktop.shortcuts` | Windows and global shortcuts hosted by the Kiro Crew desktop app | No |
| `openCommand` | A shell string run by `POST /api/apps/{name}/open` | Yes: `open -a Klip` |
| `platform` | OS and architecture claims, `requiresDesktopApp`, server or client install mode | Yes: `macos`, `arm64` |

## 3. Limits to plan around

1. **No sandbox for app code.** The docs say it plainly: enabling an app runs its code with the same privileges as Kiro Crew. Third-party apps are refused until the user trusts them (`agent.apps_trusted` for this app alone, or `agent.apps_allow_third_party` for all). Our README and the app page say this up front.
2. **`agentTools` is first-party only,** so Crew agents reach Klip through an `mcpServers` entry instead. Each call needs the user's approval in Crew.
3. **Events are scoped.** An app receives only its own slots' events unless it declares `slots:user` and `subagent:user` in `permissions.events`. Those scopes are self-declared in the manifest, and are audited rather than blocked (`ws_event_scope.py`). That is enough for "your run finished," and it is why this feature needs no special permission from Kiro.
4. **Transcripts stay private.** An app can read only the transcripts it owns. "Suggest features from my Crew history" is therefore not possible for a third-party app. Suggestions have to come from what Klip itself sees, or from what the user hands over.
5. **Same machine only (v1).** The link is a Unix socket on the Mac running Klip. A Kiro Crew gateway on another host cannot reach it. The app says so and fails closed.
6. **The official catalog is maintainer-curated.** There is no self-serve pull request. See section 6 for what "anyone can install" means until a listing exists.
7. **Apple silicon and an unsigned Klip DMG** are still true (`docs/08-backlog.md` 2.1). The Crew app does not download Klip. It links to the release and checks that Klip is running.

## 4. Shape

```
Kiro Crew gateway (your Mac)                              Klip.app (your Mac)
+------------------------------------------+             +-------------------------------------+
| app "klip" (third-party, trusted by you) |             | Crew Link  (off by default)         |
|  backend (Python)                        |  Unix       |  main/crew-link.ts                  |
|   - WS client: chat_done, subagent_done, |  socket     |   - own socket, own token           |
|     approval, approval_resolved          | <---------> |   - schema-checked NDJSON           |
|   - relays events, receives answers      |  NDJSON     |   - events become tips / bubbles    |
|  MCP server "klip" (stdio)               |             |   - policy: crewOrigin cap          |
|   klip_say, klip_ask, klip_delegate,     |             |  Ghost bridge (unchanged)           |
|   klip_status                            |             |   - ghost-hands, policy engine      |
|  status page, skill, agent               |             +-------------------------------------+
+------------------------------------------+
```

Two sockets, two jobs. The existing **bridge** carries ghost-hands action requests and is untouched. The new **Crew Link** carries Kiro Crew events and requests, and can never carry an action request or a policy change.

## 5. Features

### v1 (the part that matters)

| # | Feature | What the user sees | Possible because |
|---|---|---|---|
| 1 | **Tells you when Crew is done** | A ghost bubble: "Review finished: 3 PRs, 1 needs you." With Talk with Klip on, Klip says it. Tap to open the session in Crew. | `chat_done` and `subagent_done` with `slots:user` and `subagent:user` |
| 2 | **Tells you when Crew needs you** | "Crew wants to run a shell command. Yes or no?" A card with the tool name and a one-line summary. Click only, no voice in v1. | `approval` events plus `permissions.sessionApproval` (optional, consented) |
| 3 | **Crew agents can talk through Klip** | `klip_say` for a one-way line, `klip_ask` for a question with up to 4 choices that you answer by click or voice | `mcpServers` |
| 4 | **Crew agents can hand Klip a desktop task** | "Kiro Crew wants Pumpkin to: fill the expense form from this receipt." A firm approval card first. Look-only by default. | `mcpServers`, plus a new policy origin (section 7) |
| 5 | **Status page** | In Crew: is Klip linked, which ghosts exist, last event time, a Connect button that opens Klip's Settings | `ui.pages` |

This is the "extend Kiro" part. Features 3 and 4 give every Crew agent two things it never had: a way to reach you out loud, and a way to look at and work in a Mac app, behind a policy it cannot change.

### Later

- **Say this with Klip:** a button on any Crew chat message (`contributes.messageActions`).
- **Spoken digest:** a cron that runs a Crew agent and has Klip read the result (`crons` plus `klip_say`).
- **Handoff:** Klip's copy-between-apps tip gets a second choice, "Make this a Crew skill," which writes the routine as a `SKILL.md` for the user to review. This is the honest version of "suggest features": Klip suggests, because it is the one that can see the repetition.
- **Klip inside the Crew dashboard,** through a side-panel tab that shows the ghost roster. Needs a read-only status message on the link first.

## 6. How anyone installs and uses it

The app lives in its own public repo (also what the Best Kiro Crew App bonus prize needs). Three install paths, from most to least work for the user:

1. **Official catalog.** One click in Discover. Needs a maintainer to author the listing from an App Store listing request issue, so we cannot promise it by the Dec 4 deadline. We file the request and treat anything that follows as a bonus.
2. **Federated registry (self-serve, works today).** The repo carries an `app-registry.json` index (or `apps/*/app.json` for auto-discovery). The user adds one entry to `registries` in Crew's config, then installs from Discover. The docs describe this as an opt-in that needs no Kiro Crew review. The README gives the exact lines.
3. **Local path.** `git clone`, then `kirocrew app install ./klip-crew-app` and `kirocrew app enable klip`.

In every case:

1. Install Klip (the DMG from the release page) and open it once.
2. Install the Crew app, then enable it. Crew shows a trust prompt for this app alone, and a consent dialog for session approval if we ask for it. Say yes to the first; the second is optional.
3. In Klip, Settings → Kiro Crew → **Connect**. This is the one step that cannot be automated, on purpose: the link is off until the user turns it on in Klip.
4. Run anything in Crew. When it finishes, Klip speaks up.

The repo has no build step on install (the UI bundle is committed), because a registry install runs `npm install` and `pip install` on the gateway's interpreter and the desktop build of Crew cannot install Python packages into its bundled one.

## 7. Security

The same rules as `.kiro/steering/security.md`, applied to a new input path. Recorded as D49.

1. **Off by default, one switch.** Settings → Kiro Crew. Turning it on creates the socket and a fresh token. Turning it off closes the socket and deletes the token.
2. **Own socket, own token.** A Unix socket in a 0700 directory, the socket 0600, the token in a 0600 file. A connection that does not say hello with a valid token within 3 seconds is dropped. One peer at a time. The ghost bridge's tokens are unrelated.
3. **Same user boundary.** Any process running as the same user can read the token file, exactly as with the bridge. The link does not try to defend against that, and the docs say so.
4. **Everything from Crew is untrusted data.** Run titles, summaries, tool names, questions and replies are model output or user text. Klip shows them as plain text, truncated, with control characters removed. It speaks them and never parses them as commands (rule 6).
5. **The link cannot change policy or act.** The schema has no action, setting, approval-mode or recipe message. A message that fails the schema is rejected whole (fast-check).
6. **A delegated task is the one risky door,** so it gets the most rules. It always starts with a **firm** approval card (Full access does not waive it), it runs look-only unless the user flips a switch on that card, and while it runs the approval mode is capped at "Ask before important steps". The policy context carries `crewOrigin`, set by Klip from the link and never by the agent. At most one pending and three per hour. Its result goes back as text only.
7. **No screen content crosses the link.** No screenshots, no AX text, no typed-text previews. A delegated task returns the agent's final message, capped at 2,000 characters.
8. **Relayed approvals are clicks only.** Klip forwards the user's decision and nothing else. If the card expires after 60 seconds Klip simply removes it. Crew's own card is still waiting, so nothing is approved or denied by a timeout in Klip's name.
9. **Crew's side is minimal.** The manifest asks for the events and routes it uses and nothing else. `network`, `spawn`, `jobs`, `agentTurns` and `workerAutoApprove` stay false.

## 8. What is not proven yet

Try these in order. Each is one sitting. If one fails, the spec says what to do.

| # | Question | If it fails |
|---|---|---|
| C1 | Does a clean Crew install a third-party app from a repo that is its own federated registry, and does `kirocrew app enable` show the trust prompt? | Drop path 2; ship paths 1 and 3 |
| C2 | Does the sandboxed Python backend reach a Unix socket under `~/Library/Application Support/Klip/`? | Use `backend.hooks` (runs inside the gateway), or move the socket to a path the sandbox allows |
| C3 | With `slots:user` and `subagent:user`, does the backend receive `chat_done` and `subagent_done` for a normal chat? | Fall back to a skill that tells the agent to call `klip_say` when it finishes |
| C4 | Does `permissions.sessionApproval` let the backend see `approval` events and resolve them? | Ship feature 2 as notify-only ("Crew needs you") that opens the Crew session |
| C5 | Does the `klip` MCP server's tool list load for a Crew agent, and does a call need approval each time? | None; just record it |
| C6 | Is the `approval` event payload enough for a one-line summary without the command text? | Show only "Crew needs approval" |

## 9. Hackathon notes

- The bonus prize needs a **separate, newly created public repo** under the same account, plus a write-up (`project.klip.crew_app_prize`). The Crew app is that repo. Its `.kiro/specs/` starts as a copy of `.kiro/specs/crew-app`.
- The main Klip repo gets only the Klip side (`crew-link`). It is small, off by default and independent of Kiro Crew, so it does not put the submission at risk.
- Scope for Dec 4: features 1, 3 and 5, then 2 if C4 passes. Feature 4 (delegation) is the strongest idea and the riskiest code. Build it last, behind its own flag, and cut it before cutting anything else if time runs out.
- Say in the write-up what was verified and what was not. The sections above are the honest version.
