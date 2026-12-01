# agent-signal-reliability: design

## Overview

Agent facts from the user's own agents become a class with its own, narrower rules: the hard "never now" rules still apply, the soft "is this worth saying" rules don't, and a busy moment delays the message instead of losing it. The spool side gets more headroom and repairs its own script.

## Root cause

The signal path is: hook → spool file → `SignalWatcher.drain` → `ProactiveService.onSignal` → `fire` → `matches` (conditions) → `allowed` (`allowNudge`) → `gate` (pause) → `runRecipe`. Every one of the "sometimes" cases in `bugfix.md` is a rule in `matches`, `allowNudge` or `gate` built for guesses (Inference), applied to a fact the user subscribed to:

| Defect | Where |
|---|---|
| 1.1 idle 30 s | `builtin-agent-finished.conditions` |
| 1.2 cooldown | `allowNudge`, last check |
| 1.3 budget | `allowNudge`, `dailyCap` |
| 1.4 unknown state | `allowNudge`, `ctx.state === 'unknown'` |
| 1.5 busy / away | `allowNudge` returns `busy` / `away`; `fire` drops it |
| 1.6 120 s hold | `pauseGate`, `HOLD_MS` |
| 1.7 flood | `signals.ts`, `PER_MINUTE = 20` |
| 1.8 stale | `shared/signals.ts`, `nowS - 60` |
| 1.9 script | `AgentHooks.confirm` is the only writer |
| 1.10 wrong time | `allowNudge`, `isWrongTime` |

## Fix

### `shared/nudge.ts`

- `NudgeContext.agentSignal?: boolean`: the event is an external agent's `stop` or `waiting`.
- In `allowNudge`, `const agentFact = ctx.agentSignal === true && r.when.on === 'agent' && signalOf(r) === 'fact'`. When true, skip the `unknown` state check, `isWrongTime`, the daily budget and the cooldown. Everything before them (off, paused, study, focus, group, snoozed, meeting, away, busy) is unchanged and still returns its reason.
- `AGENT_HOLD_MS = 10 * 60_000`. `pauseGate(heldAt, signal, s, holdMs = HOLD_MS)`.

### `proactive/service.ts`

- `verdict(r, e?)` and `allowed(r, e?)` pass `agentSignal: e?.type === 'agent' && e.agent !== 'helper'`.
- `fire(e)`: for an agent fact (`agentSignal`), a verdict of `busy` or `away` holds it (`this.held`, fact rank wins) instead of dropping it.
- `gate(heldAt, r, e?)` passes `AGENT_HOLD_MS` for an agent fact.
- `releaseHeld` passes the held event to `allowed` and `gate`, and holds again (not drop) while an agent fact is still `busy` or `away` within `AGENT_HOLD_MS`.
- `onSignal`: per-session dedupe. `lastSignal: Map<pid, { event, at }>`; the same event from the same pid within 10 s returns early. Cleared on wipe and on `session_end`.

### `builtin-recipes.ts`

- `builtin-agent-finished`: no conditions. Text "{agent} finished. Want ideas for what’s next?" (the old text goes in `RETIRED_TEXT`, so stored copies get the new conditions).
- Cooldowns stay as data (5 is the parser's floor); they are skipped for external agents by `allowNudge`, and still apply to the helper (3.1).

### `proactive/signals.ts` and `shared/signals.ts`

- `PER_MINUTE = 60`.
- `MAX_SIGNAL_AGE_S = 300` replaces the `60` in `parseSignal`.

### `proactive/hooks.ts`

- `AgentHooks.repairScript(): boolean`: if either agent's status is `installed` and the script file is missing or its text differs from `SIGNAL_SCRIPT`, write it (mode 0700) and return true. Only Klip's own file is written.
- `Controller` calls it once after constructing `AgentHooks`.

## Correctness properties

- **Fix checking (P1)**: for any external `stop` with proactive on, not paused, not in study, the Agents group on and no meeting, the "done" routine is either shown or held; never dropped before 10 minutes. (fast-check over budget counts, ledger history, idle seconds, state including `unknown`.)
- **Fix checking (P2)**: two `stop`s from different pids 1 minute apart both show.
- **Preservation (P3)**: for any Inference or Wellbeing routine, and for `helper` stops, `allowNudge` gives the same verdict as before. (Property over the existing generators in `nudge.test.ts`, with `agentSignal` false.)
- **Preservation (P4)**: the script still contains `cat >/dev/null` and writes only `v`, `agent`, `event`, `pid`, `at`.

## Manual check

1. Proactive on, Claude Code hooks connected. Run a short Claude Code prompt while typing in another app. "Claude Code finished" appears at the next pause.
2. Do it again right away, twice. It appears each time.
3. Ask Claude Code something that needs a permission. The "needs you" dot shows within 3 seconds, every time.
4. Delete `~/Library/Application Support/KiroGo/bin/kirogo-signal` and restart Klip. It is back, and step 1 still works.
