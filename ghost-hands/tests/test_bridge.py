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
    """Plays the Klip main process: checks the token, then answers each request with `reply`."""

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
            elif msg["type"] == "question.ask":
                if self.drop_after_request:
                    conn.close()
                    return
                answers = {
                    "pick": {"status": "answered", "answer": msg["options"][1], "choice": 1},
                    "own": {"status": "answered", "answer": "my own words", "choice": None},
                    "waiting": {"status": "waiting", "answer": None, "choice": None},
                    # A sloppy app: an answer with a status that is not "answered" carries nothing.
                    "sloppy": {"status": "maybe", "answer": "x", "choice": True},
                }
                out = {"type": "question.answer", "id": msg["id"], **answers[self.reply]}
                conn.sendall((json.dumps(out) + "\n").encode())
            elif msg["type"] == "mcp.permission":
                if self.drop_after_request:
                    conn.close()
                    return
                # A sloppy app that says "yes" as a string must not allow anything.
                allow = {"allow": True, "deny": False, "string": "true"}[self.reply]
                out = {"type": "mcp.permission.decision", "id": msg["id"], "allow": allow, "reason": "because"}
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


def test_a_preview_rides_beside_the_action_and_only_when_given():
    app = FakeApp()
    client = BridgeClient(app.path, TOKEN)
    client.request({"kind": "type", "textLength": 2, "hasNewline": False}, "hi")
    client.request({"kind": "observe"})
    first, second = app.received[1], app.received[2]
    assert first["preview"] == "hi" and "preview" not in first["action"]
    assert "preview" not in second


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


def test_question_round_trips_an_option_or_the_users_own_words():
    app = FakeApp(reply="pick")
    assert BridgeClient(app.path, TOKEN).question("Which one?", ["A", "B"], 5) == ("answered", "B", 1)
    sent = [m for m in app.received if m["type"] == "question.ask"][0]
    assert sent["question"] == "Which one?" and sent["options"] == ["A", "B"]
    app = FakeApp(reply="own")
    assert BridgeClient(app.path, TOKEN).question("Which one?", ["A", "B"], 5) == ("answered", "my own words", None)


def test_question_waiting_and_a_bad_status_carry_no_answer():
    assert BridgeClient(FakeApp(reply="waiting").path, TOKEN).question("Q?", ["A", "B"], 5) == ("waiting", None, None)
    assert BridgeClient(FakeApp(reply="sloppy").path, TOKEN).question("Q?", ["A", "B"], 5) == ("stopped", None, None)


def test_a_disconnect_while_asking_reads_as_stopped():
    app = FakeApp(drop_after_request=True)
    assert BridgeClient(app.path, TOKEN).question("Q?", ["A", "B"], 30)[0] == "stopped"


def test_token_is_read_from_the_file_the_app_names(tmp_path):
    from ghost_hands.bridge import read_token

    f = tmp_path / "token"
    f.write_text("abc123\n")
    assert read_token({"KIROGO_BRIDGE_TOKEN_FILE": str(f)}) == "abc123"
    # The file wins over a leftover variable.
    assert read_token({"KIROGO_BRIDGE_TOKEN_FILE": str(f), "KIROGO_BRIDGE_TOKEN": "old"}) == "abc123"


def test_a_named_token_file_that_cannot_be_read_means_no_token(tmp_path):
    from ghost_hands.bridge import read_token

    env = {"KIROGO_BRIDGE_TOKEN_FILE": str(tmp_path / "missing"), "KIROGO_BRIDGE_TOKEN": "old"}
    assert read_token(env) is None
    empty = tmp_path / "empty"
    empty.write_text("  \n")
    assert read_token({"KIROGO_BRIDGE_TOKEN_FILE": str(empty)}) is None


def test_the_environment_variable_still_works_without_a_file():
    from ghost_hands.bridge import read_token

    assert read_token({"KIROGO_BRIDGE_TOKEN": "tok"}) == "tok"
    assert read_token({}) is None


def test_no_token_means_every_request_fails_closed():
    import pytest

    with pytest.raises(ToolError) as err:
        BridgeClient("/tmp/nowhere.sock", None).request({"kind": "observe"})
    assert err.value.code == ErrorCode.BRIDGE_UNAVAILABLE
