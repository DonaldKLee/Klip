# Tasks: proactive-health

- [x] 1. (5.1) Read `sample.accessibility`; count consecutive off samples; surface a fixable problem after two and clear on return.
  - [x] 1.1 `a11yOff` counter in `ProactiveService`.
  - [x] 1.2 Priority in the snapshot `problem`.
  - [x] 1.3 Test: one off → none; two → named; back → cleared.
- [x] 2. (5.2) Keep the last 20 redacted sensor stderr lines; on a 3rd failure name the cause (missing Python module, Python not starting, or `causeOf` network/disk/blocked) instead of a bare "its sensors stopped"; expose `details()` for Copy details; clear on a healthy sample. The 5-minute failure window was already in place.
- [ ] 3. (5.3) Tapped show/explain uses the screen-context intent instruction (after `screen-context-rule`).
- [ ] 4. (polish) A dot on the nudging helper when a proactive problem is set.

## Done when (task 1)

With Accessibility off, Proactive settings shows the "needs Accessibility" line within two samples and it clears when Accessibility is restored.
