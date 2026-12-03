# Requirements: proactive-health

Source: `docs/27-reliability-audit.md` section 5.

## Problem

Proactive mode's unit coverage is good; the gaps are at the edges. With Accessibility off the sensor reads almost nothing, so most triggers never fire and the helper just looks quiet, with no explanation. When the sensor process dies, the message never says why.

## Requirements

1. (5.1) WHEN the sensor reports Accessibility off for two samples in a row, THE service SHALL surface a fixable problem ("Proactive can't see which window you're in: Klip needs Accessibility."), shown wherever the proactive `problem` is shown, and SHALL clear it when Accessibility returns.
2. (5.2) WHEN the sensor process crashes, Klip SHALL keep the last ~20 stderr lines (redacted, never sample content), classify the cause (Python missing, import error, permission) with the same `causeOf` used for setup, and offer Copy details. The failure counter SHALL reset after 5 minutes of healthy samples.
3. (5.3) A tapped "show me" / "explain" proactive choice SHALL use the same intent-specific instruction as the screen-context rule (mark for show, draft for reply).

## Status

- 5.1 implemented and tested.
- 5.2, 5.3 follow-up (5.3 depends on `screen-context-rule`).
