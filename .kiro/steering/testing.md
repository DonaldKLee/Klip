# Testing

- Write property-based tests for pure logic with many valid inputs. Current properties:
  - Coordinate mapping (Hypothesis): image-to-point mapping always lands inside the display; round-trips within one point.
  - Key-combo parsing (Hypothesis): parse(format(combo)) == combo; unknown keys are rejected.
  - Policy engine (fast-check): secure targets and blocked apps are never `allow`; limits exceeded is always `deny`; observation of a non-blocked app is always `allow`.
  - Ghost state machine (fast-check): no event sequence reaches a working state without an active turn; abort always lands in `aborted`.
  - Bridge protocol (fast-check): any message that fails the schema is rejected, never partially applied.
  - Achievements (fast-check): evaluating the same session twice unlocks nothing new.
- Unit tests cover parsers with recorded agent CLI output.
- Tests must not move the real mouse or capture the real screen. macOS calls sit behind an interface with a fake implementation for tests.
- Run tests in single-run mode (`vitest --run`, `pytest`), never watch mode.
