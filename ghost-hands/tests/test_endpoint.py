from hypothesis import given, strategies as st

from ghost_hands.core.endpoint import MAX_FLOOR, EndpointConfig, Endpointer, Event

CFG = EndpointConfig()
FRAMES_PER_S = round(1 / CFG.frame_s)
LOUD, QUIET = 0.2, 0.0005


def run(levels, config=CFG):
    ep = Endpointer(config)
    out = []
    for v in levels:
        out.append(ep.feed(v))
    return ep, out


def test_speech_then_pause_ends_once():
    levels = [QUIET] * 10 + [LOUD] * 40 + [QUIET] * 60
    ep, events = run(levels)
    assert events.count(Event.STARTED) == 1
    assert events.count(Event.ENDED) == 1
    assert events.index(Event.STARTED) < events.index(Event.ENDED)
    assert ep.done


def test_silence_gives_up_after_wait():
    _, events = run([QUIET] * (FRAMES_PER_S * 12))
    assert Event.GAVE_UP in events
    assert Event.STARTED not in events


def test_a_click_is_not_speech():
    # One loud frame (30 ms) is under the minimum speech length.
    _, events = run([QUIET] * 10 + [LOUD] + [QUIET] * 40)
    assert Event.STARTED not in events


def test_warm_up_zeros_do_not_set_the_floor():
    # A real Mac: zeros for a moment, then a room at 0.0008 with words at 0.0035.
    levels = [0.0] * 15 + [0.0008] * 30 + [0.0035] * 40 + [0.0008] * 60
    _, events = run(levels)
    assert events.index(Event.STARTED) > 45
    assert Event.ENDED in events


@given(st.floats(min_value=0, max_value=MAX_FLOOR))
def test_steady_background_noise_is_not_speech(level):
    # A fan or a hum: constant at any loudness, so it becomes the floor.
    _, events = run([level] * (FRAMES_PER_S * 12))
    assert Event.STARTED not in events


def test_soft_voice_on_a_quiet_mac_is_speech():
    # Levels measured on a MacBook hearing its own speaker: floor ~0.0008, words ~0.0035.
    levels = [0.0008] * 30 + [0.0035] * 40 + [0.0008] * 60
    _, events = run(levels)
    assert Event.STARTED in events and Event.ENDED in events


def test_a_word_during_calibration_does_not_raise_the_floor_much():
    levels = [0.001] * 5 + [0.05] * 3 + [0.001] * 20 + [0.01] * 20 + [0.001] * 60
    _, events = run(levels)
    assert Event.STARTED in events


def test_long_talking_is_cut_at_max():
    cfg = EndpointConfig(max_s=2.0, wait_s=8.0)
    _, events = run([LOUD] * (FRAMES_PER_S * 4), cfg)
    assert Event.MAX_LENGTH in events


@given(st.lists(st.one_of(st.floats(min_value=-1, max_value=2), st.just(float("nan"))), max_size=3000))
def test_never_raises_and_one_end_event_at_most(levels):
    ep, events = run(levels)
    ends = [e for e in events if e in (Event.ENDED, Event.GAVE_UP, Event.MAX_LENGTH)]
    assert len(ends) <= 1
    # Nothing but NONE after the end.
    if ends:
        after = events[events.index(ends[0]) + 1 :]
        assert all(e is Event.NONE for e in after)
        assert ep.done


@given(st.lists(st.floats(min_value=0, max_value=1, allow_nan=False), max_size=2000))
def test_ended_only_after_started(levels):
    _, events = run(levels)
    if Event.ENDED in events:
        assert Event.STARTED in events
        assert events.index(Event.STARTED) < events.index(Event.ENDED)
