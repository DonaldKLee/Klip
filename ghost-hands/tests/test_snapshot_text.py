"""The read-only text snapshot for Klip's "look first when the message is vague" prefetch
(screen-context-rule Layer 2). macOS calls go through FakeDesktop/FakeSensors."""

from ghost_hands.core.coords import Rect
from ghost_hands.core.snapshot import AppInfo, RawElement
from ghost_hands.server import build_snapshot_text

from .fakes import BROWSER, FakeDesktop, FakeSensors, button, text_field


def field_with_value(label: str, value: str) -> RawElement:
    return RawElement("AXTextField", "", label, value, Rect(10, 10, 200, 24))


def test_gathers_visible_text_and_names_the_app_and_window():
    desktop = FakeDesktop(raw=[button("Save", 10, 10), field_with_value("Total", "$171.40")])
    out = build_snapshot_text(desktop, FakeSensors(title="Q3 report — Pages"), exclude=set(), blocked=frozenset())
    assert out["app"] == "Safari"
    assert out["window"] == "Q3 report — Pages"
    assert "Save" in out["text"]
    assert "Total: $171.40" in out["text"]


def test_never_reads_a_secure_field():
    desktop = FakeDesktop(raw=[text_field("Password", 10, 10, secure=True), button("Sign in", 10, 40)])
    out = build_snapshot_text(desktop, FakeSensors(), exclude=set(), blocked=frozenset())
    assert "Password" not in out["text"]
    assert "Sign in" in out["text"]


def test_refuses_a_blocked_front_app():
    desktop = FakeDesktop(active_app=AppInfo("1Password", "com.1password.1password", 777), raw=[button("Vault", 10, 10)])
    out = build_snapshot_text(desktop, FakeSensors(), exclude=set(), blocked=frozenset({"com.1password.1password"}))
    assert out == {"blocked": "1Password"}


def test_accessibility_off_is_an_error_not_text():
    desktop = FakeDesktop(perms={"accessibility": False, "screenRecording": False})
    out = build_snapshot_text(desktop, FakeSensors(ax=False), exclude=set(), blocked=frozenset())
    assert out == {"error": "PERMISSION_MISSING"}


def test_caps_the_text_length():
    big = [button("x" * 100, 10, 10 + i) for i in range(100)]
    out = build_snapshot_text(FakeDesktop(raw=big), FakeSensors(), exclude=set(), blocked=frozenset(), max_chars=300)
    assert len(out["text"]) <= 300


def test_no_front_window_is_empty_not_an_error():
    desktop = FakeDesktop(active_app=BROWSER, raw=[])
    out = build_snapshot_text(desktop, FakeSensors(), exclude=set(), blocked=frozenset())
    assert out["text"] == ""
    assert "error" not in out
