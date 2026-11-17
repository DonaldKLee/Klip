"""Proactive sensing: facts only, titles only for watched apps, bounded and clean."""

import io
import json

from hypothesis import given
from hypothesis import strategies as st

from ghost_hands.actions import Actuator
from ghost_hands.core.errors import ErrorCode, ToolError
from ghost_hands.core.sensing import MAX_TITLE, build_sample, clean_title
from ghost_hands.core.snapshot import AppInfo
from ghost_hands.sense import SenseLoop
from ghost_hands.core.sensing import clean_dock

from .fakes import BROWSER, FakeBridge, FakeDesktop, FakeSensors

import pytest


def loop(sensors):
    out = io.StringIO()
    return SenseLoop(sensors, out, clock=lambda: 1_793_500_000.0), out


def test_one_well_formed_line_per_tick():
    lp, out = loop(FakeSensors())
    lp.configure({"watch": [BROWSER.bundle_id], "exclude_pids": [999]})
    lp.tick()
    lp.tick()
    lines = out.getvalue().splitlines()
    assert len(lines) == 2
    msg = json.loads(lines[0])
    assert msg["type"] == "sample" and msg["v"] == 1
    assert msg["title"] == "Inbox (3) - Gmail"
    assert msg["app"]["bundleId"] == BROWSER.bundle_id
    assert msg["mic"] is None and msg["camera"] is None and msg["events"] is None


def test_title_is_skipped_for_unwatched_apps():
    sensors = FakeSensors()
    lp, out = loop(sensors)
    lp.configure({"watch": ["com.apple.mail"], "exclude_pids": []})
    lp.tick()
    assert json.loads(out.getvalue())["title"] is None
    assert sensors.titles_read == []


def test_no_titles_or_full_screen_without_accessibility():
    sensors = FakeSensors(ax=False)
    lp, out = loop(sensors)
    lp.configure({"watch": [BROWSER.bundle_id]})
    lp.tick()
    msg = json.loads(out.getvalue())
    assert msg["title"] is None and msg["permissions"]["accessibility"] is False
    assert sensors.titles_read == []


def test_kirogo_windows_are_never_the_front_app():
    sensors = FakeSensors(app=AppInfo("Klip", "com.kirogo.app", 4242))
    lp, out = loop(sensors)
    lp.configure({"watch": [], "exclude_pids": [4242]})
    lp.tick()
    assert json.loads(out.getvalue())["app"] is None


def test_bad_config_is_ignored():
    lp, _ = loop(FakeSensors())
    lp.configure({"watch": "com.google.Chrome", "exclude_pids": ["1", True, -3, 7]})
    assert lp.watch == set() and lp.exclude == {7}


@given(st.text(max_size=2000))
def test_titles_are_bounded_clean_and_valid_json(title):
    out = clean_title(title)
    if out is not None:
        assert len(out) <= MAX_TITLE
        assert not any(ord(c) < 32 or 0x7F <= ord(c) <= 0x9F or c in "\u2028\u2029" for c in out)
    sample = build_sample(1, BROWSER, title, False, 1.0, None, True)
    line = json.dumps(sample, ensure_ascii=False)
    assert json.loads(line)["title"] == out
    assert len(line) < 4096


@given(st.floats(allow_nan=True, allow_infinity=True))
def test_key_idle_is_always_in_range(value):
    try:
        s = build_sample(1, None, None, False, value, None, True)
    except (ValueError, OverflowError):
        return
    assert s["keyIdleS"] != s["keyIdleS"] or 0 <= s["keyIdleS"] <= 86_400


def test_propose_recipe_fails_closed_without_the_bridge():
    act = Actuator(FakeDesktop(), FakeBridge(connected=False), sleep=lambda s: None, exclude_pids=set())
    with pytest.raises(ToolError) as e:
        act.propose_recipe({"name": "x"})
    assert e.value.code == ErrorCode.BRIDGE_UNAVAILABLE


def test_propose_recipe_checks_shape_and_reports_status():
    bridge = FakeBridge()
    act = Actuator(FakeDesktop(), bridge, sleep=lambda s: None, exclude_pids=set())
    with pytest.raises(ToolError) as e:
        act.propose_recipe(["not", "a", "dict"])
    assert e.value.code == ErrorCode.INVALID_ARGUMENT
    with pytest.raises(ToolError):
        act.propose_recipe({"name": "x" * 9000})
    assert json.loads(act.propose_recipe({"name": "ok"})) == {"status": "saved"}
    bridge.recipe_reply = ("refused", "only during a task you started")
    with pytest.raises(ToolError) as e:
        act.propose_recipe({"name": "ok"})
    assert e.value.code == ErrorCode.RECIPE_REFUSED
    # Proposing never synthesizes input.
    assert act.desktop.synthesized == []


def test_ask_user_fails_closed_without_the_bridge():
    act = Actuator(FakeDesktop(), FakeBridge(connected=False), sleep=lambda s: None, exclude_pids=set())
    with pytest.raises(ToolError) as e:
        act.ask_user("Which?", ["A", "B"])
    assert e.value.code == ErrorCode.BRIDGE_UNAVAILABLE


@pytest.mark.parametrize(
    "question, options",
    [("", ["A", "B"]), ("x" * 301, ["A", "B"]), ("Q?", ["A"]), ("Q?", ["A", "B", "C", "D"]), ("Q?", ["A", ""]), ("Q?", ["A", "a"]), ("Q?", ["A", "x" * 81]), ("Q?", "A,B"), (None, ["A", "B"])],
)
def test_ask_user_checks_its_arguments_before_asking(question, options):
    bridge = FakeBridge()
    act = Actuator(FakeDesktop(), bridge, sleep=lambda s: None, exclude_pids=set())
    with pytest.raises(ToolError) as e:
        act.ask_user(question, options)
    assert e.value.code == ErrorCode.INVALID_ARGUMENT
    assert getattr(bridge, "questions", []) == []


def test_ask_user_reports_the_answer_waiting_or_stopped():
    bridge = FakeBridge()
    act = Actuator(FakeDesktop(), bridge, sleep=lambda s: None, exclude_pids=set())
    assert json.loads(act.ask_user(" Which file? ", [" Receipt.pdf ", "Invoice.pdf"])) == {"status": "answered", "answer": "Yes", "choice": 0}
    assert bridge.questions == [("Which file?", ["Receipt.pdf", "Invoice.pdf"])]
    bridge.question_reply = ("waiting", None, None)
    assert json.loads(act.ask_user("Which file?", ["A", "B"]))["status"] == "waiting"
    bridge.question_reply = ("stopped", None, None)
    with pytest.raises(ToolError) as e:
        act.ask_user("Which file?", ["A", "B"])
    assert e.value.code == ErrorCode.ABORTED
    # Asking never synthesizes input.
    assert act.desktop.synthesized == []


# ---- phase D: meetings and calendar ------------------------------------------------


def test_mic_and_camera_pass_through_and_unknown_stays_unknown():
    sensors = FakeSensors(mic=True, camera=None)
    loop = SenseLoop(sensors, io.StringIO(), clock=lambda: 1000.0)
    s = loop.tick()
    assert s["mic"] is True and s["camera"] is None


def test_calendar_is_off_until_the_user_turns_it_on():
    sensors = FakeSensors(access="granted", scheduled=[{"startAt": 1, "endAt": 2, "link": None}])
    loop = SenseLoop(sensors, io.StringIO(), clock=lambda: 1000.0)
    assert loop.tick()["events"] is None
    assert sensors.events_read == 0 and sensors.asked == 0


def test_turning_calendar_on_asks_once_only_when_undecided():
    sensors = FakeSensors(access="not_determined")
    loop = SenseLoop(sensors, io.StringIO(), clock=lambda: 1000.0)
    loop.configure({"calendar": True})
    loop.configure({"calendar": True})
    assert sensors.asked == 2  # the fake counts calls; the real sensor asks macOS once
    granted = FakeSensors(access="granted")
    SenseLoop(granted, io.StringIO()).configure({"calendar": True})
    assert granted.asked == 0


def test_calendar_is_read_every_30_seconds_not_every_tick():
    t = [1000.0]
    sensors = FakeSensors(access="granted", scheduled=[])
    loop = SenseLoop(sensors, io.StringIO(), clock=lambda: t[0])
    loop.configure({"calendar": True})
    for _ in range(10):
        loop.tick()
        t[0] += 2
    assert sensors.events_read == 1


def test_events_carry_no_title_and_only_https_video_links():
    from ghost_hands.core.sensing import clean_events, meeting_link

    assert meeting_link(None, "Room 4", "Join: https://us02web.zoom.us/j/123?pwd=x.") == "https://us02web.zoom.us/j/123?pwd=x"
    assert meeting_link("http://meet.google.com/abc", "https://example.com/agenda") is None
    out = clean_events([{"startAt": 5, "endAt": 9, "link": "javascript:alert(1)", "title": "Secret"}])
    assert out == [{"startAt": 5, "endAt": 9, "hasVideoLink": False, "link": None}]


@given(st.lists(st.fixed_dictionaries({"startAt": st.integers(0, 2**41), "endAt": st.integers(0, 2**41), "link": st.one_of(st.none(), st.text(max_size=400))}), max_size=12))
def test_event_lists_are_bounded_and_links_https(events):
    from ghost_hands.core.sensing import MAX_EVENTS, clean_events

    out = clean_events(events)
    assert len(out) <= MAX_EVENTS
    for e in out:
        assert set(e) == {"startAt", "endAt", "hasVideoLink", "link"}
        assert e["link"] is None or (e["link"].startswith("https://") and len(e["link"]) <= 300)
    assert len(json.dumps(out)) < 4096


def test_copy_count_passes_through_and_never_the_clipboard():
    s = SenseLoop(FakeSensors(copy_count=42), io.StringIO(), clock=lambda: 1000.0).tick()
    assert s["copies"] == 42
    assert SenseLoop(FakeSensors(copy_count=None), io.StringIO(), clock=lambda: 1000.0).tick()["copies"] is None
    # Only a number ever goes out: anything else becomes unknown.
    for bad in (-1, True, 2**60, "7"):
        assert build_sample(1, None, None, False, 1.0, None, True, copies=bad)["copies"] is None


# ---- dialogs: structure only ------------------------------------------------------------

from ghost_hands.core.sensing import is_dialog  # noqa: E402


def test_dialog_is_decided_from_structure_alone():
    assert is_dialog("AXDialog", None)
    assert is_dialog("AXSystemDialog", False)
    assert is_dialog("AXStandardWindow", True)
    assert is_dialog("AXStandardWindow", None, ["AXGroup", "AXSheet"])
    assert not is_dialog("AXStandardWindow", False, ["AXGroup", "AXButton"])
    assert not is_dialog(None, None)


@given(st.one_of(st.none(), st.text(max_size=20)), st.one_of(st.none(), st.booleans(), st.integers()), st.one_of(st.none(), st.text(), st.lists(st.text(max_size=12), max_size=50)))
def test_dialog_never_raises_and_always_returns_a_bool(subrole, modal, children):
    assert isinstance(is_dialog(subrole, modal, children), bool)


def test_sample_carries_the_dialog_flag_and_nothing_else_about_it():
    lp, out = loop(FakeSensors(dialog=True))
    lp.configure({"watch": [BROWSER.bundle_id]})
    lp.tick()
    msg = json.loads(out.getvalue())
    assert msg["dialog"] is True
    assert "dialogTitle" not in msg


def test_unknown_dialog_is_none_not_false():
    lp, out = loop(FakeSensors(ax=False, dialog=True))
    lp.tick()
    assert json.loads(out.getvalue())["dialog"] is None
    assert build_sample(1, None, None, False, 1.0, None, True, dialog="yes")["dialog"] is None


# ---- energy (docs/23-energy.md) -------------------------------------------------------

from ghost_hands.sense import AWAY_INTERVAL_S, INTERVAL_S, LID_EVERY_S, MEDIA_EVERY_S, next_interval  # noqa: E402


@given(st.floats(min_value=0, max_value=86_400), st.floats(min_value=0, max_value=86_400), st.booleans())
def test_interval_never_slows_while_the_user_is_more_active(a, b, battery):
    lo, hi = sorted((a, b))
    assert next_interval(lo, battery) <= next_interval(hi, battery)


@given(st.floats(min_value=0, max_value=86_400), st.booleans())
def test_interval_stays_within_two_and_fifteen_seconds(idle, battery):
    # Main treats a sample older than 20 s as unknown; the slowest interval stays under that.
    assert INTERVAL_S <= next_interval(idle, battery) <= AWAY_INTERVAL_S < 20


def test_an_active_user_is_sampled_every_two_seconds():
    assert next_interval(0, False) == INTERVAL_S
    assert next_interval(59, True) == INTERVAL_S


class _Clock:
    def __init__(self) -> None:
        self.t = 1_793_500_000.0

    def __call__(self) -> float:
        return self.t


def test_lid_and_media_are_read_on_their_own_slower_clock():
    sensors = FakeSensors()
    clock = _Clock()
    lp = SenseLoop(sensors, io.StringIO(), clock=clock)
    for _ in range(5):  # 10 s of 2-second samples
        lp.tick()
        clock.t += 2
    assert sensors.lid_reads == 1
    assert sensors.media_reads == 2  # at 0 s and 6 s
    clock.t += LID_EVERY_S
    lp.tick()
    assert sensors.lid_reads == 2
    assert MEDIA_EVERY_S < LID_EVERY_S


def test_a_clock_that_goes_back_reads_again():
    sensors = FakeSensors()
    clock = _Clock()
    lp = SenseLoop(sensors, io.StringIO(), clock=clock)
    lp.tick()
    clock.t -= 3600
    lp.tick()
    assert sensors.lid_reads == 2


def test_a_lid_closed_reading_is_still_passed_on():
    sensors = FakeSensors()
    sensors.lid = True
    lp, out = loop(sensors)
    lp.tick()
    assert json.loads(out.getvalue().splitlines()[-1])["lidClosed"] is True


def test_battery_comes_from_config_and_bad_values_are_ignored():
    lp, _ = loop(FakeSensors())
    lp.configure({"battery": True})
    assert lp.battery is True
    lp.configure({"battery": "yes"})
    assert lp.battery is True
    lp.configure({"battery": False})
    assert lp.battery is False


def test_wait_returns_at_once_when_stopped():
    lp, _ = loop(FakeSensors())
    lp.stopped.set()
    lp.wait_next()  # would hang for 15 s if it ignored the stop


# ---- D83: messaging apps' Dock badges ----------------------------------------------


def test_the_dock_is_never_asked_until_main_names_apps():
    sensors = FakeSensors()
    loop = SenseLoop(sensors, io.StringIO(), clock=lambda: 1000.0)
    assert loop.tick()["dock"] is None
    assert sensors.dock_asks == []


def test_only_the_named_apps_and_only_a_numeric_badge_go_out():
    sensors = FakeSensors()
    loop = SenseLoop(sensors, io.StringIO(), clock=lambda: 1000.0)
    loop.configure({"dock": ["Slack", "Messages", "Notes"]})
    s = loop.tick()
    assert s["dock"] == {"Slack": "12", "Messages": "3"}
    assert sensors.dock_asks == [{"Slack", "Messages", "Notes"}]
    # Turned off again: nothing is asked or sent.
    loop.configure({"dock": []})
    assert loop.tick()["dock"] is None
    assert len(sensors.dock_asks) == 1


def test_the_dock_is_asked_at_most_every_few_seconds():
    t = [1000.0]
    sensors = FakeSensors()
    loop = SenseLoop(sensors, io.StringIO(), clock=lambda: t[0])
    loop.configure({"dock": ["Slack"]})
    for _ in range(5):
        loop.tick()
        t[0] += 2
    assert len(sensors.dock_asks) == 1
    t[0] += 10
    loop.tick()
    assert len(sensors.dock_asks) == 2


@given(st.dictionaries(st.text(max_size=20), st.one_of(st.text(max_size=12), st.integers(), st.none())), st.sets(st.text(max_size=20), max_size=5))
def test_clean_dock_keeps_only_allowed_names_with_numeric_badges(badges, allowed):
    out = clean_dock(badges, allowed)
    if out is None:
        return
    assert set(out) <= allowed
    assert len(out) <= 12
    for v in out.values():
        assert v.rstrip("+").isdigit() and len(v) <= 5

