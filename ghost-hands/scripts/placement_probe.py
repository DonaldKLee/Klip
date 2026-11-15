"""Measure doodle mark placement live, on the app that is in front (read-only: no input, nothing drawn).

Run from ghost-hands/:  PYTHONPATH=src uv run python scripts/placement_probe.py [words to look for ...]

It reads the front app's controls twice, a moment apart, and reports:
  - how many controls could be marked and found again in the same place (the mark would stay put)
  - how many shared a label with another control (those marks are dropped after a change, by design)
  - for each phrase given, whether macOS gave the words' own rectangle or only the whole line

Nothing from the app's content is written anywhere; only counts are printed.
"""

import sys
import time

from ghost_hands.core import marks
from ghost_hands.core.coords import fit_image
from ghost_hands.core.snapshot import SnapshotStore, build_elements
from ghost_hands.macos.quartz import QuartzDesktop


def main(phrases: list[str]) -> None:
    desktop = QuartzDesktop()
    app = desktop.frontmost_app(set())
    if app is None:
        print("no front app")
        return
    display = desktop.display()
    raw = desktop.elements(app, limit=600)
    elements = build_elements(raw, display, fit_image(display))
    snap = SnapshotStore().add(display, fit_image(display), app, elements)
    candidates = [e for e in elements if e.role in ("AXButton", "AXLink", "AXMenuItem", "AXTab", "AXCheckBox", "AXRadioButton", "AXTextField") and not e.secure][:40]
    if not candidates:
        print(f"{app.name}: no controls to mark")
        return
    built = marks.build(snap, [{"kind": "box", "element": e.id} for e in candidates[: marks.MAX_MARKS]], 1)
    placed = built if not isinstance(built, tuple) else None
    if placed is None:
        print("nothing could be placed")
        return
    time.sleep(1.0)
    again = marks.reanchor(placed, desktop.elements(app, limit=600), display)
    total = len(placed.message["marks"])
    kept = {m["id"]: m["rect"] for m in (again.message["marks"] if again else [])}
    same = sum(1 for m in placed.message["marks"] if m["id"] in kept and kept[m["id"]] == m["rect"])
    shared = sum(1 for a, _ in placed.anchors.values() if not a.unique)
    print(f"{app.name}: {total} controls marked; {same} found again in place; {shared} share a label with another control (dropped after a change, by design)")
    for phrase in phrases:
        hits = desktop.text_ranges(app, phrase, 4)
        exact = sum(1 for h in hits if h.exact)
        print(f"words {len(phrase)} chars: {len(hits)} place(s), {exact} with the words' own rectangle")


if __name__ == "__main__":
    main(sys.argv[1:])
