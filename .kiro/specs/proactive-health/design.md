# Design: proactive-health

## 5.1 (done): silently dead without Accessibility

The `SensorSample` already carries `accessibility: boolean` (parsed in `shared/activity.ts`), but `ProactiveService.onSample` never read it.

- New field `a11yOff` counts consecutive samples with `raw.accessibility === false`, reset to 0 on any `true` sample. Counting (not a single sample) stops a flicker flapping the message.
- The snapshot's `problem` becomes `wipeProblem ?? (a11yOff >= 2 ? "Proactive can't see which window you're in: Klip needs Accessibility." : null) ?? sensors.problem()`. The Proactive settings page already renders `problem`, so no UI change is needed for the text; a dot on the nudging helper is a later polish item.

Test: `service.test.ts` "Accessibility off" — one off sample: no problem; two: named; back on: cleared.

## 5.2 (follow-up)

`sensor-host.ts` currently does `child.stderr!.resume()` (discards). Keep a bounded ring of the last 20 redacted lines, classify with `causeOf`, show cause + Copy details, reset `failures` after 5 min healthy.

## 5.3 (follow-up)

Route a tapped show/explain choice through the same intent instruction builder as `screen-context-rule` layer 2, so asked-for and offered help behave the same. Depends on that spec.
