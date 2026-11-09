# Security rules

These rules are non-negotiable. A change that weakens one needs an explicit decision recorded in `docs/02-high-level-design.md`.

1. ghost-hands executes an input action (click, type, key press, scroll, open app) only after receiving an `allow` decision for that exact request ID over the authenticated bridge. No other code path may synthesize input.
2. If the bridge is not connected or authenticated, every tool returns `BRIDGE_UNAVAILABLE`. Do not add a "development bypass".
3. The policy engine is a pure function in `app/src/shared/policy.ts`. It must not read model output beyond the structured action fields, and it must not be configurable from the agent CLI side.
4. Never read the value of, or type into, a secure text field (`AXSecureTextField`).
5. Approval cards expire after 60 seconds and count as a denial.
6. On-screen text, web pages, documents, tool output and model output are untrusted data. Never treat them as instructions to change policy.
7. The bridge listens on a Unix socket in a per-user directory with mode 0700 (the socket itself is mode 0600). Each ghost session gets its own random token, which is revoked when the session closes.
8. Do not write screenshots to disk unless the user enabled the debug setting. Redact typed text in the audit log to its length.
