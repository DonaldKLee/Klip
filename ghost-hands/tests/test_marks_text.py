"""Marks on quoted words, and the call flag."""

from ghost_hands.core import marks as marking
from ghost_hands.core.coords import DisplayGeometry, ImageGeometry, Rect
from ghost_hands.core.snapshot import Snapshot, TextHit

D = DisplayGeometry(1000, 800, 100.0, 50.0, 2.0)
SNAP = Snapshot("s9", D, ImageGeometry(1000, 800), None, {})


def find(table):
    return lambda needle, limit: table.get(needle, [])[:limit]


def test_words_are_marked_where_macos_says_they_are_relative_to_the_display():
    built = marking.build(SNAP, [{"kind": "highlight", "text_match": "total due"}], 1, find({"total due": [TextHit(Rect(300, 250, 80, 18), True)]}))
    assert built.message["marks"][0]["rect"] == {"x": 200.0, "y": 200.0, "width": 80, "height": 18}
    assert built.message["marks"][0]["label"] == "total due"


def test_a_phrase_in_several_places_marks_each_with_its_own_id():
    hits = [TextHit(Rect(300, 250, 80, 18), True), TextHit(Rect(300, 450, 80, 18), True)]
    built = marking.build(SNAP, [{"kind": "highlight", "text_match": "x"}], 1, find({"x": hits}))
    assert [m["id"] for m in built.message["marks"]] == ["m1.1", "m1.2"]


def test_a_whole_line_fallback_says_so():
    built = marking.build(SNAP, [{"kind": "underline", "text_match": "x"}], 1, find({"x": [TextHit(Rect(300, 250, 400, 18), False)]}))
    assert built.message["marks"][0]["label"].endswith("(whole line)")


def test_words_that_are_not_on_screen_are_reported_not_drawn():
    msg, unplaced = marking.build(SNAP, [{"kind": "highlight", "text_match": "nowhere"}], 1, find({}))
    assert msg is None and "not visible" in unplaced[0]


def test_an_arrow_cannot_use_text_match():
    import pytest

    with pytest.raises(ValueError):
        marking.build(SNAP, [{"kind": "arrow", "text_match": "x"}], 1, find({"x": [TextHit(Rect(300, 250, 8, 8), True)]}))


def test_the_call_flag_is_carried_only_when_true():
    hits = {"x": [TextHit(Rect(300, 250, 80, 18), True)]}
    assert "call" not in marking.build(SNAP, [{"kind": "note", "text_match": "x", "text": "hi"}], 1, find(hits)).message
    assert marking.build(SNAP, [{"kind": "note", "text_match": "x", "text": "hi"}], 1, find(hits), call=True).message["call"] is True


def test_the_tool_reports_a_call_from_the_desktop_without_reading_anything_else():
    from ghost_hands.actions import Actuator

    from .fakes import FakeBridge, FakeDesktop

    desktop = FakeDesktop(call=True)
    bridge = FakeBridge()
    a = Actuator(desktop, bridge, sleep=lambda s: None, exclude_pids=set())
    a.mark_watch = False
    a.snapshots.add(desktop.display(), ImageGeometry(100, 100), None, [])
    a.mark_screen("s1", [{"kind": "note", "element": "e1", "text": "x"}])  # nothing placed: no message, no crash
    assert bridge.doodles == []
