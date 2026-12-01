# agent-signal-reliability: tasks

- [x] 1. Write the bug condition exploration tests (fail before the fix)
  - `nudge.test.ts`: an external agent fact over budget, in cooldown, or in `unknown` state is allowed
  - `service.test.ts`: two Claude Code stops from different sessions a minute apart both show; a stop while active (not idle) shows
  - _Bugfix: 1.1, 1.2, 1.3, 1.4, 2.2, 2.3_
- [x] 2. Write preservation tests (pass before and after)
  - Helper stops and Inference routines keep budget and cooldown
  - _Bugfix: 3.1, 3.4_
- [x] 3. Fix
  - [x] 3.1 `allowNudge`: `agentSignal` skips unknown state, wrong time, budget and cooldown for agent facts
    - _Bugfix: 1.2, 1.3, 1.4, 1.10, 2.3, 2.6_
  - [x] 3.2 `pauseGate` hold limit parameter; `AGENT_HOLD_MS`
    - _Bugfix: 1.6, 2.4_
  - [x] 3.3 `ProactiveService`: pass the event through `allowed`/`gate`; hold busy or away agent facts; dedupe per session
    - _Bugfix: 1.5, 2.1, 2.4, 2.5, 3.5_
  - [x] 3.4 `builtin-agent-finished`: drop the idle condition, new words, retire the old ones
    - _Bugfix: 1.1, 2.2_
  - [x] 3.5 Spool: 60 a minute, 300 seconds
    - _Bugfix: 1.7, 1.8, 2.7_
  - [x] 3.6 `AgentHooks.repairScript`, called at start
    - _Bugfix: 1.9, 2.8, 3.3_
- [x] 4. Update `proactive-mode/requirements.md` requirement 7.3 to match
- [x] 5. Checkpoint: `npm run -s typecheck` and `npm test` in `app/`

Status (Nov 24, 2026): built. `npm run -s typecheck` and `npm test` pass.

- `nudge.test.ts`: the bug conditions (budget, cooldown, unknown state), the hard rules, helper preservation, a property that `agentSignal` changes nothing for guesses, and the 10-minute hold.
- `service.test.ts`: a stop while typing shows at the pause after 3 minutes; two sessions a minute apart both show; dedupe; held behind another bubble; no sample; the waiting dot twice with no cooldown.
- Needs the owner: manual checks 1 to 4 in `design.md` with real Claude Code hooks.
