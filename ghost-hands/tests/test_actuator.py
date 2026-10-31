"""The actuator's safety contract: no input without an allow, fail closed, stop on abort."""

import pytest

from ghost_hands.actions import Actuator
from ghost_hands.core.errors import ErrorCode, ToolError
from ghost_hands.core.keys import parse_combo

from .fakes import FakeBridge, FakeDesktop, button, text_field


def make(decision="allow", connected=True, **desktop_kwargs):
    desktop = FakeDesktop(**desktop_kwargs)
    bridge = FakeBridge(decision=decision, connected=connected)
    return Actuator(desktop, bridge, sleep=lambda s: None, exclude_pids=set()), desktop, bridge


def observe_and_get(act, label):
    obs = act.observe()
    element = next(e for e in obs.summary["elements"] if e["label"] == label)
    return obs.summary["snapshot_id"], element["id"]


ALL_TOOLS = [
    lambda a: a.observe(),
    lambda a: a.click_element("s1", "e1"),
    lambda a: a.click_point("s1", 5, 5),
    lambda a: a.type_text("hello"),
    lambda a: a.press_keys("cmd+a"),
    lambda a: a.scroll("down"),
    lambda a: a.open_app("Finder"),
    lambda a: a.wait(1),
]


@pytest.mark.parametrize("tool", ALL_TOOLS)
def test_every_tool_fails_closed_without_a_bridge(tool):
    act, desktop, _ = make(connected=False, raw=[button("OK", 100, 100)])
    with pytest.raises(ToolError) as err:
        tool(act)
    assert err.value.code == ErrorCode.BRIDGE_UNAVAILABLE
    assert desktop.synthesized == []


def test_denied_click_moves_nothing():
    act, desktop, bridge = make(raw=[button("Submit", 100, 100)])
    sid, eid = observe_and_get(act, "Submit")
    bridge.decision, bridge.reason = "deny", "Submit needs approval and the user said no"
    with pytest.raises(ToolError) as err:
        act.click_element(sid, eid)
    assert err.value.code == ErrorCode.POLICY_DENIED
    assert desktop.synthesized == []


def test_allowed_click_glides_then_clicks_the_element_centre():
    act, desktop, bridge = make(raw=[button("Save", 100, 200, 80, 28)])
    sid, eid = observe_and_get(act, "Save")
    act.click_element(sid, eid)
    assert desktop.inputs[-1] == ("click", 140.0, 214.0, "left", 1)
    assert all(e[0] == "move" for e in desktop.inputs[:-1])
    phases = [p[1] for p in bridge.progress_events]
    assert phases.index("moving") < phases.index("acting")
    assert bridge.requests[-1]["target"]["label"] == "Save"


def test_snapshot_is_stale_after_a_click():
    act, desktop, _ = make(raw=[button("Save", 100, 200)])
    sid, eid = observe_and_get(act, "Save")
    act.click_element(sid, eid)
    with pytest.raises(ToolError) as err:
        act.click_element(sid, eid)
    assert err.value.code == ErrorCode.UNKNOWN_SNAPSHOT


def test_old_snapshot_id_is_rejected():
    act, _, _ = make(raw=[button("Save", 100, 200)])
    old, eid = observe_and_get(act, "Save")
    act.observe()
    with pytest.raises(ToolError) as err:
        act.click_element(old, eid)
    assert err.value.code == ErrorCode.STALE_SNAPSHOT


def test_never_types_into_a_password_field():
    act, desktop, bridge = make(focused=text_field("Password", 10, 10, secure=True))
    with pytest.raises(ToolError) as err:
        act.type_text("hunter2")
    assert err.value.code == ErrorCode.SECURE_FIELD
    assert bridge.requests == []
    assert desktop.synthesized == []


def test_password_field_values_are_never_listed():
    from ghost_hands.core.snapshot import RawElement
    from ghost_hands.core.coords import Rect

    secret = RawElement("AXTextField", "AXSecureTextField", "Password", "hunter2", Rect(10, 10, 200, 24))
    act, _, _ = make(raw=[secret])
    obs = act.observe()
    listed = obs.summary["elements"][0]
    assert listed["secure"] is True and "value" not in listed
    assert "hunter2" not in str(obs.summary)


def test_user_moving_the_mouse_aborts_the_glide():
    def grab(desktop):
        if len(desktop.inputs) == 3:
            desktop.pos = (900.0, 900.0)  # the user yanks the mouse away

    act, desktop, _ = make(raw=[button("Save", 600, 600)], on_move=grab)
    sid, eid = observe_and_get(act, "Save")
    with pytest.raises(ToolError) as err:
        act.click_element(sid, eid)
    assert err.value.code == ErrorCode.ABORTED
    assert not any(e[0] == "click" for e in desktop.inputs)


def test_after_abort_every_tool_refuses():
    act, desktop, bridge = make(raw=[button("Save", 100, 100)])
    bridge.report_abort("user_key")
    with pytest.raises(ToolError) as err:
        act.observe()
    assert err.value.code == ErrorCode.ABORTED


def test_typing_reports_length_and_newlines_but_not_text():
    act, _, bridge = make(focused=text_field("Amount", 10, 10))
    act.type_text("42.10\n")
    req = bridge.requests[-1]
    assert req["textLength"] == 6 and req["hasNewline"] is True
    assert "42.10" not in str(req)


def test_key_combo_is_canonical_in_the_request():
    act, desktop, bridge = make()
    act.press_keys("Command + Shift + N")
    assert bridge.requests[-1]["keys"] == "cmd+shift+n"
    assert desktop.inputs[-1] == ("press", parse_combo("cmd+shift+n").format())


def test_keys_go_to_the_work_app_even_when_kirogo_has_focus():
    from ghost_hands.core.snapshot import AppInfo

    kirogo = AppInfo("KiroGo", "com.kirogo.app", 900)
    act, desktop, bridge = make(raw=[button("Save", 100, 100)], focused=text_field("Message", 10, 10), focused_app=kirogo, kirogo_focus=button("Approve", 5, 5), front=900)
    act.observe()  # the ghost is working in Safari
    act.press_keys("return")
    req = bridge.requests[-1]
    assert req["app"]["bundleId"] == "com.apple.Safari"
    assert req["target"]["label"] == "Message"
    # And Safari was brought back to the front before the key was pressed.
    assert desktop.activations == [501]
    assert desktop.inputs[-1] == ("press", "return")


def test_click_waits_for_a_drifting_cursor_to_settle():
    drift = {"n": 0}

    def settle(desktop):
        if drift["n"] < 2:  # a trackpad coasting for two readings after Approve
            drift["n"] += 1
            desktop.pos = (desktop.pos[0] + 4, desktop.pos[1])

    act, desktop, _ = make(raw=[button("Save", 600, 600)])
    sid, eid = observe_and_get(act, "Save")
    desktop.on_cursor = settle
    act.click_element(sid, eid)
    assert desktop.inputs[-1][0] == "click"


def test_a_hand_that_keeps_moving_aborts_before_any_input():
    def busy(desktop):
        desktop.pos = (desktop.pos[0] + 5, desktop.pos[1] + 3)

    act, desktop, _ = make(raw=[button("Save", 600, 600)])
    sid, eid = observe_and_get(act, "Save")
    desktop.on_cursor = busy
    with pytest.raises(ToolError) as err:
        act.click_element(sid, eid)
    assert err.value.code == ErrorCode.ABORTED
    assert desktop.synthesized == []


def test_screenshots_leave_out_kirogo_windows():
    desktop = FakeDesktop()
    act = Actuator(desktop, FakeBridge(), sleep=lambda s: None, exclude_pids={900, 901})
    act.observe()
    assert desktop.captured_excluding == {900, 901}
