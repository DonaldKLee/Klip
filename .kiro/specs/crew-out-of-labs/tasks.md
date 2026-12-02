# Implementation Plan

Decision: **Option 1 (graduate crew)** was chosen and built.

## Option 1 — graduate crew

- [x] 1. Default with saved-choice respect
  - [x] 1.1 `labs.crew` defaults on when unset (`savedLabs.crew !== false`); a saved `false` is preserved
    - _Requirements: 1.1, 2.1_
  - [x] 1.2 `controller.test.ts`: a fresh install reads `labs.crew` on by default
    - _Requirements: 1.1, 2.1_

- [x] 3. Roles in the switcher
  - [x] 3.1 Each Klip's role line (`session.role`) shows under its name in the agent switcher (`GhostTab`), with `.ghosttab__role` CSS
    - _Requirements: 4.1_

- [x] 4. Lease unchanged + docs + checkpoint
  - [x] 4.1 The existing one-mouse-at-a-time lease and `crew.test.ts` still pass
    - _Requirements: 5.1_
  - [x] 4.2 Record D90 in `docs/02-high-level-design.md`; `npm run typecheck`, `npm test`
    - _Requirements: 1.1, 5.1_

- [ ] 2. + menu (deferred)
  - [ ] 2.1 Because `labs.crew` now defaults on, Team up already shows in the + menu (`visibleTools(true)`) for everyone; the explicit "≥2 Klips, else 'Add a second Klip to team up.'" affordance and empty-chat explainer are a small follow-up and not yet built
    - _Requirements: 3.1, 3.2, 3.3_

## Option 2 — not taken

- [ ] 5. Website copy change (not needed; crew was graduated, so the site's "A busy day" copy is now accurate)
