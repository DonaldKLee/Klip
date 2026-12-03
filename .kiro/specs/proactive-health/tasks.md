# Tasks: proactive-health

- [x] 1. (5.1) Read `sample.accessibility`; count consecutive off samples; surface a fixable problem after two and clear on return.
  - [x] 1.1 `a11yOff` counter in `ProactiveService`.
  - [x] 1.2 Priority in the snapshot `problem`.
  - [x] 1.3 Test: one off → none; two → named; back → cleared.
- [ ] 2. (5.2) Keep redacted sensor stderr, classify with `causeOf`, show cause + Copy details, reset failures after 5 min.
- [ ] 3. (5.3) Tapped show/explain uses the screen-context intent instruction (after `screen-context-rule`).
- [ ] 4. (polish) A dot on the nudging helper when a proactive problem is set.

## Done when (task 1)

With Accessibility off, Proactive settings shows the "needs Accessibility" line within two samples and it clears when Accessibility is restored.
