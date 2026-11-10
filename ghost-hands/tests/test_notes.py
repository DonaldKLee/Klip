"""save_note: ghost-hands asks Klip to write a note and never touches a file itself (D43)."""

import ast
import builtins
from pathlib import Path

import pytest
from hypothesis import given, strategies as st

from ghost_hands.actions import MAX_NOTE_BYTES, Actuator
from ghost_hands.core.errors import ErrorCode, ToolError

from .fakes import FakeBridge, FakeDesktop

SRC = Path(__file__).resolve().parents[1] / "src" / "ghost_hands"


def make(decision="allow", connected=True):
    desktop = FakeDesktop()
    bridge = FakeBridge(decision=decision, connected=connected)
    return Actuator(desktop, bridge, sleep=lambda s: None, exclude_pids=set()), desktop, bridge


def test_asks_klip_with_the_size_and_sends_the_text_beside_the_action():
    act, desktop, bridge = make()
    out = act.save_note("Build brief", "# Hello é", "md")
    request = bridge.requests[-1]
    assert request == {"kind": "save", "app": None, "name": "Build brief", "format": "md", "bytes": len("# Hello é".encode())}
    assert bridge.previews[-1] == "# Hello é"
    assert "Hello" not in str(request)
    assert out == "saved Saved.md (10 bytes)" and bridge.results[-1][1] is True
    assert desktop.synthesized == []


@given(st.one_of(st.just(""), st.just("   "), st.text(min_size=121, max_size=200)))
def test_a_bad_title_asks_nothing(title):
    act, _, bridge = make()
    with pytest.raises(ToolError) as err:
        act.save_note(title, "text")
    assert err.value.code == ErrorCode.INVALID_ARGUMENT and bridge.requests == []


def test_bad_formats_empty_and_oversized_notes_ask_nothing():
    act, _, bridge = make()
    for args in [("t", "x", "html"), ("t", "", "md"), ("t", "  \n", "md"), ("t", "a" * (MAX_NOTE_BYTES + 1), "md"), ("t", "é" * (MAX_NOTE_BYTES // 2 + 1), "txt")]:
        with pytest.raises(ToolError) as err:
            act.save_note(*args)
        assert err.value.code == ErrorCode.INVALID_ARGUMENT
    assert bridge.requests == []
    act.save_note("t", "a" * MAX_NOTE_BYTES)  # exactly the cap is fine


def test_a_denied_note_is_a_policy_denial_and_reports_no_result():
    act, _, bridge = make(decision="deny")
    bridge.reason = "The user declined this action."
    with pytest.raises(ToolError) as err:
        act.save_note("t", "text")
    assert err.value.code == ErrorCode.POLICY_DENIED and bridge.results == []


def test_without_a_bridge_it_fails_closed():
    act, _, bridge = make(connected=False)
    with pytest.raises(ToolError) as err:
        act.save_note("t", "text")
    assert err.value.code == ErrorCode.BRIDGE_UNAVAILABLE and bridge.requests == []


def test_it_never_opens_a_file(monkeypatch):
    opened = []
    real_open = builtins.open
    monkeypatch.setattr(builtins, "open", lambda *a, **k: opened.append(a) or real_open(*a, **k))
    act, _, _ = make()
    act.save_note("t", "text")
    assert opened == []


def test_the_save_code_has_no_file_calls():
    tree = ast.parse((SRC / "actions.py").read_text())
    fn = next(n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef) and n.name == "save_note")
    banned = {"open", "write_text", "write_bytes", "mkdir", "makedirs", "Path", "rename", "replace", "remove", "unlink", "symlink"}
    for node in ast.walk(fn):
        if isinstance(node, ast.Call):
            callee = node.func.attr if isinstance(node.func, ast.Attribute) else getattr(node.func, "id", "")
            assert callee not in banned, f"save_note calls {callee}"
