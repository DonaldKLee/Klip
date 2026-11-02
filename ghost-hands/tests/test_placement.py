"""Where an app's windows are, decided from window-server facts."""

from hypothesis import given
from hypothesis import strategies as st

from ghost_hands.core.coords import Rect
from ghost_hands.core.placement import MIN_WINDOW_H, MIN_WINDOW_W, Placement, WindowFact, note, placement

MAIN = Rect(0, 0, 1920, 1080)
LAPTOP = Rect(1920, 532, 1512, 982)
DISPLAYS = [MAIN, LAPTOP]
PID = 42

rects = st.builds(Rect, st.floats(-4000, 4000), st.floats(-2000, 2000), st.floats(0, 3000), st.floats(0, 2000))
windows = st.builds(WindowFact, st.sampled_from([PID, 7]), st.sampled_from([0, 0, 0, 3, 25]), st.sampled_from([1.0, 0.0]), st.booleans(), rects)


@given(st.lists(windows, max_size=12))
def test_here_only_with_a_visible_normal_window_on_some_display(ws):
    where = placement(PID, ws, DISPLAYS)
    mine = [w for w in ws if w.pid == PID and w.on_screen and w.layer == 0 and w.alpha > 0 and w.frame.width >= MIN_WINDOW_W and w.frame.height >= MIN_WINDOW_H]
    if where is Placement.HERE:
        assert mine
    if not mine:
        assert where is Placement.AWAY


@given(st.lists(windows, max_size=12))
def test_other_apps_windows_never_count(ws):
    assert placement(PID, [w for w in ws if w.pid != PID], DISPLAYS) is Placement.AWAY


def test_a_window_on_another_desktop_is_away():
    off = WindowFact(PID, 0, 1.0, False, Rect(0, 0, 1200, 800))
    assert placement(PID, [off], DISPLAYS) is Placement.AWAY
    assert "none of its windows is on this desktop" in note("Google Chrome", Placement.AWAY)


def test_a_window_on_the_second_display_counts():
    # The user's setup: external main display, MacBook screen to its right.
    chrome = WindowFact(PID, 0, 1.0, True, Rect(1920, 565, 1512, 949))
    assert placement(PID, [chrome], DISPLAYS) is Placement.HERE


def test_tooltips_and_popovers_dont_count():
    tip = WindowFact(PID, 0, 1.0, True, Rect(100, 100, 300, 40))
    assert placement(PID, [tip], DISPLAYS) is Placement.AWAY


def test_no_note_when_here():
    assert note("Safari", Placement.HERE) is None
