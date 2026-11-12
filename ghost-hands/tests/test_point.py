"""point_at: how an agent with Remote control off shows what to click. The ghost moves, the user clicks; the real mouse and keyboard stay still."""

import pytest

from ghost_hands.actions import MAX_CAPTION_CHARS, Actuator
from ghost_hands.core.errors import ErrorCode, ToolError

from .fakes import FakeBridge, FakeDesktop, button


def make(decision="allow"):
    desktop = FakeDesktop(raw=[button("Share", 100, 200, 80, 28)])
    bridge = FakeBridge(decision=decision)
    return Actuator(desktop, bridge, sleep=lambda s: None, exclude_pids=set()), desktop, bridge


def snap_and_id(act):
    obs = act.observe()
    return obs.summary["snapshot_id"], obs.summary["elements"][0]["id"]


def test_points_with_a_caption_and_touches_no_input():
    act, desktop, bridge = make()
    sid, eid = snap_and_id(act)
    out = act.point_at(sid, eid, "  Click   Share  ")
    req = bridge.requests[-1]
    assert req["kind"] == "point" and req["caption"] == "Click Share" and req["point"] == {"x": 140.0, "y": 214.0}
    assert bridge.progress_events[-1][1] == "moving" and bridge.progress_events[-1][2]["to"] == {"x": 140.0, "y": 214.0}
    assert out == "pointed at Share"
    assert desktop.synthesized == []  # no move, no click, no key


def test_a_long_caption_is_cut():
    act, _, bridge = make()
    sid, eid = snap_and_id(act)
    act.point_at(sid, eid, "x" * 500)
    assert len(bridge.requests[-1]["caption"]) == MAX_CAPTION_CHARS


def test_denied_pointing_does_nothing():
    act, desktop, bridge = make()
    sid, eid = snap_and_id(act)
    bridge.decision = "deny"
    with pytest.raises(ToolError) as err:
        act.point_at(sid, eid, "hi")
    assert err.value.code == ErrorCode.POLICY_DENIED
    assert desktop.synthesized == [] and not any(e[1] == "moving" for e in bridge.progress_events)


def test_unknown_element_and_bad_caption():
    act, _, bridge = make()
    sid, _ = snap_and_id(act)
    n = len(bridge.requests)
    with pytest.raises(ToolError) as err:
        act.point_at(sid, "e999", "x")
    assert err.value.code == ErrorCode.UNKNOWN_ELEMENT
    with pytest.raises(ToolError):
        act.point_at(sid, "e1", 5)  # type: ignore[arg-type]
    assert len(bridge.requests) == n
