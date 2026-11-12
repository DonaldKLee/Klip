"""The actuator's safety contract: no input without an allow, fail closed, stop on abort."""

import pytest

from ghost_hands.actions import Actuator
from ghost_hands.core.errors import ErrorCode, ToolError
from ghost_hands.core.keys import parse_combo

from .fakes import BROWSER, FakeBridge, FakeDesktop, button, terminal, text_field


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
    lambda a: a.read_page(),
    lambda a: a.read_document(),
    lambda a: a.watch(3, 3),
    lambda a: a.point_at("s1", "e1", "hi"),
    lambda a: a.save_note("Brief", "text"),
    lambda a: a.click_element("s1", "e1"),
    lambda a: a.click_point("s1", 5, 5),
    lambda a: a.drag("s1", 5, 5, 50, 50),
    lambda a: a.type_text("hello"),
    lambda a: a.press_keys("cmd+a"),
    lambda a: a.scroll("down"),
    lambda a: a.open_app("Finder"),
    lambda a: a.quit_app("Finder"),
    lambda a: a.wait(1),
    lambda a: a.crew_delegate("find the total"),
    lambda a: a.crew_wait(),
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


def test_type_sends_the_text_beside_the_action_for_the_approval_card():
    act, _, bridge = make(focused=text_field("Amount", 10, 10))
    act.type_text("42.10")
    assert bridge.previews == ["42.10"]
    assert "42.10" not in str(bridge.requests[-1])  # the action itself keeps only the length


def test_only_typing_sends_a_preview():
    act, _, bridge = make(focused=text_field("Amount", 10, 10))
    act.press_keys("cmd+a")
    act.scroll("down", 2)
    act.observe()
    assert bridge.previews and all(p is None for p in bridge.previews)


def test_a_password_field_gets_no_request_and_so_no_preview():
    act, _, bridge = make(focused=text_field("Password", 10, 10, secure=True))
    with pytest.raises(ToolError):
        act.type_text("hunter2")
    assert bridge.previews == []


def test_tells_the_policy_when_focus_is_a_terminal():
    act, desktop, bridge = make(focused=terminal())
    bridge.decision = "deny"
    with pytest.raises(ToolError):
        act.type_text("rm -rf ~")
    assert bridge.requests[0]["target"]["terminal"] is True
    assert desktop.synthesized == []


def test_keys_stop_if_focus_turns_out_to_be_a_terminal():
    # The app was behind another when Klip decided, so focus only showed once it came forward.
    act, desktop, bridge = make(focused=None)
    act_focus = iter([None, terminal()])
    desktop.focused_element = lambda pid=None: (next(act_focus), BROWSER)
    with pytest.raises(ToolError) as err:
        act.press_keys("cmd+v")
    assert err.value.code == ErrorCode.TERMINAL
    assert desktop.synthesized == []


def test_waits_for_focus_to_settle_before_the_first_input():
    # Just after activation an app reports no focus at all, for about 60 ms on a real editor.
    act, desktop, bridge = make(focused=None)
    reads = iter([None, None, None, terminal()])
    desktop.focused_element = lambda pid=None: (next(reads), BROWSER)
    with pytest.raises(ToolError) as err:
        act.type_text("ls")
    assert err.value.code == ErrorCode.TERMINAL
    assert desktop.synthesized == []


def test_gives_up_waiting_for_focus_in_an_app_that_never_reports_it():
    act, desktop, bridge = make(focused=None)
    assert act.press_keys("cmd+a") == "pressed cmd+a"
    assert desktop.synthesized == [("press", "cmd+a")]


def test_typing_stops_if_focus_moves_into_a_terminal():
    field = text_field("Notes", 10, 10)
    act, desktop, bridge = make(focused=field)
    seen = iter([field, field, field, terminal()])
    desktop.focused_element = lambda pid=None: (next(seen), BROWSER)
    with pytest.raises(ToolError) as err:
        act.type_text("abcdef")
    assert err.value.code == ErrorCode.TERMINAL
    assert 0 < len(desktop.inputs) < 6


def test_input_with_unreadable_focus_still_names_the_front_app():
    act, desktop, bridge = make(focused=None)
    desktop.focused_element = lambda pid=None: (None, None)
    act.type_text("hi")
    assert bridge.requests[0]["app"]["bundleId"] == BROWSER.bundle_id


def test_password_field_values_are_never_listed():
    from ghost_hands.core.snapshot import RawElement
    from ghost_hands.core.coords import Rect

    secret = RawElement("AXTextField", "AXSecureTextField", "Password", "hunter2", Rect(10, 10, 200, 24))
    act, _, _ = make(raw=[secret])
    obs = act.observe()
    listed = obs.summary["elements"][0]
    assert listed["secure"] is True and "value" not in listed
    assert "hunter2" not in str(obs.summary)


def test_scroll_with_an_element_glides_there_first_and_tells_the_policy_where():
    act, desktop, bridge = make(raw=[button("Messages", 400, 300)])
    sid, eid = observe_and_get(act, "Messages")
    act.scroll("down", 5, sid, eid)
    kinds = [e[0] for e in desktop.inputs]
    assert kinds[-1] == "scroll" and set(kinds[:-1]) == {"move"}
    assert desktop.inputs[-1][1:] == (0, -5)
    action = bridge.requests[-1]
    assert action["kind"] == "scroll" and action["point"] == {"x": desktop.pos[0], "y": desktop.pos[1]}


def test_scroll_with_coordinates_aims_in_screenshot_pixels():
    act, desktop, bridge = make(raw=[button("Save", 100, 100)])
    sid = observe_id(act)
    act.scroll("up", 2, sid, x=300, y=200)
    assert [e[0] for e in desktop.inputs][-1] == "scroll"
    assert bridge.requests[-1]["point"] != {"x": 0, "y": 0}


def test_scroll_without_a_target_keeps_scrolling_under_the_pointer():
    act, desktop, _ = make(raw=[button("Save", 100, 100)])
    act.scroll("down", 2)
    assert [e[0] for e in desktop.inputs] == ["scroll"]


def test_scroll_aim_needs_a_snapshot_and_a_real_element():
    act, desktop, _ = make(raw=[button("Save", 100, 100)])
    with pytest.raises(ToolError) as err:
        act.scroll("down", 2, element_id="e1")
    assert err.value.code == ErrorCode.INVALID_ARGUMENT
    sid = observe_id(act)
    with pytest.raises(ToolError) as err:
        act.scroll("down", 2, sid, "e999")
    assert err.value.code == ErrorCode.UNKNOWN_ELEMENT
    with pytest.raises(ToolError) as err:
        act.scroll("down", 2, sid, x=10)
    assert err.value.code == ErrorCode.INVALID_ARGUMENT
    assert desktop.inputs == []


def test_a_denied_aimed_scroll_never_moves_the_mouse():
    act, desktop, bridge = make(raw=[button("Messages", 400, 300)])
    sid, eid = observe_and_get(act, "Messages")
    bridge.decision = "deny"
    with pytest.raises(ToolError) as err:
        act.scroll("down", 5, sid, eid)
    assert err.value.code == ErrorCode.POLICY_DENIED
    assert desktop.inputs == []


def test_user_moving_the_mouse_does_not_end_the_task():
    """D52: approving a card takes a click, so moving the mouse must not read as taking over."""

    def grab(desktop):
        if len(desktop.inputs) == 3:
            desktop.pos = (900.0, 900.0)  # the user yanks the mouse away

    act, desktop, bridge = make(raw=[button("Save", 600, 600)], on_move=grab)
    sid, eid = observe_and_get(act, "Save")
    act.click_element(sid, eid)
    assert any(e[0] == "click" for e in desktop.inputs)
    assert not bridge._abort.is_set()


def test_stop_still_ends_the_glide():
    def stop(desktop):
        if len(desktop.inputs) == 3:
            bridge.report_abort("stop_button")

    act, desktop, bridge = make(raw=[button("Save", 600, 600)], on_move=stop)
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

    kirogo = AppInfo("Klip", "com.kirogo.app", 900)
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


def test_a_hand_that_keeps_moving_is_waited_for_then_ignored():
    def busy(desktop):
        desktop.pos = (desktop.pos[0] + 5, desktop.pos[1] + 3)

    act, desktop, bridge = make(raw=[button("Save", 600, 600)])
    sid, eid = observe_and_get(act, "Save")
    desktop.on_cursor = busy
    act.click_element(sid, eid)
    assert any(e[0] == "click" for e in desktop.inputs)
    assert not bridge._abort.is_set()


def test_screenshots_leave_out_kirogo_windows():
    desktop = FakeDesktop()
    act = Actuator(desktop, FakeBridge(), sleep=lambda s: None, exclude_pids={900, 901})
    act.observe()
    assert desktop.captured_excluding == {900, 901}


# ---- drag --------------------------------------------------------------------


def observe_id(act):
    return act.observe().summary["snapshot_id"]


def test_drag_presses_moves_held_then_releases_at_the_end():
    act, desktop, bridge = make(raw=[button("Maps", 100, 100), button("Folder", 600, 400)])
    sid = observe_id(act)
    summary = act.drag(sid, 100, 95, 520, 345, hold_ms=1200, duration_ms=300, end_hold_ms=600)
    kinds = [e[0] for e in desktop.inputs]
    down, up = kinds.index("down"), kinds.index("up")
    assert all(k == "move" for k in kinds[:down])
    assert set(kinds[down + 1 : up]) == {"drag"}
    assert kinds[up:] == ["up"] and kinds.count("down") == 1
    assert desktop.inputs[up][1:] == desktop.inputs[up - 1][1:]
    assert summary == "dragged Maps to Folder"
    request = bridge.requests[-1]
    assert request["kind"] == "drag" and request["holdMs"] == 1200 and request["endHoldMs"] == 600
    assert request["target"]["label"] == "Maps" and request["dropTarget"]["label"] == "Folder"
    assert bridge.results[-1][1] is True


def test_drag_with_the_same_point_twice_is_a_press_and_hold():
    act, desktop, _ = make(raw=[button("Maps", 100, 100)])
    summary = act.drag(observe_id(act), 100, 95, 100, 95, hold_ms=1500)
    kinds = [e[0] for e in desktop.inputs]
    assert "drag" not in kinds and kinds[-2:] == ["down", "up"]
    assert summary == "pressed and held Maps"


def test_drag_step_count_is_honoured():
    act, desktop, _ = make()
    act.drag(observe_id(act), 10, 10, 500, 10, duration_ms=200, steps=7)
    assert sum(1 for e in desktop.inputs if e[0] == "drag") == 7


def test_denied_drag_moves_nothing():
    act, desktop, bridge = make()
    sid = observe_id(act)
    bridge.decision = "deny"
    with pytest.raises(ToolError) as err:
        act.drag(sid, 10, 10, 200, 200)
    assert err.value.code == ErrorCode.POLICY_DENIED
    assert desktop.synthesized == []


@pytest.mark.parametrize(
    "kwargs",
    [{"hold_ms": -1}, {"hold_ms": 5001}, {"hold_ms": 1.5}, {"duration_ms": 10}, {"end_hold_ms": True}, {"steps": 1}, {"steps": 301}],
)
def test_drag_rejects_bad_timing_before_asking(kwargs):
    act, desktop, bridge = make()
    sid = observe_id(act)
    asked = len(bridge.requests)
    with pytest.raises(ToolError) as err:
        act.drag(sid, 10, 10, 200, 200, **kwargs)
    assert err.value.code == ErrorCode.INVALID_ARGUMENT
    assert len(bridge.requests) == asked and desktop.synthesized == []


def test_drag_rejects_points_outside_the_screenshot():
    act, desktop, bridge = make()
    sid = observe_id(act)
    asked = len(bridge.requests)
    with pytest.raises(ToolError) as err:
        act.drag(sid, 10, 10, 99_999, 10)
    assert err.value.code == ErrorCode.OUT_OF_BOUNDS
    assert len(bridge.requests) == asked and desktop.synthesized == []


def test_drag_needs_the_latest_snapshot_and_invalidates_it():
    act, _, _ = make()
    sid = observe_id(act)
    act.drag(sid, 10, 10, 200, 200)
    with pytest.raises(ToolError) as err:
        act.drag(sid, 10, 10, 200, 200)
    assert err.value.code == ErrorCode.UNKNOWN_SNAPSHOT


def test_user_moving_the_mouse_mid_drag_does_not_end_it():
    def grab(desktop):
        if sum(1 for e in desktop.inputs if e[0] == "drag") == 3:
            desktop.pos = (900.0, 900.0)  # the user moves the mouse while it is held

    act, desktop, bridge = make(on_move=grab)
    sid = observe_id(act)
    act.drag(sid, 10, 10, 600, 400, duration_ms=500)
    kinds = [e[0] for e in desktop.inputs]
    assert kinds[-1] == "up" and kinds.count("down") == 1
    assert not bridge._abort.is_set()


def test_stop_mid_drag_releases_the_button_where_the_ghost_had_it():
    def stop(desktop):
        if sum(1 for e in desktop.inputs if e[0] == "drag") == 3:
            bridge.report_abort("stop_button")

    act, desktop, bridge = make(on_move=stop)
    sid = observe_id(act)
    with pytest.raises(ToolError) as err:
        act.drag(sid, 10, 10, 600, 400, duration_ms=500)
    assert err.value.code == ErrorCode.ABORTED
    kinds = [e[0] for e in desktop.inputs]
    assert kinds[-1] == "up" and kinds.count("down") == 1
    last_drag = [e for e in desktop.inputs if e[0] == "drag"][-1]
    assert desktop.inputs[-1][1:] == last_drag[1:]


def test_stop_during_the_hold_releases_the_button():
    act, desktop, bridge = make()
    sid = observe_id(act)
    real_mouse_down = desktop.mouse_down

    def press_then_stop(x, y):
        real_mouse_down(x, y)
        bridge.report_abort("stop_button")

    desktop.mouse_down = press_then_stop
    with pytest.raises(ToolError) as err:
        act.drag(sid, 10, 10, 600, 400, hold_ms=1000)
    assert err.value.code == ErrorCode.ABORTED
    kinds = [e[0] for e in desktop.inputs]
    assert "drag" not in kinds and kinds[-2:] == ["down", "up"]


def test_macos_failure_mid_drag_still_releases_the_button():
    act, desktop, bridge = make()
    sid = observe_id(act)

    def broken(x, y):
        raise RuntimeError("CGEventPost failed")

    desktop.drag_to = broken
    with pytest.raises(ToolError) as err:
        act.drag(sid, 10, 10, 600, 400)
    assert err.value.code == ErrorCode.ACTION_FAILED
    assert desktop.inputs[-1][0] == "up"
    assert bridge.results[-1][1] is False


# ---- crew --------------------------------------------------------------------


def test_crew_delegate_sends_a_trimmed_request_and_moves_nothing():
    act, desktop, bridge = make()
    out = act.crew_delegate("  find the invoice total  ", helper=" Wisp ")
    assert bridge.crew_requests[-1] == {"op": "delegate", "task": "find the invoice total", "helper": "Wisp"}
    assert '"job_id": "j1"' in out
    assert desktop.synthesized == []


def test_crew_refusal_is_reported_with_its_reason():
    act, _, bridge = make()
    bridge.crew_reply = (False, None, "Crew mode is off for this task.")
    with pytest.raises(ToolError) as err:
        act.crew_delegate("do it")
    assert err.value.code == ErrorCode.CREW_REFUSED and "Crew mode is off" in err.value.message


@pytest.mark.parametrize("kwargs", [{"job_ids": ["../etc"]}, {"job_ids": ["j"] * 9}, {"timeout_s": 121}, {"timeout_s": -1}, {"timeout_s": 2.5}])
def test_crew_wait_validates_before_asking(kwargs):
    act, _, bridge = make()
    with pytest.raises(ToolError) as err:
        act.crew_wait(**kwargs)
    assert err.value.code == ErrorCode.INVALID_ARGUMENT
    assert not getattr(bridge, "crew_requests", [])


def test_crew_wait_invalidates_the_snapshot():
    act, _, bridge = make()
    sid = act.observe().summary["snapshot_id"]
    bridge.crew_reply = (True, {"all_done": True, "jobs": []}, "")
    act.crew_wait(["j1"], timeout_s=5)
    assert bridge.crew_requests[-1] == {"op": "wait", "jobs": ["j1"], "timeoutS": 5}
    with pytest.raises(ToolError) as err:
        act.click_point(sid, 5, 5)
    assert err.value.code == ErrorCode.UNKNOWN_SNAPSHOT


def test_empty_crew_task_is_rejected():
    act, _, _ = make()
    with pytest.raises(ToolError) as err:
        act.crew_delegate("   ")
    assert err.value.code == ErrorCode.INVALID_ARGUMENT


# ---- apps on other desktops ---------------------------------------------------


def test_open_app_says_when_no_window_reached_this_desktop():
    from ghost_hands.core.placement import Placement

    act, desktop, _ = make()
    desktop.placements[900] = Placement.AWAY
    result = act.open_app("Finder")
    assert "none of its windows is on this desktop" in result
    assert "cmd+n" in result
    # Only the open itself happened: no keys were pressed on the agent's behalf.
    assert [i for i in desktop.inputs if i[0] != "open"] == []


def test_open_app_reports_plainly_when_the_window_is_here():
    act, _, _ = make()
    assert act.open_app("Finder") == "opened Finder"


def test_observe_notes_an_active_app_with_no_window_here():
    from ghost_hands.core.placement import Placement
    from ghost_hands.core.snapshot import AppInfo

    chrome = AppInfo("Google Chrome", "com.google.Chrome", 777)
    act, _, _ = make(active_app=chrome, placements={777: Placement.AWAY})
    summary = act.observe().summary
    assert "Google Chrome is open, but none of its windows is on this desktop" in summary["note"]


def test_observe_has_no_note_when_the_active_app_is_in_view():
    act, _, _ = make()
    assert "note" not in act.observe().summary


@pytest.mark.parametrize("text", ["x\r", "x\r\n", "x\u2028", "x\u0085", "x\v", "x\f", "x\u2029", "x\n"])
def test_every_kind_of_line_break_is_reported_to_the_policy(text):
    act, _, bridge = make(focused=text_field("Amount", 10, 10))
    act.type_text(text)
    assert bridge.requests[-1]["hasNewline"] is True


def test_text_without_a_line_break_is_reported_as_such():
    act, _, bridge = make(focused=text_field("Amount", 10, 10))
    act.type_text("42.10")
    assert bridge.requests[-1]["hasNewline"] is False


def test_keys_stop_if_focus_turns_out_to_be_a_password_field():
    # Same race as the terminal case: the app was behind another when Klip decided, so a
    # password field only shows up as focus once it is in front. Security rule 4.
    act, desktop, bridge = make(focused=None)
    seen = iter([None, text_field("Password", 10, 10, secure=True)])
    desktop.focused_element = lambda pid=None: (next(seen), BROWSER)
    with pytest.raises(ToolError) as err:
        act.press_keys("a")
    assert err.value.code == ErrorCode.SECURE_FIELD
    assert desktop.synthesized == []


@pytest.mark.parametrize("keys", ["a", "return", "tab", "cmd+v", "space"])
def test_no_key_reaches_a_password_field_that_took_focus_late(keys):
    act, desktop, _ = make(focused=None)
    seen = iter([None, text_field("Password", 10, 10, secure=True)])
    desktop.focused_element = lambda pid=None: (next(seen), BROWSER)
    with pytest.raises(ToolError):
        act.press_keys(keys)
    assert desktop.synthesized == []
