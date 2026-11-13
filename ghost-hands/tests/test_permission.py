"""Claude Code's permission prompt for the user's own MCP servers (HLD D65). Fails closed everywhere."""

import json

import pytest
from hypothesis import given
from hypothesis import strategies as st

from ghost_hands.bridge import BridgeClient
from ghost_hands.core.permission import MAX_INPUT_CHARS, answer, input_text, is_klip_tool

from .test_bridge import TOKEN, FakeApp


def test_only_klip_servers_tools_go_to_klip():
    assert is_klip_tool("mcp__klip-github__create_issue")
    for name in ["Read", "Bash", "mcp__github__create_issue", "mcp__ghost-hands__click_point", "mcp__klip-__x", "mcp__klip-a__", "mcp__klip-A__x", 5, None]:
        assert not is_klip_tool(name)


@given(st.text())
def test_any_other_name_is_not_a_klip_tool(name):
    if not name.startswith("mcp__klip-"):
        assert not is_klip_tool(name)


def test_allow_returns_the_input_unchanged_and_deny_has_a_message():
    assert json.loads(answer(True, {"a": 1}, "")) == {"behavior": "allow", "updatedInput": {"a": 1}}
    assert json.loads(answer(False, {"a": 1}, "no")) == {"behavior": "deny", "message": "no"}
    assert json.loads(answer(False, {}, ""))["behavior"] == "deny"
    # An input that isn't an object is never allowed.
    assert json.loads(answer(True, ["x"], ""))["behavior"] == "deny"


def test_input_is_cut_for_the_card_but_its_length_is_kept():
    text, chars = input_text({"body": "x" * 20_000})
    assert len(text) == MAX_INPUT_CHARS and chars > 20_000


@pytest.mark.parametrize("reply, allowed", [("allow", True), ("deny", False), ("string", False)])
def test_permission_round_trip(reply, allowed):
    app = FakeApp(reply=reply)
    ok, reason = BridgeClient(app.path, TOKEN).mcp_permission("mcp__klip-x__t", "tu1", '{"a":1}', 7)
    assert ok is allowed and reason == "because"
    sent = app.received[1]
    assert sent == {"type": "mcp.permission", "id": sent["id"], "tool": "mcp__klip-x__t", "toolUseId": "tu1", "input": '{"a":1}', "inputChars": 7}


def test_permission_fails_closed_without_a_bridge_or_on_disconnect():
    assert BridgeClient(None, None).mcp_permission("mcp__klip-x__t", None, "{}", 2)[0] is False
    app = FakeApp(drop_after_request=True)
    assert BridgeClient(app.path, TOKEN).mcp_permission("mcp__klip-x__t", None, "{}", 2)[0] is False


def test_permission_is_denied_after_an_abort():
    app = FakeApp()
    client = BridgeClient(app.path, TOKEN)
    client.request({"kind": "observe"})
    app.send({"type": "abort", "reason": "user_key"})
    assert client.abort_event.wait(2)
    ok, _ = client.mcp_permission("mcp__klip-x__t", None, "{}", 2)
    assert ok is False


def test_the_tool_is_registered_only_when_klip_asks_for_it(monkeypatch):
    import importlib

    import ghost_hands.server as server

    def names():
        return {t.name for t in server.mcp._tool_manager.list_tools()} if hasattr(server.mcp, "_tool_manager") else None

    monkeypatch.delenv("KIROGO_PERMISSION_TOOL", raising=False)
    importlib.reload(server)
    without = names()
    monkeypatch.setenv("KIROGO_PERMISSION_TOOL", "1")
    importlib.reload(server)
    with_tool = names()
    monkeypatch.delenv("KIROGO_PERMISSION_TOOL", raising=False)
    importlib.reload(server)
    # Fails rather than skips: this test guards that the permission tool is hidden unless asked for.
    assert without is not None and with_tool is not None, "could not read the MCP server's tool list"
    assert "klip_permission" not in without and "klip_permission" in with_tool


def test_the_tool_denies_anything_but_klip_servers_without_asking(monkeypatch):
    import ghost_hands.server as server

    from .fakes import FakeBridge

    bridge = FakeBridge()

    class A:
        pass

    a = A()
    a.bridge = bridge
    monkeypatch.setattr(server, "actuator", lambda: a)
    out = json.loads(server.klip_permission("Bash", {"command": "rm -rf ~"}))
    assert out["behavior"] == "deny" and not getattr(bridge, "permissions", [])
    out = json.loads(server.klip_permission("mcp__klip-notes__lookup", {"w": "x"}, "tu"))
    assert out == {"behavior": "allow", "updatedInput": {"w": "x"}}
    assert bridge.permissions[0][:2] == ("mcp__klip-notes__lookup", "tu")
    bridge.permission_reply = (False, "You declined.")
    assert json.loads(server.klip_permission("mcp__klip-notes__lookup", {"w": "x"}))["message"] == "You declined."
