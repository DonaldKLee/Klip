"""BridgeClient against a real Unix socket. Checks the handshake and that every failure is a denial."""

import json
import os
import socket
import tempfile
import threading

import pytest

from ghost_hands.bridge import BridgeClient
from ghost_hands.core.errors import ErrorCode, ToolError

TOKEN = "t" * 64


class FakeApp:
    """Plays the KiroGo main process: checks the token, then answers each request with `reply`."""

    def __init__(self, reply="allow", drop_after_request=False):
        self.dir = tempfile.mkdtemp(prefix="kg-")
        self.path = os.path.join(self.dir, "b.sock")
        self.reply = reply
        self.drop_after_request = drop_after_request
        self.received: list[dict] = []
        self.conn: socket.socket | None = None
        self.server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.server.bind(self.path)
        self.server.listen(1)
        threading.Thread(target=self._serve, daemon=True).start()

    def _serve(self):
        conn, _ = self.server.accept()
        self.conn = conn
        reader = conn.makefile("rb")
        for line in reader:
            msg = json.loads(line)
            self.received.append(msg)
            if msg["type"] == "hello":
                if msg.get("token") != TOKEN:
                    conn.close()
                    return
                conn.sendall(b'{"type":"hello.ack","version":1}\n')
            elif msg["type"] == "crew.request":
                if self.drop_after_request:
                    conn.close()
                    return
                out = {"type": "crew.response", "id": msg["id"], "ok": True, "data": {"echo": msg["request"]}, "error": None}
                conn.sendall((json.dumps(out) + "\n").encode())
            elif msg["type"] == "recipe.propose":
                if self.drop_after_request:
                    conn.close()
                    return
                out = {"type": "recipe.response", "id": msg["id"], "ok": True, "status": "saved", "error": None}
                conn.sendall((json.dumps(out) + "\n").encode())
            elif msg["type"] == "action.request":
                if self.drop_after_request:
                    conn.close()
                    return
                out = {"type": "action.decision", "id": msg["id"], "decision": self.reply, "reason": "because"}
                conn.sendall((json.dumps(out) + "\n").encode())

    def send(self, msg: dict):
        assert self.conn is not None
        self.conn.sendall((json.dumps(msg) + "\n").encode())


def test_no_socket_configured_is_unavailable():
    with pytest.raises(ToolError) as err:
        BridgeClient(None, None).request({"kind": "observe"})
    assert err.value.code == ErrorCode.BRIDGE_UNAVAILABLE


def test_wrong_token_is_unavailable():
    app = FakeApp()
    with pytest.raises(ToolError) as err:
        BridgeClient(app.path, "wrong").request({"kind": "observe"})
    assert err.value.code == ErrorCode.BRIDGE_UNAVAILABLE


@pytest.mark.parametrize("reply, allowed", [("allow", True), ("deny", False)])
def test_decision_round_trip(reply, allowed):
    app = FakeApp(reply=reply)
    client = BridgeClient(app.path, TOKEN)
    rid, decision = client.request({"kind": "observe"})
    assert decision.allowed is allowed
    assert app.received[0]["type"] == "hello" and app.received[1]["id"] == rid


def test_disconnect_while_waiting_is_a_denial():
    app = FakeApp(drop_after_request=True)
    _, decision = BridgeClient(app.path, TOKEN).request({"kind": "click"})
    assert decision.allowed is False


def test_abort_from_the_app_blocks_further_requests():
    app = FakeApp()
    client = BridgeClient(app.path, TOKEN)
    client.request({"kind": "observe"})
    app.send({"type": "abort", "reason": "user_key"})
    assert client.abort_event.wait(2)
    with pytest.raises(ToolError) as err:
        client.request({"kind": "observe"})
    assert err.value.code == ErrorCode.ABORTED


def test_crew_round_trip():
    app = FakeApp()
    ok, data, error = BridgeClient(app.path, TOKEN).crew({"op": "wait", "jobs": None, "timeoutS": 0}, 5)
    assert ok is True and error == ""
    assert data == {"echo": {"op": "wait", "jobs": None, "timeoutS": 0}}


def test_disconnect_during_crew_wait_fails_closed():
    app = FakeApp(drop_after_request=True)
    ok, _, error = BridgeClient(app.path, TOKEN).crew({"op": "wait", "jobs": None, "timeoutS": 60}, 30)
    assert ok is False and "disconnected" in error


def test_recipe_round_trip():
    app = FakeApp()
    status, error = BridgeClient(app.path, TOKEN).recipe({"name": "x"}, 5)
    assert status == "saved" and not error


def test_disconnect_during_recipe_card_fails_closed():
    app = FakeApp(drop_after_request=True)
    status, error = BridgeClient(app.path, TOKEN).recipe({"name": "x"}, 30)
    assert status != "saved"
