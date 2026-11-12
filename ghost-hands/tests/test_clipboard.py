"""Clipboard nudges: a narrow match, nothing else leaves the sensor."""

import json

from hypothesis import given
from hypothesis import strategies as st

from ghost_hands.core.clipboard import KINDS, MAX_COPIED, MAX_SENT, classify_clip, is_concealed
from ghost_hands.core.sensing import build_sample


def kind(text):
    c = classify_clip(text)
    return c["kind"] if c else None


def test_tracking_numbers():
    assert kind("1Z999AA10123456784") == "tracking"
    assert kind("1z999aa10123456784") == "tracking"
    assert kind("9400 1118 9922 3456 7890 12") == "tracking"
    assert kind("TBA123456789012") == "tracking"
    assert classify_clip("1z999aa10123456784")["text"] == "1Z999AA10123456784"


def test_dates_need_a_month_name_or_a_slash_date_with_a_time_shape():
    for t in ["March 5", "Mar 5, 2026 at 3pm", "Friday, March 6 at 2:30 pm", "3/14/2026", "12/5 4pm", "Dec 5th 9am - 10am"]:
        assert kind(t) == "date", t
    for t in ["5", "March", "I will see you March 5 if I can make it", "2026", "12345"]:
        assert kind(t) != "date", t


def test_addresses():
    for t in ["1600 Amphitheatre Pkwy, Mountain View, CA 94043", "221 Baker Street", "500 W 5th Ave, Seattle, WA"]:
        assert kind(t) == "address", t
    for t in ["5 apples", "42 is the answer", "Call 555 1212"]:
        assert kind(t) != "address", t


def test_errors_send_only_the_first_line():
    c = classify_clip("TypeError: Cannot read properties of undefined (reading 'map')\n    at render (app.js:10:5)\n    at foo (bar.js:1:1)")
    assert c == {"kind": "error", "text": "TypeError: Cannot read properties of undefined (reading 'map')"}
    assert kind("fatal: not a git repository (or any of the parent directories): .git") == "error"
    assert kind("Everything went well and nothing failed to build today") != "tracking"


def test_secrets_and_ordinary_text_are_dropped():
    for t in [
        "my password is hunter2 error",
        "Authorization: Bearer abcdef error: failed",
        "-----BEGIN PRIVATE KEY----- error",
        "Meeting notes: we agreed to ship on Friday and review the plan next week.",
        "hello",
        "",
        "   ",
    ]:
        assert classify_clip(t) is None, t


def test_a_long_copy_is_never_considered():
    assert classify_clip("error: failed to build " + "x" * MAX_COPIED) is None
    assert classify_clip("1Z999AA10123456784\n" + "x" * MAX_COPIED) is None


def test_concealed_copies_are_recognised():
    assert is_concealed(["public.utf8-plain-text", "org.nspasteboard.ConcealedType"])
    assert is_concealed(("org.nspasteboard.TransientType",))
    assert not is_concealed(["public.utf8-plain-text"])
    assert not is_concealed(None)


@given(st.one_of(st.none(), st.integers(), st.text(max_size=900), st.binary()))
def test_never_raises_and_never_sends_much(copied):
    c = classify_clip(copied)
    if c is not None:
        assert c["kind"] in KINDS
        assert 0 < len(c["text"]) <= MAX_SENT
        assert not any(ord(ch) < 32 or 0x7F <= ord(ch) <= 0x9F for ch in c["text"])


@given(st.text(max_size=300))
def test_nothing_with_a_secret_word_ever_matches(t):
    c = classify_clip(t + " password")
    assert c is None


def test_the_sample_carries_only_kind_and_text():
    s = build_sample(1, None, None, False, 1.0, None, True, clip={"kind": "tracking", "text": "1Z999AA10123456784"})
    assert s["clip"] == {"kind": "tracking", "text": "1Z999AA10123456784"}
    assert len(json.dumps(s)) < 4096
    for bad in [{"kind": "other", "text": "x"}, {"kind": "error", "text": "x" * 500}, {"kind": "error"}, "str", 5]:
        assert build_sample(1, None, None, False, 1.0, None, True, clip=bad)["clip"] is None
    assert build_sample(1, None, None, False, 1.0, None, True)["clip"] is None


# ---- the sensor loop: off by default, one look per copy ---------------------------------

import io  # noqa: E402

from ghost_hands.sense import SenseLoop  # noqa: E402

from .fakes import FakeSensors  # noqa: E402


def run(sensors, config, copies_after):
    out = io.StringIO()
    lp = SenseLoop(sensors, out, clock=lambda: 1_793_500_000.0)
    lp.configure(config)
    lp.tick()  # the first reading sets the baseline
    for n in copies_after:
        sensors.copy_count = n
        lp.tick()
    return [json.loads(line) for line in out.getvalue().splitlines()]


def test_the_clipboard_is_never_read_unless_main_turned_it_on():
    s = FakeSensors(clip_text="1Z999AA10123456784")
    msgs = run(s, {"watch": []}, [8, 9])
    assert s.clip_reads == 0
    assert all(m["clip"] is None for m in msgs)


def test_a_copy_made_before_it_was_turned_on_is_not_looked_at():
    s = FakeSensors(clip_text="1Z999AA10123456784")
    msgs = run(s, {"watch": [], "clipboard": True}, [])
    assert s.clip_reads == 0 and msgs[0]["clip"] is None


def test_one_look_per_copy_and_only_a_match_is_sent():
    s = FakeSensors(clip_text="1Z999AA10123456784")
    msgs = run(s, {"watch": [], "clipboard": True}, [8, 8, 9])
    assert s.clip_reads == 2
    assert [m["clip"] for m in msgs] == [None, {"kind": "tracking", "text": "1Z999AA10123456784"}, None, {"kind": "tracking", "text": "1Z999AA10123456784"}]


def test_an_ordinary_copy_sends_nothing_at_all():
    s = FakeSensors(clip_text="Some paragraph about my day, nothing to act on here.")
    msgs = run(s, {"watch": [], "clipboard": True}, [8])
    assert s.clip_reads == 1
    assert "paragraph" not in json.dumps(msgs)
    assert msgs[1]["clip"] is None


def test_turning_it_off_stops_reading():
    s = FakeSensors(clip_text="1Z999AA10123456784")
    out = io.StringIO()
    lp = SenseLoop(s, out, clock=lambda: 1_793_500_000.0)
    lp.configure({"watch": [], "clipboard": True})
    lp.tick()
    lp.configure({"clipboard": False})
    s.copy_count = 50
    lp.tick()
    assert s.clip_reads == 0
