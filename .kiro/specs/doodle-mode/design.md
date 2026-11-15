# Design Document

## Architecture

1. ghost-hands gets a look-only tool `mark_screen(marks[])`. It resolves each anchor to a screen rectangle from the AX tree (the same data `observe_screen` already reads) and returns `placed` and `unplaced`.
2. The bridge forwards `placed` as a `doodle` message. The main process validates it with a strict schema in `shared/doodle.ts`, then sends it to the doodle overlay.
3. The overlay draws, owns hit-testing and the controls. Nothing flows from the overlay back to ghost-hands except "cleared" and "removed".
4. A re-anchor loop (1 Hz, only while marks exist) asks ghost-hands for the window's frame and scroll position. A change fades and re-places, or drops, the marks.

## Components

| File | Role |
|---|---|
| `app/src/shared/doodle.ts` | Pure: mark schema, caps, strict parse, `reanchor(mark, before, after)`, expiry |
| `app/src/main/doodle.ts` | Holds current marks per window; clear, hide, pin; call detection hook |
| `app/src/renderer/overlay/Doodles.tsx` | SVG marks, notes, glow frame, drawing animation with the tail |
| `ghost-hands/ghost_hands/core/marks.py` | Anchor resolution, caps, secure-field and blocked-app filter |
| `ghost-hands/ghost_hands/tools` | `mark_screen`, `clear_marks` registration |
| `docs/26-doodle-mode.md` | User-facing design, once built |

## Decisions to record (D79)

- Marks are display only, and a separate overlay window is used so ghost overlay behaviour is unchanged.
- No new dependency: SVG, the existing KaTeX, a handwriting font bundled as an asset only if it is open licensed; otherwise a system font stack.
- Hit-testing reuses the ghost overlay's pass-through regions.

## Tests

Property tests (fast-check): any message failing the schema is rejected whole; marks never exceed the cap; `reanchor` never yields a mark outside its window; expiry is monotonic. Python tests: anchors on secure fields and blocked apps never produce marks. A fake AX tree drives the placement eval.

## Risks

Text-range positions may not be exposed by every app (spike first). Re-anchoring on fast scroll may flicker (fade and wait for 300 ms of calm).
