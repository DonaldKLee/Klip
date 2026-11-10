"""watch_screen: frames sampled over time, in memory, look-only, and stoppable by the user."""

import builtins

import pytest
from hypothesis import given, settings, strategies as st

from ghost_hands.actions import Actuator
from ghost_hands.core.errors import ErrorCode, ToolError
from ghost_hands.core.snapshot import AppInfo

from .fakes import FakeBridge, FakeDesktop

PASSWORDS = AppInfo("1Password", "com.1password.1password", 9)


def make(decision="allow", blocked=frozenset({"com.1password.1password"}), exclude=frozenset({4242}), sleep=None, **kw):
    desktop = FakeDesktop(**kw)
    bridge = FakeBridge(decision=decision)
    return Actuator(desktop, bridge, sleep=sleep or (lambda s: None), exclude_pids=set(exclude), blocked_apps=blocked), desktop, bridge


@given(st.integers(2, 12), st.integers(1, 60))
@settings(max_examples=40, deadline=None)
def test_takes_exactly_the_frames_asked_evenly_spaced(frames, seconds):
    act, desktop, bridge = make()
    w = act.watch(frames, seconds)
    assert len(w.frames) == frames == desktop.captures and w.stopped is None
    times = [t for t, _ in w.frames]
    assert times[0] == 0 and times == sorted(times) and abs(times[-1] - seconds) < 1e-6
    assert bridge.requests[-1] == {"kind": "watch", "app": {"name": "Safari", "bundleId": "com.apple.Safari", "pid": 501}, "frames": frames, "seconds": seconds}
    assert [e[2]["elapsedMs"] for e in bridge.progress_events] == [round(t * 1000) for t in times]
    assert bridge.results[-1][1] is True


def test_it_only_looks_and_leaves_klip_out_of_the_frames():
    act, desktop, _ = make()
    act.watch(4, 6)
    assert desktop.synthesized == []
    assert desktop.captured_excluding == {4242}


def test_nothing_is_written_to_disk(monkeypatch):
    opened = []
    real_open = builtins.open
    monkeypatch.setattr(builtins, "open", lambda *a, **k: opened.append(a) or real_open(*a, **k))
    act, _, _ = make()
    act.watch(3, 3)
    assert opened == []


@pytest.mark.parametrize("args", [(1, 10), (0, 10), (5, 0), (121, 10), (5, 601), (True, 10), (5.5, 10), ("5", 10)])
def test_nonsense_is_refused_before_asking(args):
    act, desktop, bridge = make()
    with pytest.raises(ToolError) as err:
        act.watch(*args)
    assert err.value.code == ErrorCode.INVALID_ARGUMENT and bridge.requests == [] and desktop.captures == 0


def test_a_denied_watch_captures_nothing():
    act, desktop, bridge = make(decision="deny")
    bridge.reason = "A watch can take at most 12 frames."
    with pytest.raises(ToolError) as err:
        act.watch(12, 60)
    assert err.value.code == ErrorCode.POLICY_DENIED and desktop.captures == 0


def test_without_screen_recording_permission_it_stops_before_asking():
    act, desktop, bridge = make(perms={"accessibility": True, "screenRecording": False})
    with pytest.raises(ToolError) as err:
        act.watch(3, 3)
    assert err.value.code == ErrorCode.PERMISSION_MISSING and bridge.requests == []


def test_esc_or_stop_returns_the_frames_so_far():
    act, desktop, bridge = make()
    desktop.on_capture = lambda d: bridge.report_abort("user_key") if d.captures == 3 else None
    w = act.watch(8, 14)
    assert w.stopped == "user" and len(w.frames) == 3


def test_moving_the_mouse_does_not_stop_it():
    act, desktop, bridge = make()

    def moved(d):
        if d.captures == 2:
            d.pos = (900.0, 700.0)

    desktop.on_capture = moved
    w = act.watch(8, 14)
    assert w.stopped is None and len(w.frames) == 8
    assert not bridge._abort.is_set()


def test_a_blocked_app_coming_to_the_front_stops_the_watch_before_the_next_frame():
    act, desktop, _ = make()
    desktop.on_capture = lambda d: setattr(d, "active_app", PASSWORDS) if d.captures == 2 else None
    w = act.watch(8, 14)
    assert w.stopped == "blocked_app" and len(w.frames) == 2 and desktop.captures == 2


def test_a_blocked_app_already_in_front_means_no_frames():
    act, desktop, _ = make(active_app=PASSWORDS)
    w = act.watch(4, 6)
    assert w.stopped == "blocked_app" and w.frames == [] and desktop.captures == 0


def test_watch_fails_closed_without_a_bridge():
    desktop = FakeDesktop()
    act = Actuator(desktop, FakeBridge(connected=False), sleep=lambda s: None, exclude_pids=set(), blocked_apps=frozenset())
    with pytest.raises(ToolError) as err:
        act.watch(3, 3)
    assert err.value.code == ErrorCode.BRIDGE_UNAVAILABLE and desktop.captures == 0
