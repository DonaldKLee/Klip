# Requirements: failure-explanations

Source: `docs/27-reliability-audit.md` section 4.

## Problem

When something fails, Klip either shows a raw CLI error or silently does nothing. Every failure should end with: (a) what happened in one plain sentence, (b) why if known, and (c) one button/command that fixes it, or a question asking whether Klip may do it. Klip never grants itself access; the user's click does it (D61, tenet 3).

## Requirements

1. (4.1) WHEN the screen is not allowed AND the agent ends a task with the Remote-control marker, THE chat SHALL show an offer button, whether or not the helper is look-only. No surface (chat, overlay bubble, voice, quick bar) SHALL ever show or speak the raw marker.
2. (4.2) WHEN macOS revokes a permission mid-session, Klip SHALL notice (ghost-hands reports `PERMISSION_MISSING` over the bridge; main re-probes and posts a Fix-it card) and re-probe on resume/unlock/focus.
3. (4.3) A pure `shared/failure.ts` `classifyFailure()` SHALL map raw CLI output to a `FailureKind` with plain words and an optional action (signed_out, usage_limit, offline, stale_session, model, cli_missing, cli_outdated, refused, too_long, permission, remote_off, desktop_tools, crash, unknown). A stale session SHALL auto-recover (reset session id, retry once in a fresh conversation).
4. (4.4) The idle watchdog SHALL offer "Stop and try again"; if the CLI process exited without an end event, the task SHALL end as `crash`.
5. (4.5) Each missing-access case SHALL produce a one-click ask rather than a dead end.

## Status

- 4.1 implemented and tested in this change.
- 4.2-4.5 designed here; implemented in follow-up tasks (4.3 is a sizable new module with per-kind fixtures).
