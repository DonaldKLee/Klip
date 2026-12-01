# agent-signal-reliability: bugfix requirements

## Introduction

"Klip tells you when your Claude Code is waiting for you or done" is one of the headline features. It works some of the time. The hook and the spool are fine on the happy path; the signal is then lost in the nudge rules, which treat a fact the user asked for ("my agent finished") like a guess Klip came up with.

Reported: "Klip tells you when your claude code is waiting for you or done. Works sometimes, not all the time, should work each time."

## Glossary

- **Agent signal**: one file written by Klip's hook script from the user's own Claude Code or Codex session (`working`, `waiting`, `stop`, …), read by `SignalWatcher`.
- **External agent**: `claude` or `codex`. Not `helper`, which is a Klip agent and has its own done caption.
- **Agent fact**: a built-in routine triggered by an external agent's `stop` or `waiting` (`builtin-agent-finished`, `builtin-agent-needs-you`, `builtin-agent-waiting-long`).

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN Claude Code finishes while the user has used the keyboard or mouse in the last 30 seconds, THEN "Agent finished" doesn't fire, because of its `idleAtLeast: 30` condition. This is the usual case: the user is working in another window.

1.2 WHEN a second agent session finishes, or the same session finishes again, within 15 minutes of the last "done" bubble, THEN nothing shows (recipe-wide `cooldownMin: 15`). "Needs you" has the same problem at 5 minutes.

1.3 WHEN three tips have already been shown today, THEN "done" bubbles are refused for the rest of the day (`budget`), although they are facts and the user turned them on.

1.4 WHEN the sensor has no fresh sample (screen access not granted yet, the sensor restarting), THEN the state is `unknown` and every agent fact is refused.

1.5 WHEN another bubble is showing, the helper is busy, the desktop is held, a window is full screen, or the user is away, THEN the agent fact is dropped instead of waiting.

1.6 WHEN a "done" bubble is held for a typing pause, THEN it is dropped after 120 seconds, so continuous typing loses it.

1.7 WHEN more than 20 spool files arrive in a minute (several sessions each firing prompt, notification and stop hooks), THEN the rest are deleted unread, including `stop` and `waiting`.

1.8 WHEN Klip was slow to read the spool (Mac waking, folder watcher missing an event and the 15-second poll catching it late), THEN a signal more than 60 seconds old is rejected as stale.

1.9 WHEN the signal script under `<userData>/bin` is missing or from an older Klip, THEN every hook exits silently. It is only written at install time.

1.10 WHEN a learned "wrong time of day" rule exists for a routine, THEN it also blocks agent facts.

### Expected Behavior (Correct)

2.1 WHEN an external agent reports `waiting`, THEN the system SHALL show the "needs you" cue within 3 seconds every time, with no cooldown, subject only to the hard rules in 2.6.

2.2 WHEN an external agent reports `stop`, THEN the system SHALL show the "done" bubble every time, at the next typing pause, with no idle condition and no cooldown.

2.3 THE system SHALL NOT spend or check the daily tip budget, learned wrong-time rules, or the `unknown` state for agent facts from an external agent.

2.4 WHEN an agent fact can't show because Klip is busy (another bubble, helper busy, desktop held, full screen) or the user is away, THEN the system SHALL hold it and show it once the reason clears, for up to 10 minutes.

2.5 WHEN the same session sends the same event twice within 10 seconds, THEN the system SHALL act on it once.

2.6 Agent facts SHALL still respect: proactive mode off, Pause, study mode, the Agents group switched off, the routine retired or snoozed by the user, a focus session (bubble only), and a meeting or call.

2.7 THE spool reader SHALL accept up to 60 files a minute, and signals up to 300 seconds old.

2.8 WHEN Klip starts and a hook is installed for Claude Code or Codex, THEN the system SHALL rewrite its own signal script if it is missing or differs from the current one. It SHALL NOT touch the user's `settings.json` or `hooks.json`.

### Unchanged Behavior (Regression Prevention)

3.1 Klip's own helpers finishing (`agent: 'helper'`) SHALL CONTINUE TO follow the normal rules, cooldown included.

3.2 The "still waiting" bubble SHALL CONTINUE TO combine every waiting agent into one bubble after 2 minutes, and SHALL CONTINUE TO wait while the user is in an editor or terminal.

3.3 The hook script SHALL CONTINUE TO never read the agent's input and never block it, and signals SHALL CONTINUE TO carry no prompt, reply or tool input.

3.4 Inference and Wellbeing routines SHALL CONTINUE TO follow the budget, cooldown, wrong-time and pause rules exactly as today.

3.5 A wipe SHALL CONTINUE TO clear held agent facts, the waiting map and the spool.
