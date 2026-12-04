"""Doodle marks: placed from the snapshot, never from the model's numbers; secure fields refused."""

import pytest
from hypothesis import given, strategies as st

from ghost_hands.actions import Actuator
from ghost_hands.core import marks as marking
from ghost_hands.core.coords import DisplayGeometry, ImageGeometry, Rect
from ghost_hands.core.errors import ErrorCode, ToolError
from ghost_hands.core.snapshot import Element, RawElement, Snapshot

from .fakes import FakeBridge, FakeDesktop


def el(i, x=10.0, y=20.0, secure=False):
    r = Rect(x, y, 100.0, 30.0)
    return Element(id=f"e{i}", role="AXButton", label="b", value="", secure=secure, enabled=True, frame_pt=r, frame_px=r)


def build(s, marks):
    r = marking.build(s, marks)
    return (None, r[1]) if isinstance(r, tuple) else (r.message, r.unplaced)


def snap(elements, origin=(0.0, 0.0)):
    d = DisplayGeometry(1000, 800, origin[0], origin[1], 2.0)
    return Snapshot(id="s1", display=d, image=ImageGeometry(2000, 1600), app=None, elements={e.id: e for e in elements})


def test_marks_are_placed_from_the_snapshot_relative_to_the_display():
    msg, unplaced = build(snap([el(1, 110, 120)], origin=(100.0, 100.0)), [{"kind": "circle", "element": "e1"}])
    assert unplaced == []
    assert msg["marks"][0]["rect"] == {"x": 10.0, "y": 20.0, "width": 100.0, "height": 30.0}
    assert msg["window"] == {"x": 100.0, "y": 100.0, "width": 1000, "height": 800}


def test_a_secure_field_and_an_unknown_element_are_not_placed_but_others_are():
    s = snap([el(1), el(2, secure=True)])
    msg, unplaced = build(s, [{"kind": "circle", "element": "e2"}, {"kind": "box", "element": "e9"}, {"kind": "box", "element": "e1"}])
    assert [m["id"] for m in msg["marks"]] == ["m3"]
    assert len(unplaced) == 2 and "secure" in unplaced[0]


def test_nothing_placed_means_no_message():
    msg, unplaced = build(snap([el(2, secure=True)]), [{"kind": "circle", "element": "e2"}])
    assert msg is None and unplaced


def test_an_arrow_points_at_the_other_elements_center():
    msg, _ = build(snap([el(1), el(2, 200, 300)]), [{"kind": "arrow", "element": "e1", "to_element": "e2"}])
    # The head stops at the target's edge (a few points short of it), not at its middle.
    to = msg["marks"][0]["to"]
    assert 200 <= to["x"] <= 300 and 285 < to["y"] < 300  # just above the target's top edge


@pytest.mark.parametrize("bad", [None, [], "x", [1], [{"kind": "scribble", "element": "e1"}], [{"kind": "note", "element": "e1"}], [{"kind": "badge", "element": "e1", "n": 0}], [{"kind": "circle", "element": "e1"}] * 13])
def test_a_bad_list_is_refused_whole(bad):
    with pytest.raises(ValueError):
        build(snap([el(1)]), bad)


@given(st.text(min_size=1, max_size=2000).filter(lambda s: s.strip()))
def test_text_is_capped(text):
    msg, _ = build(snap([el(1)]), [{"kind": "note", "element": "e1", "text": text}, {"kind": "circle", "element": "e1", "text": text}])
    assert len(msg["marks"][0]["text"]) <= marking.MAX_NOTE_CHARS
    assert len(msg["marks"][1]["text"]) <= marking.MAX_LABEL_CHARS


def test_the_tool_sends_only_display_messages_and_asks_for_no_decision():
    bridge = FakeBridge()
    desktop = FakeDesktop()
    a = Actuator(desktop, bridge, sleep=lambda s: None, exclude_pids=set())
    a.mark_watch = False
    d = desktop.display()
    a.snapshots.add(d, ImageGeometry(100, 100), None, [el(1)])
    out = a.mark_screen("s1", [{"kind": "circle", "element": "e1"}])
    assert "Marked 1 item" in out
    assert bridge.requests == [] and len(bridge.doodles) == 1
    a.clear_marks()
    assert bridge.doodles[-1] is None


def first_set_window_id():
    """The window id of the first mark set a fresh ghost-hands process (a new chat) sends."""
    bridge = FakeBridge()
    desktop = FakeDesktop()
    a = Actuator(desktop, bridge, sleep=lambda s: None, exclude_pids=set())
    a.mark_watch = False
    a.snapshots.add(desktop.display(), ImageGeometry(100, 100), None, [el(1)])
    a.mark_screen("s1", [{"kind": "circle", "element": "e1"}])
    return bridge.doodles[-1]["windowId"]


def test_each_chat_sends_its_first_marks_under_a_new_window_id():
    # Klip hides a set the user cleared by its window id. Snapshot ids and revisions start over in every
    # process, so without a per-run part every chat's first set was "s1.1" and stayed hidden after one clear.
    first, second = first_set_window_id(), first_set_window_id()
    assert first != second
    assert first.endswith(".s1.1") and second.endswith(".s1.1")
    assert len(first) <= 80


def test_the_run_prefixes_the_window_id_and_is_optional():
    s = snap([el(1)])
    with_run = marking.build(s, [{"kind": "circle", "element": "e1"}], 3, run="ab12cd34")
    without = marking.build(s, [{"kind": "circle", "element": "e1"}], 3)
    assert with_run.message["windowId"] == "ab12cd34.s1.3"
    assert without.message["windowId"] == "s1.3"


def test_a_stale_snapshot_is_refused():
    a = Actuator(FakeDesktop(), FakeBridge(), sleep=lambda s: None, exclude_pids=set())
    with pytest.raises(ToolError) as e:
        a.mark_screen("s1", [{"kind": "circle", "element": "e1"}])
    assert e.value.code == ErrorCode.UNKNOWN_SNAPSHOT


# ---- re-anchoring ----------------------------------------------------------

DISPLAY = DisplayGeometry(1000, 800, 0.0, 0.0, 2.0)


def raw(label, y, role="AXButton", secure=False):
    return RawElement(role=role, subrole="AXSecureTextField" if secure else "", label=label, value="", frame=Rect(10.0, y, 100.0, 30.0))


def placed_for(*raws):
    els = [Element(id=f"e{i + 1}", role=r.role, label=r.label, value="", secure=r.secure, enabled=True, frame_pt=r.frame, frame_px=r.frame) for i, r in enumerate(raws)]
    result = marking.build(snap(els), [{"kind": "circle", "element": f"e{i + 1}"} for i in range(len(els))])
    assert not isinstance(result, tuple)
    return result


def test_marks_follow_their_elements_after_a_scroll():
    p = placed_for(raw("Sign up", 100), raw("Pricing", 200))
    moved = marking.reanchor(p, [raw("Sign up", 60), raw("Pricing", 160)], DISPLAY)
    assert [m["rect"]["y"] for m in moved.message["marks"]] == [60, 160]
    assert moved.message["windowId"] == p.message["windowId"]


def test_a_mark_whose_element_scrolled_away_is_dropped_the_rest_stay():
    p = placed_for(raw("Sign up", 100), raw("Pricing", 200))
    moved = marking.reanchor(p, [raw("Pricing", 150)], DISPLAY)
    assert [m["id"] for m in moved.message["marks"]] == ["m2"]
    assert marking.reanchor(p, [], DISPLAY) is None


def test_an_ambiguous_label_is_dropped_not_guessed():
    p = placed_for(raw("Reply", 100))
    assert marking.reanchor(p, [raw("Reply", 90), raw("Reply", 110)], DISPLAY) is None


def test_a_secure_field_is_never_matched():
    p = placed_for(raw("Email", 100, role="AXTextField"))
    assert marking.reanchor(p, [raw("Email", 100, role="AXTextField", secure=True)], DISPLAY) is None


def test_marks_leaving_the_display_are_dropped():
    p = placed_for(raw("Sign up", 100))
    assert marking.reanchor(p, [raw("Sign up", 5000)], DISPLAY) is None


class Sent(list):
    pass


def watcher(p, views, front=lambda: True):
    sent = Sent()
    t = [0.0]
    it = iter(views)
    w = marking.MarkWatcher(p, DISPLAY, read=lambda: next(it), front_ok=front, send=sent.append, clock=lambda: t[0])
    return w, sent, t


def test_the_watcher_sends_only_when_the_view_changed():
    p = placed_for(raw("Sign up", 100))
    w, sent, _ = watcher(p, [[raw("Sign up", 100)], [raw("Sign up", 100)], [raw("Sign up", 70)]])
    w.step(); w.step()
    assert sent == []
    w.step()
    assert sent[-1]["marks"][0]["rect"]["y"] == 70


def test_the_watcher_keeps_marks_until_the_marked_app_has_been_in_front():
    # Right after a draw the marked app may not be frontmost yet (focus settling, Klip's own
    # surface). The marks must NOT be dropped then, or they vanish the instant they appear.
    p = placed_for(raw("Sign up", 100))
    w, sent, _ = watcher(p, [[raw("Sign up", 100)], [raw("Sign up", 100)]], front=lambda: False)
    w.step(); w.step()
    assert sent == [] and not w.done


def test_the_watcher_clears_marks_when_another_app_comes_to_the_front_and_then_stops():
    # Once the marked app has been in front, a switch away drops the marks.
    p = placed_for(raw("Sign up", 100))
    front = [True]
    w, sent, _ = watcher(p, [[raw("Sign up", 100)], [raw("Sign up", 100)]], front=lambda: front[0])
    w.step()  # baseline, app in front
    assert sent == []
    front[0] = False
    w.step()  # app switched away
    assert sent == [None] and w.done
    w.step()
    assert sent == [None]


def test_the_watcher_stops_after_its_time():
    p = placed_for(raw("Sign up", 100))
    w, sent, t = watcher(p, [[raw("Sign up", 100)], [raw("Sign up", 50)]])
    t[0] = marking.WATCH_S + 1
    w.step()
    assert w.done and sent == []
