# klip-nametags: tasks

- [x] 1. `shared/status-tag.ts` with property tests
  - `TagStatus`, `TAG_WORDS`, `tagStatus`, `tagBadge`, `tagVisible`, `lingerUntil`, `TAG_LINGER_MS`. No agent map.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 3.1_
- [x] 2. `STATUS_LABELS` from `TAG_WORDS`; panel and quick bar use the derived words
  - _Requirements: 1.5_
- [x] 3. `Nametag.tsx` (name + status, no agent chip), `StatusBadge`, nametag/badge CSS
  - _Requirements: 2.3, 2.4, 2.6, 3.1, 3.3, 3.4_
- [x] 4. `GhostActor` wiring: `tagVisible` (away/dragging only, hidden while docked), below-flip near bottom edge, badge in `.overlay__float` hidden while tucked
  - _Requirements: 2.1, 2.2, 2.5, 3.2, 4.1, 4.2_
- [x] 5. `overlay-layout.test.ts` + `css-tokens.test.ts` stay green (tag uses only tokens; `--on-accent` for the white badge border)
  - _Requirements: 2.5, 2.6_
- [x] 6. Record decision D87 in `docs/02-high-level-design.md`
  - _Requirements: 2.2_
- [x] 7. Checkpoint: `npm run typecheck`, `npm test`

Notes: the agent is intentionally omitted from the tag; the tag shows only out of the dock (never docked, including on hover). The badge's 8s done/stop linger is available via `lingerUntil` for a follow-up; the current wiring shows the badge whenever the Klip is out of its dock and its status maps to one.
