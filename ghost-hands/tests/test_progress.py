"""Remote control's work loop: did the last step work, what to try next, and restarting an app."""

import pytest
from hypothesis import given, strategies as st

from ghost_hands.actions import Actuator
from ghost_hands.core.coords import Rect
from ghost_hands.core.errors import ErrorCode, ToolError
from ghost_hands.core.progress import ACTING_KINDS, GOAL_CHECK, Progress, stuck_advice
from ghost_hands.core.snapshot import AppInfo, RawElement

from .fakes import FakeBridge, FakeDesktop


def btn(label, y=20):
    return RawElement("AXButton", "", label, "", Rect(10, y, 80, 24))


def make(decision="allow", **kw):
    desktop = FakeDesktop(**kw)
    bridge = FakeBridge(decision=decision)
    return Actuator(desktop, bridge, sleep=lambda s: None, exclude_pids=set()), desktop, bridge


# ---- the advice escalates and finally says to stop ---------------------------------------


def test_no_advice_while_things_move():
    assert stuck_advice(0) is None


def test_each_failure_in_a_row_gets_a_different_and_stronger_answer():
    texts = [stuck_advice(n) for n in range(1, 8)]
    assert all(texts)
    assert len(set(texts)) >= 5
    assert "keyboard" in texts[1] and "cmd+w" in texts[2] and "quit_app" in texts[3]
    assert "tell the user" in texts[-1]


@given(st.integers(min_value=-5, max_value=1000))
def test_advice_is_total_and_never_empty_for_a_failure(n):
    out = stuck_advice(n)
    assert (out is None) == (n <= 0)


# ---- the state machine --------------------------------------------------------------------

V1, V2 = (("AXButton", "A", "", 5, 1),), (("AXButton", "B", "", 5, 1),)


def test_unchanged_after_acting_counts_and_a_change_resets():
    p = Progress()
    assert "changed_since_last_look" not in p.looked(V1, "a")  # the first look has nothing to compare with
    p.acted("click")
    out = p.looked(V1, "a")
    assert out["changed_since_last_look"] is False and out["unchanged_in_a_row"] == 1
    p.acted("keys")
    assert p.looked(V1, "a")["unchanged_in_a_row"] == 2
    p.acted("click")
    out = p.looked(V2, "a")
    assert out["changed_since_last_look"] is True and "unchanged_in_a_row" not in out and out["next_step"] == GOAL_CHECK


def test_looking_again_without_acting_never_hides_being_stuck():
    p = Progress()
    p.looked(V1, "a")
    p.acted("click")
    p.looked(V1, "a")
    out = p.looked(V1, "a")
    assert out["unchanged_in_a_row"] == 1 and out["next_step"] != GOAL_CHECK


def test_another_app_in_front_counts_as_a_change():
    p = Progress()
    p.looked(V1, "a")
    p.acted("open_app")
    assert p.looked(V1, "b")["changed_since_last_look"] is True


def test_a_look_that_read_nothing_says_nothing_about_progress():
    p = Progress()
    p.looked(V1, "a")
    p.acted("click")
    out = p.looked((), "a")
    assert "changed_since_last_look" not in out and "unchanged_in_a_row" not in out


def test_only_acting_kinds_count_and_recent_steps_are_capped():
    p = Progress()
    for kind in ("observe", "read_page", "point", "wait", "watch"):
        p.acted(kind)
    assert p.acted_since_look == 0 and "observe" not in ACTING_KINDS
    for i in range(30):
        p.did(f"clicked {i}")
    assert len(p.looked(V1, "a")["recently_tried"]) <= 6


@given(st.lists(st.tuples(st.sampled_from(["click", "keys", "observe"]), st.sampled_from([V1, V2, ()]), st.sampled_from(["a", "b", None])), max_size=60))
def test_the_count_is_never_negative_and_matches_the_advice(steps):
    p = Progress()
    for kind, view, app in steps:
        p.acted(kind)
        out = p.looked(view, app)
        assert p.unchanged >= 0
        assert ("unchanged_in_a_row" in out) == (p.unchanged > 0)
        assert (out["next_step"] == GOAL_CHECK) == (p.unchanged == 0)


# ---- through the actuator ------------------------------------------------------------------


def test_observe_reports_progress_and_the_loop_escalates_when_a_click_does_nothing():
    act, desktop, bridge = make(raw=[btn("Search")])
    first = act.observe().summary["progress"]
    assert first["next_step"] == GOAL_CHECK and "changed_since_last_look" not in first
    snap = act.observe().summary
    act.click_element(snap["snapshot_id"], snap["elements"][0]["id"])
    stuck = act.observe().summary["progress"]
    assert stuck["changed_since_last_look"] is False and stuck["unchanged_in_a_row"] == 1
    assert stuck["recently_tried"]
    snap = act.observe().summary
    act.click_element(snap["snapshot_id"], snap["elements"][0]["id"])
    assert act.observe().summary["progress"]["unchanged_in_a_row"] == 2
    # The screen changes: back to normal.
    desktop.raw = [btn("Results")]
    snap = act.observe().summary
    act.click_element(snap["snapshot_id"], snap["elements"][0]["id"])
    desktop.raw = [btn("Book now")]
    assert act.observe().summary["progress"]["changed_since_last_look"] is True


def test_what_was_typed_is_never_in_the_list_of_what_was_tried():
    act, desktop, bridge = make(raw=[btn("Search")])
    act.type_text("my secret passphrase 12345")
    tried = act.progress.recent
    assert tried and all("secret" not in t and "12345" not in t for t in tried)


# ---- quit_app ---------------------------------------------------------------------------------

PREVIEW = AppInfo("Preview", "com.example.preview", 321)


class Resolving(FakeDesktop):
    def resolve_app(self, name):
        return {"Preview": PREVIEW, "Closed": AppInfo("Closed", "com.example.closed", 0)}.get(name)


def make_q(decision="allow"):
    desktop = Resolving()
    bridge = FakeBridge(decision=decision)
    return Actuator(desktop, bridge, sleep=lambda s: None, exclude_pids=set()), desktop, bridge


def test_quit_asks_the_policy_with_the_force_flag_then_quits():
    act, desktop, bridge = make_q()
    out = act.quit_app("Preview")
    assert bridge.requests[-1] == {"kind": "quit_app", "app": PREVIEW.to_dict(), "force": False}
    assert "quit" in out and desktop.quits == [("com.example.preview", False)]
    act.quit_app("Preview", force=True)
    assert bridge.requests[-1]["force"] is True and desktop.quits[-1] == ("com.example.preview", True)


def test_a_denied_quit_quits_nothing():
    act, desktop, bridge = make_q(decision="deny")
    with pytest.raises(ToolError) as e:
        act.quit_app("Preview")
    assert e.value.code == ErrorCode.POLICY_DENIED and desktop.quits == []


def test_an_app_that_will_not_quit_says_what_to_do_next():
    act, desktop, bridge = make_q()
    desktop.quit_result = False
    out = act.quit_app("Preview")
    assert "still open" in out and "force=true" in out


def test_a_closed_or_unknown_app_is_handled_without_asking():
    act, desktop, bridge = make_q()
    assert "not running" in act.quit_app("Closed")
    with pytest.raises(ToolError) as e:
        act.quit_app("Nope")
    assert e.value.code == ErrorCode.APP_NOT_FOUND
    assert bridge.requests == [] and desktop.quits == []


@pytest.mark.parametrize("bad", ["", "  ", "a/b", 5])
def test_bad_names_are_refused(bad):
    act, desktop, bridge = make_q()
    with pytest.raises(ToolError) as e:
        act.quit_app(bad)
    assert e.value.code == ErrorCode.INVALID_ARGUMENT
    with pytest.raises(ToolError):
        act.quit_app("Preview", force="yes")
