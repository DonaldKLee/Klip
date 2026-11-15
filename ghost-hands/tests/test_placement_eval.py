"""Placement eval for doodle marks (docs/02 D79, .kiro/specs/doodle-mode requirement 7).

Thirty scripted pages. Each one draws marks on a page, then changes the page (scroll, remove an element, move
things), re-places the marks, and compares with where the targets really are. Every mark ends as one of:

  correct  the mark is on its target
  dropped  the mark was removed (acceptable when the target is gone or could be any of several)
  wrong    the mark is on something else (never acceptable)

Two bars: no mark may be wrong, and at least 90% of marks whose target is still unambiguously on the page must
still be on it. The pages are scripted, not captured from real apps (a capture holds the user's own text), so
this guards the placement logic; ghost-hands/scripts/placement_probe.py measures the same logic live on a real app.
"""

from dataclasses import dataclass

from ghost_hands.core import marks as marking
from ghost_hands.core.coords import DisplayGeometry, ImageGeometry, Rect
from ghost_hands.core.snapshot import Element, RawElement, Snapshot, TextHit

DISPLAY = DisplayGeometry(1400, 1000, 0.0, 0.0, 2.0)
ROW = 44.0


def raw(label, y, x=40.0, role="AXButton"):
    return RawElement(role=role, subrole="", label=label, value="", frame=Rect(x, y, 160.0, 30.0))


def snapshot(raws):
    els = {f"e{i + 1}": Element(f"e{i + 1}", r.role, r.label, "", False, True, r.frame, r.frame) for i, r in enumerate(raws)}
    return Snapshot("s1", DISPLAY, ImageGeometry(1400, 1000), None, els)


@dataclass
class Page:
    name: str
    before: list[RawElement]
    after: list[RawElement]
    # marks to draw (element index into `before`, 1-based) or words
    marks: list[dict]
    # expected rectangle after the change per mark id, or None when the mark should (or may) be gone
    expect: dict[str, Rect | None]
    # the target is gone or ambiguous, so being dropped is right and not a miss
    may_drop: set[str]
    words_before: dict[str, list[Rect]] | None = None
    words_after: dict[str, list[Rect]] | None = None


def shifted(r, dy=0.0, dx=0.0):
    return Rect(r.x + dx, r.y + dy, r.width, r.height)


def list_page(i, n, dy):
    before = [raw(f"Item {k}", 100 + k * ROW) for k in range(n)]
    after = [raw(f"Item {k}", 100 + k * ROW + dy) for k in range(n)]
    picks = [1, n // 2 + 1, n]
    marks = [{"kind": "circle", "element": f"e{p}"} for p in picks]
    expect = {f"m{j + 1}": after[p - 1].frame for j, p in enumerate(picks)}
    # A row scrolled off the display is rightly dropped.
    gone = {mid for mid, r in expect.items() if not DISPLAY.contains(*r.center)}
    expect = {mid: (None if mid in gone else r) for mid, r in expect.items()}
    return Page(f"list{i}: {n} rows scrolled {dy}", before, after, marks, expect, gone)


def duplicate_page(i, copies, dy):
    # Several rows share one label. The agent marks one of them; after a scroll it is ambiguous.
    before = [raw("Reply", 100 + k * ROW) for k in range(copies)] + [raw("Settings", 600)]
    after = [raw("Reply", 100 + k * ROW + dy) for k in range(copies)] + [raw("Settings", 600 + dy)]
    marks = [{"kind": "box", "element": "e1"}, {"kind": "box", "element": f"e{copies + 1}"}]
    expect = {"m1": None, "m2": after[-1].frame}
    return Page(f"duplicate{i}: {copies} identical rows scrolled {dy}", before, after, marks, expect, {"m1"})


def removed_page(i, n, gone):
    before = [raw(f"Row {k}", 100 + k * ROW) for k in range(n)]
    after = [r for k, r in enumerate(before) if k != gone]
    marks = [{"kind": "circle", "element": f"e{gone + 1}"}, {"kind": "circle", "element": f"e{(gone + 1) % n + 1}"}]
    keep = before[(gone + 1) % n]
    expect = {"m1": None, "m2": keep.frame}
    return Page(f"removed{i}: row {gone} of {n} disappears", before, after, marks, expect, {"m1"})


def moved_page(i, dx, dy):
    before = [raw("Save", 100), raw("Cancel", 100, x=240.0)]
    after = [raw("Save", 100 + dy, x=40.0 + dx), raw("Cancel", 100 + dy, x=240.0 + dx)]
    marks = [{"kind": "arrow", "element": "e1", "to_element": "e2"}, {"kind": "badge", "element": "e2", "n": 1}]
    return Page(f"moved{i}: layout shifts ({dx}, {dy})", before, after, marks, {"m1": after[0].frame, "m2": after[1].frame}, set())


def words_page(i, dy, twice):
    a = Rect(60, 300, 120, 18)
    b = Rect(60, 700, 120, 18)
    before = [raw("Top", 20)]
    after = [raw("Top", 20)]
    marks = [{"kind": "highlight", "text_match": "the total due"}]
    if twice:
        wb, wa = [a, b], [shifted(a, dy), shifted(b, dy)]
        expect = {"m1.1": wa[0], "m1.2": wa[1]}
    else:
        wb, wa = [a], [shifted(a, dy)]
        expect = {"m1": wa[0]}
    return Page(f"words{i}: phrase x{2 if twice else 1} scrolled {dy}", before, after, marks, expect, set(), {"the total due": wb}, {"the total due": wa})


def words_scrolled_off(i):
    a = Rect(60, 300, 120, 18)
    marks = [{"kind": "underline", "text_match": "the total due"}]
    return Page(f"words-off{i}: phrase scrolls out of view", [raw("Top", 20)], [raw("Top", 20)], marks, {"m1": None}, {"m1"}, {"the total due": [a]}, {"the total due": []})


PAGES = (
    [list_page(i, n, dy) for i, (n, dy) in enumerate([(5, -44), (8, -88), (12, -300), (6, 30), (9, -500), (4, 0), (15, -44), (10, 120), (7, -1), (20, -600)])]
    + [duplicate_page(i, c, dy) for i, (c, dy) in enumerate([(2, -44), (3, -88), (5, -120), (4, 0), (3, 10), (6, -200)])]
    + [removed_page(i, n, g) for i, (n, g) in enumerate([(5, 2), (6, 0), (4, 3), (8, 5)])]
    + [moved_page(i, dx, dy) for i, (dx, dy) in enumerate([(100, 0), (0, 60), (-30, 40)])]
    + [words_page(i, dy, twice) for i, (dy, twice) in enumerate([(-100, False), (60, False), (-200, True), (30, True)])]
    + [words_scrolled_off(0), words_scrolled_off(1)]
    + [list_page(10 + i, 3, dy) for i, dy in enumerate([-10])]
)


def finder(words):
    def find(needle, limit):
        return [TextHit(r, True) for r in (words or {}).get(needle.lower(), [])][:limit]

    return find


def run(page):
    snap = snapshot(page.before)
    built = marking.build(snap, page.marks, 1, finder(page.words_before))
    assert not isinstance(built, tuple), page.name
    moved = marking.reanchor(built, page.after, DISPLAY, finder(page.words_after))
    got = {m["id"]: m["rect"] for m in (moved.message["marks"] if moved else [])}
    results = []
    for mid, want in page.expect.items():
        if mid not in got:
            results.append((page.name, mid, "dropped", mid in page.may_drop))
            continue
        r = got[mid]
        on_target = want is not None and abs(r["x"] - want.x) < 1 and abs(r["y"] - want.y) < 1 and abs(r["width"] - want.width) < 1
        results.append((page.name, mid, "correct" if on_target else "wrong", True))
    # A mark that appears but was not expected at all is wrong too.
    for mid in got:
        if mid not in page.expect:
            results.append((page.name, mid, "wrong", True))
    return results


def test_there_are_thirty_pages():
    assert len(PAGES) == 30


def test_no_mark_ends_up_on_the_wrong_thing():
    wrong = [r for page in PAGES for r in run(page) if r[2] == "wrong"]
    assert wrong == [], wrong


def test_marks_whose_target_is_still_clearly_there_stay_on_it():
    results = [r for page in PAGES for r in run(page)]
    expected_placed = [r for r in results if not r[3]]  # not allowed to drop
    expected_placed += [r for r in results if r[3] and r[2] == "correct"]
    correct = [r for r in expected_placed if r[2] == "correct"]
    rate = len(correct) / len(expected_placed)
    assert rate >= 0.9, (rate, [r for r in expected_placed if r[2] != "correct"])
