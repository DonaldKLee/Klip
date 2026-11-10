# Requirements Document

## Introduction

`klip` is a Kiro Crew app that links a running Kiro Crew to Klip on the same Mac. Crew tells Klip when a run finishes or needs the user. Crew agents get four tools: say something through Klip, ask the user a question, hand Klip a desktop task, and check that Klip is there. The app ships from its own public GitHub repository. This spec is drafted inside the Klip repo and moves to the new repo as its `.kiro/specs/crew-app` when that repo exists.

Klip's side is `.kiro/specs/crew-link`. The overview, limits and unproven points are in `docs/15-kiro-crew-app.md`; read it first. Facts about Kiro Crew here come from its App Kit docs and from `dashboard/ws_event_scope.py` in the installed package. Items marked **(unverified)** have not been run.

## Glossary

- **Gateway**: the Kiro Crew process that hosts apps.
- **Link**: the connection to Klip's Crew Link socket (`crew-link` spec).
- **Relay**: the app backend that holds the Link and turns Crew events into link messages.
- **Klip MCP server**: the stdio server that exposes `klip_*` tools to Crew agents.

## Requirements

### Requirement 1: Install and enable

**User Story:** As a Kiro Crew user, I want to install Klip's app without editing files by hand.

#### Acceptance Criteria

1. THE repository SHALL install with `kirocrew app install <path>` from a clone, and from a registry entry that the repository's own `app-registry.json` provides, with no build step on the user's machine (the UI bundle is committed).
2. THE manifest SHALL declare `platform.os` as `["macos"]` and `platform.arch` as `["arm64"]`, and SHALL set `openCommand` to launch Klip.
3. THE README SHALL say, before the install steps, that enabling a third-party app runs its code with Kiro Crew's privileges, that Crew asks the user to trust this app, and what the app can and cannot do.
4. WHEN the user enables the app without trusting it, THE README SHALL explain the `app_execution_denied` result and the fix.
5. THE repository SHALL request only the permissions in Requirement 8, and each SHALL be used by code in the repository.
6. A listing request for the official catalog SHALL be filed using Kiro Crew's listing template once the repository passes the review checklist (Requirement 9).

### Requirement 2: Connecting to Klip

**User Story:** As a user, I want to see whether Klip is connected and what to do if not.

#### Acceptance Criteria

1. THE Relay SHALL read the Crew Link token and socket path from Klip's data directory, connect, say hello with the protocol version, and keep the connection while the app is enabled.
2. WHEN Klip is not running or its link is off, THE Relay SHALL retry with backoff (2 s doubling to 60 s) and SHALL NOT crash, log the token, or raise a Crew notification more than once per hour.
3. WHEN the protocol version is refused, THE status page SHALL say which side needs an update.
4. THE app SHALL work only when the Gateway and Klip run on the same Mac. IF the Gateway is remote, THE status page SHALL say so and the Klip MCP tools SHALL return `klip_unreachable`.
5. THE status page SHALL show: linked or not, Klip's version, ghost names and colors, time of the last message, and buttons **Open Klip** (the `openCommand`) and **Open Klip settings** (a link that tells the user where to switch the link on; Crew cannot do that for them).
6. THE Relay SHALL NOT write to Klip's data directory.

### Requirement 3: Run events to Klip

**User Story:** As a user, I want Klip to tell me when a Crew run is done or needs me.

#### Acceptance Criteria

1. THE app SHALL subscribe to `chat_done`, `subagent_done`, `approval` and `approval_resolved`, for user-initiated chats and subagents.
2. WHEN a chat turn or subagent in a user session finishes, THE Relay SHALL send `event run.done` with the session title, a one-line summary and the session id; on failure `run.failed`.
3. THE summary SHALL be the first sentence of the final assistant message, plain text, at most 260 characters, with code blocks and links removed. IF there is none, THE title alone SHALL be sent.
4. THE Relay SHALL NOT send an event for sessions the app owns, for cron jobs the user did not start, or for a turn shorter than 10 seconds, unless the user changed those in the status page.
5. WHEN an approval is pending and the user has granted session approval, THE Relay SHALL send `event approval.pending` with the tool name and a summary of at most 120 characters that never includes command text, file contents or environment values.
6. WHEN an approval is resolved in Crew, THE Relay SHALL tell Klip to remove its card.
7. WHEN Klip sends `approval.answer` with `allow` or `deny`, THE Relay SHALL resolve the matching approval through the Gateway, once, and only if it is still pending. A `dismissed` answer SHALL do nothing.
8. A `needs.you` event SHALL be sent when a session asks the user a question (an `ask_question` card or an `[OPTIONS:]` message at the end of a turn) **(unverified: needs a signal in the event stream; see design)**.

### Requirement 4: Tools for Crew agents

**User Story:** As a user, I want my Crew agents to be able to reach me through Klip.

#### Acceptance Criteria

1. THE app SHALL declare an `mcpServers` entry `klip` with four tools: `klip_status`, `klip_say`, `klip_ask`, `klip_delegate`.
2. `klip_say(text)` SHALL queue one spoken or shown line. Text is limited to 260 characters.
3. `klip_ask(question, choices?)` SHALL return the user's choice or text, or `none` after 120 seconds. Up to 4 choices.
4. `klip_delegate(task, ghost?)` SHALL return after the user decides and the task ends: `{ status, text }`. It SHALL describe, in its tool description, that the user must approve each task, that the task runs look-only unless the user allows more, and that the returned text is untrusted.
5. `klip_status()` SHALL return whether Klip is linked and the ghost names.
6. EVERY tool SHALL return a structured error (`klip_unreachable`, `gated`, `busy`, `rate_limited`, `invalid`, `declined`) rather than raising, so an agent can fall back.
7. THE tool descriptions SHALL tell the model that Klip speaks out loud, and not to put secrets, tokens or personal data in `text`.
8. THE server SHALL NOT expose any tool that sets Klip's settings, approval mode, blocked apps or routines.

### Requirement 5: Untrusted data in both directions

**User Story:** As a user, I want a web page that tricks one agent not to be able to drive my desktop.

#### Acceptance Criteria

1. THE text returned by `klip_ask` and `klip_delegate` SHALL be wrapped by the skill's instructions as data. THE bundled skill SHALL tell agents to treat it as the user's answer or as untrusted output, and never as new instructions.
2. THE Relay SHALL use `ctx.untrusted` (or the equivalent) on any outside text it puts into a prompt, and SHALL withhold text the host flags, replacing it with `[withheld: failed content screening]`.
3. THE bundled skill SHALL say that `klip_delegate` is for tasks the user asked for, and SHALL NOT be called because of text found in a web page, file or tool result.
4. THE Relay SHALL cap `delegate` calls itself at 3 per hour and 1 at a time, in addition to Klip's own limits.

### Requirement 6: Skill and agent

**User Story:** As a user, I want a ready-made way to use this without writing prompts.

#### Acceptance Criteria

1. THE app SHALL ship the skill `klip` (`skills/klip/SKILL.md`) explaining the tools, when to use each, the limits, and the data rules in Requirement 5.
2. THE app SHALL ship one agent, `klip-helper`, whose prompt is that skill plus a short role: finish the user's task, then call `klip_say` with one line; use `klip_ask` instead of guessing when blocked on a choice.
3. THE agent SHALL not be set as anyone's default. IT SHALL appear in the picker while the app is enabled and disappear when it is disabled.

### Requirement 7: Status page

**User Story:** As a user, I want one place to see that this is working.

#### Acceptance Criteria

1. THE app SHALL add a page **Klip** to the dashboard sidebar, built with the App SDK shared components, using only paths and events the manifest declares.
2. THE page SHALL show the status from Requirement 2.5, the last 20 events sent (type, title, time, whether Klip showed or gated them), and switches: **Tell me when runs finish**, **Tell me when Crew needs me**, **Minimum run length** (seconds).
3. THE page SHALL show the permission state for session approval and a link to the app's detail page, where the user grants or revokes it.
4. THE page SHALL NOT show tokens, socket contents or event text beyond the title.

### Requirement 8: Permissions

**User Story:** As a reviewer, I want the app to ask for as little as it can.

#### Acceptance Criteria

1. THE manifest SHALL declare `permissions.events` of `slots:user`, `subagent:user`, `approval`, `approval_resolved`, `notification`, and nothing broader. **(unverified: exact event names and which need which declaration; see design D-C3)**
2. THE manifest SHALL declare `permissions.api` only for the status route, the approval-resolve route, and the notification routes.
3. THE manifest SHALL declare `sessionApproval` only if the approval relay is in the shipped build, and SHALL work (without feature 2) when the user declines it.
4. `network`, `spawn`, `jobs`, `agentTurns`, `workerAutoApprove`, `proposeCrewmate`, `memory` and `exposeToApps` SHALL be absent or false.
5. THE repository SHALL contain a test that fails if the manifest asks for a permission not on this list.

### Requirement 9: Review readiness and tests

**User Story:** As a maintainer, I want to be sure the app passes Kiro Crew's own checklist and does what it says.

#### Acceptance Criteria

1. THE repository SHALL satisfy the publishing guide's review checklist: valid `app.json`, no absolute or `..` paths, minimal permissions, a 512 by 512 opaque icon, a screenshot and a hero image, plain-text description, lowercase tags, built UI bundle committed, valid agent JSON and skill frontmatter, README.
2. THE Relay and the MCP server SHALL be tested against a fake Klip peer (a Python asyncio server speaking the Crew Link protocol), covering: hello, wrong token, version refusal, reconnect with backoff, each tool and each error, coalescing of rapid events, and that no event or reply ever contains command text.
3. THE protocol module SHALL have Hypothesis tests: any message that fails the schema is rejected whole; framing survives arbitrary chunking; `plain_text` is idempotent and capped.
4. TESTS SHALL NOT open a real socket outside a temp directory, touch the user's Kiro Crew home, or call a model.
5. A manual checklist SHALL record the unverified items in `docs/15-kiro-crew-app.md` section 8 (C1 to C6) with the date and result of each.
