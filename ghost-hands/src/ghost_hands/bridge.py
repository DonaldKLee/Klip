"""Client side of the bridge: an authenticated NDJSON channel to the Klip main process.

ghost-hands asks the main process for a policy decision before every action, reports
progress so the ghost can animate, and receives abort signals. The agent CLI owns our
stdio, so this second channel is the only way the app can see and gate our actions.

Fail closed: if the bridge is not connected, `request()` raises BRIDGE_UNAVAILABLE.
"""

from __future__ import annotations

import json
import os
import socket
import threading
import uuid
from dataclasses import dataclass
from typing import Any, Protocol

from . import PROTOCOL_VERSION
from .core.errors import ErrorCode, ToolError

ENV_SOCKET = "KIROGO_BRIDGE_SOCKET"
ENV_TOKEN = "KIROGO_BRIDGE_TOKEN"
# The app hands the token over as a private file, so it never appears in a process list.
ENV_TOKEN_FILE = "KIROGO_BRIDGE_TOKEN_FILE"

# The app's approval card expires at 60 s. Waiting a little longer means the app's
# timeout always decides first, and we only time out if the app is gone.
DECISION_TIMEOUT_S = 75.0
# A permission request for one of the user's MCP servers can be held up to 60 s by Pause,
# then shown on a card for 60 s more. The agent CLI's own tool timeout is longer still.
PERMISSION_TIMEOUT_S = 130.0
CONNECT_TIMEOUT_S = 3.0
MAX_LINE_BYTES = 64 * 1024


def read_token(env: "os._Environ[str] | dict[str, str]") -> str | None:
    """The bridge token: from the file the app names, else from the environment. If the file is
    named but can't be read there is no token, and every tool fails closed (BRIDGE_UNAVAILABLE)."""
    path = env.get(ENV_TOKEN_FILE)
    if path:
        try:
            with open(path, encoding="utf-8") as f:
                return f.read().strip() or None
        except OSError:
            return None
    return env.get(ENV_TOKEN) or None


@dataclass(frozen=True)
class Decision:
    allowed: bool
    reason: str
    # What an allowed `save` produced: the file name Klip chose.
    detail: str = ""


class Bridge(Protocol):
    def ensure_connected(self) -> None: ...
    def request(self, action: dict[str, Any], preview: str | None = None) -> tuple[str, Decision]: ...
    def progress(self, request_id: str, phase: str, data: dict[str, Any] | None = None) -> None: ...
    def plan(self, plan: dict[str, Any]) -> None: ...
    def doodle(self, doodle: dict[str, Any] | None) -> None: ...
    def result(self, request_id: str, ok: bool, summary: str, error: str | None = None) -> None: ...
    def image(self, request_id: str, jpeg_b64: str) -> None: ...
    def report_abort(self, reason: str) -> None: ...
    def check_abort(self) -> None: ...
    def crew(self, request: dict[str, Any], timeout_s: float) -> tuple[bool, Any, str]: ...
    def recipe(self, recipe: dict[str, Any], timeout_s: float) -> tuple[str, str]: ...
    def question(self, question: str, options: list[str], timeout_s: float) -> tuple[str, str | None, int | None]: ...
    def mcp_permission(self, tool: str, tool_use_id: str | None, input_json: str, input_chars: int) -> tuple[bool, str]: ...
    @property
    def abort_event(self) -> threading.Event: ...


class _Pending:
    __slots__ = ("event", "decision")

    def __init__(self) -> None:
        self.event = threading.Event()
        self.decision: Decision | None = None


class _CrewPending:
    __slots__ = ("event", "response")

    def __init__(self) -> None:
        self.event = threading.Event()
        self.response: tuple[bool, Any, str] | None = None


class BridgeClient:
    def __init__(self, socket_path: str | None, token: str | None) -> None:
        self._socket_path = socket_path
        self._token = token
        self._sock: socket.socket | None = None
        self._write_lock = threading.Lock()
        self._state_lock = threading.Lock()
        self._pending: dict[str, _Pending] = {}
        self._crew_pending: dict[str, _CrewPending] = {}
        self._recipe_pending: dict[str, _CrewPending] = {}
        self._question_pending: dict[str, _CrewPending] = {}
        self._perm_pending: dict[str, _CrewPending] = {}
        self._abort = threading.Event()
        self._abort_reason = ""

    @classmethod
    def from_env(cls) -> "BridgeClient":
        return cls(os.environ.get(ENV_SOCKET), read_token(os.environ))

    # ---- connection -------------------------------------------------------------

    @property
    def connected(self) -> bool:
        return self._sock is not None

    def ensure_connected(self) -> None:
        self._ensure_connected()

    def _ensure_connected(self) -> None:
        if self._sock is not None:
            return
        if not self._socket_path or not self._token:
            raise ToolError(
                ErrorCode.BRIDGE_UNAVAILABLE,
                "ghost-hands is not running inside Klip, so actions are disabled",
            )
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        sock.settimeout(CONNECT_TIMEOUT_S)
        try:
            sock.connect(self._socket_path)
            sock.sendall(self._encode({"type": "hello", "token": self._token, "version": PROTOCOL_VERSION, "pid": os.getpid()}))
            reader = sock.makefile("rb")
            line = reader.readline(MAX_LINE_BYTES)
            ack = json.loads(line) if line else None
        except (OSError, ValueError) as exc:
            sock.close()
            raise ToolError(ErrorCode.BRIDGE_UNAVAILABLE, f"cannot reach Klip: {exc}") from exc
        if not isinstance(ack, dict) or ack.get("type") != "hello.ack":
            sock.close()
            raise ToolError(ErrorCode.BRIDGE_UNAVAILABLE, "Klip rejected the bridge handshake")
        sock.settimeout(None)
        self._sock = sock
        threading.Thread(target=self._read_loop, args=(sock, reader), name="bridge-reader", daemon=True).start()

    def _disconnect(self, sock: socket.socket) -> None:
        with self._state_lock:
            if self._sock is sock:
                self._sock = None
            pending = list(self._pending.values())
            self._pending.clear()
            crew = list(self._crew_pending.values()) + list(self._recipe_pending.values()) + list(self._perm_pending.values()) + list(self._question_pending.values())
            self._crew_pending.clear()
            self._recipe_pending.clear()
            self._question_pending.clear()
            self._perm_pending.clear()
        for c in crew:
            c.response = (False, None, "bridge disconnected")
            c.event.set()
        try:
            sock.close()
        except OSError:
            pass
        # Anyone still waiting for a decision gets a denial: fail closed.
        for p in pending:
            p.decision = Decision(False, "bridge disconnected")
            p.event.set()

    def _read_loop(self, sock: socket.socket, reader) -> None:
        try:
            while True:
                line = reader.readline(MAX_LINE_BYTES)
                if not line:
                    break
                try:
                    msg = json.loads(line)
                except ValueError:
                    continue
                if isinstance(msg, dict):
                    self._handle(msg)
        except OSError:
            pass
        finally:
            self._disconnect(sock)

    def _handle(self, msg: dict[str, Any]) -> None:
        kind = msg.get("type")
        if kind == "action.decision":
            rid, decision = msg.get("id"), msg.get("decision")
            if not isinstance(rid, str) or decision not in ("allow", "deny"):
                return
            with self._state_lock:
                pending = self._pending.get(rid)
            if pending is not None:
                reason = msg.get("reason")
                detail = msg.get("detail")
                pending.decision = Decision(decision == "allow", reason if isinstance(reason, str) else "", detail if isinstance(detail, str) else "")
                pending.event.set()
        elif kind == "abort":
            reason = msg.get("reason")
            self._abort_reason = reason if isinstance(reason, str) else "aborted"
            self._abort.set()
            with self._state_lock:
                pending = list(self._pending.values())
            for p in pending:
                p.decision = Decision(False, "aborted")
                p.event.set()
            with self._state_lock:
                crew = list(self._crew_pending.values()) + list(self._recipe_pending.values()) + list(self._perm_pending.values()) + list(self._question_pending.values())
            for c in crew:
                c.response = (False, None, "the user stopped the task")
                c.event.set()
        elif kind == "crew.response":
            rid = msg.get("id")
            with self._state_lock:
                waiting = self._crew_pending.get(rid) if isinstance(rid, str) else None
            if waiting is not None:
                error = msg.get("error")
                waiting.response = (msg.get("ok") is True, msg.get("data"), error if isinstance(error, str) else "")
                waiting.event.set()
        elif kind == "recipe.response":
            rid = msg.get("id")
            with self._state_lock:
                waiting = self._recipe_pending.get(rid) if isinstance(rid, str) else None
            if waiting is not None:
                status, error = msg.get("status"), msg.get("error")
                ok_status = status if status in ("saved", "declined", "expired", "refused", "invalid") else "refused"
                waiting.response = (msg.get("ok") is True, ok_status, error if isinstance(error, str) else "")
                waiting.event.set()
        elif kind == "question.answer":
            rid = msg.get("id")
            with self._state_lock:
                waiting = self._question_pending.get(rid) if isinstance(rid, str) else None
            if waiting is not None:
                status, answer, choice = msg.get("status"), msg.get("answer"), msg.get("choice")
                ok_status = status if status in ("answered", "waiting", "stopped") else "stopped"
                ok_answer = answer if isinstance(answer, str) and ok_status == "answered" else None
                ok_choice = choice if isinstance(choice, int) and not isinstance(choice, bool) and ok_answer is not None else None
                waiting.response = (ok_status == "answered", (ok_status, ok_answer, ok_choice), "")
                waiting.event.set()
        elif kind == "mcp.permission.decision":
            rid = msg.get("id")
            with self._state_lock:
                waiting = self._perm_pending.get(rid) if isinstance(rid, str) else None
            if waiting is not None:
                reason = msg.get("reason")
                # Only a literal true allows; anything else is a denial.
                waiting.response = (msg.get("allow") is True, None, reason if isinstance(reason, str) else "")
                waiting.event.set()
        elif kind == "abort.clear":
            self._abort.clear()
            self._abort_reason = ""

    # ---- messaging ----------------------------------------------------------------

    @staticmethod
    def _encode(msg: dict[str, Any]) -> bytes:
        return (json.dumps(msg, separators=(",", ":")) + "\n").encode()

    def _send(self, msg: dict[str, Any]) -> None:
        sock = self._sock
        if sock is None:
            raise ToolError(ErrorCode.BRIDGE_UNAVAILABLE, "bridge is not connected")
        try:
            with self._write_lock:
                sock.sendall(self._encode(msg))
        except OSError as exc:
            self._disconnect(sock)
            raise ToolError(ErrorCode.BRIDGE_UNAVAILABLE, f"bridge write failed: {exc}") from exc

    @property
    def abort_event(self) -> threading.Event:
        return self._abort

    def check_abort(self) -> None:
        if self._abort.is_set():
            raise ToolError(ErrorCode.ABORTED, f"the user stopped the ghost ({self._abort_reason or 'aborted'})")

    def request(self, action: dict[str, Any], preview: str | None = None) -> tuple[str, Decision]:
        """Ask the app whether `action` may run. Blocks until a decision arrives.

        `preview` is the exact text a `type` action will type. It travels beside the action,
        only for the approval card; the app never stores or logs it.
        """
        self._ensure_connected()
        self.check_abort()
        rid = uuid.uuid4().hex
        pending = _Pending()
        with self._state_lock:
            self._pending[rid] = pending
        try:
            message: dict[str, Any] = {"type": "action.request", "id": rid, "action": action}
            if preview is not None:
                message["preview"] = preview
            self._send(message)
            if not pending.event.wait(DECISION_TIMEOUT_S):
                return rid, Decision(False, "no decision from Klip in time")
            assert pending.decision is not None
            return rid, pending.decision
        finally:
            with self._state_lock:
                self._pending.pop(rid, None)

    def crew(self, request: dict[str, Any], timeout_s: float) -> tuple[bool, Any, str]:
        """Ask the app to hand out or collect crew work. Returns (ok, data, error)."""
        self._ensure_connected()
        self.check_abort()
        rid = uuid.uuid4().hex
        waiting = _CrewPending()
        with self._state_lock:
            self._crew_pending[rid] = waiting
        try:
            self._send({"type": "crew.request", "id": rid, "request": request})
            if not waiting.event.wait(timeout_s):
                return False, None, "no answer from Klip in time"
            assert waiting.response is not None
            return waiting.response
        finally:
            with self._state_lock:
                self._crew_pending.pop(rid, None)

    def recipe(self, recipe: dict[str, Any], timeout_s: float) -> tuple[str, str]:
        """Propose a routine. Blocks until the user answers the card (or it expires).
        Returns (status, error): saved, declined, expired, refused or invalid."""
        self._ensure_connected()
        self.check_abort()
        rid = uuid.uuid4().hex
        waiting = _CrewPending()
        with self._state_lock:
            self._recipe_pending[rid] = waiting
        try:
            self._send({"type": "recipe.propose", "id": rid, "recipe": recipe})
            if not waiting.event.wait(timeout_s):
                return "expired", "no answer from Klip in time"
            assert waiting.response is not None
            _ok, status, error = waiting.response
            return status, error
        finally:
            with self._state_lock:
                self._recipe_pending.pop(rid, None)

    def question(self, question: str, options: list[str], timeout_s: float) -> tuple[str, str | None, int | None]:
        """Ask the user a follow-up question in Klip's chat. Blocks until they answer, Klip says it
        stopped waiting, or the task stops. Returns (status, answer, choice): answered, waiting or stopped."""
        self._ensure_connected()
        self.check_abort()
        rid = uuid.uuid4().hex
        waiting = _CrewPending()
        with self._state_lock:
            self._question_pending[rid] = waiting
        try:
            self._send({"type": "question.ask", "id": rid, "question": question, "options": options})
            if not waiting.event.wait(timeout_s):
                return "waiting", None, None
            assert waiting.response is not None
            _ok, data, _error = waiting.response
            if isinstance(data, tuple) and len(data) == 3:
                return data
            # A disconnect or an abort answers with no data: the task is over.
            return "stopped", None, None
        finally:
            with self._state_lock:
                self._question_pending.pop(rid, None)

    def mcp_permission(self, tool: str, tool_use_id: str | None, input_json: str, input_chars: int) -> tuple[bool, str]:
        """Ask the app whether the agent may call one of the user's own MCP tools (Claude Code's
        permission prompt). Blocks until the app answers. Returns (allowed, reason). Fails closed:
        no bridge, an abort, a disconnect or no answer in time is a denial. Unlike request(), an
        earlier abort does not raise here, so the CLI always gets a clean "deny" answer."""
        try:
            self._ensure_connected()
        except ToolError as err:
            return False, err.message
        if self._abort.is_set():
            return False, "the user stopped the task"
        rid = uuid.uuid4().hex
        waiting = _CrewPending()
        with self._state_lock:
            self._perm_pending[rid] = waiting
        try:
            self._send({"type": "mcp.permission", "id": rid, "tool": tool, "toolUseId": tool_use_id, "input": input_json, "inputChars": input_chars})
            if not waiting.event.wait(PERMISSION_TIMEOUT_S):
                return False, "no answer from Klip in time"
            assert waiting.response is not None
            allowed, _, reason = waiting.response
            return allowed, reason
        except ToolError as err:
            return False, err.message
        finally:
            with self._state_lock:
                self._perm_pending.pop(rid, None)

    def plan(self, plan: dict[str, Any]) -> None:
        """Show the agent's plan to the user. Display only: it asks for nothing and grants nothing."""
        self._ensure_connected()
        self._send({"type": "plan.update", "plan": plan})

    def doodle(self, doodle: dict[str, Any] | None) -> None:
        """Show marks on the screen, or clear them (None). Display only: it asks for nothing and grants nothing."""
        self._ensure_connected()
        self._send({"type": "doodle.update", "doodle": doodle})

    def progress(self, request_id: str, phase: str, data: dict[str, Any] | None = None) -> None:
        try:
            self._send({"type": "action.progress", "id": request_id, "phase": phase, **({"data": data} if data else {})})
        except ToolError:
            pass  # Progress is cosmetic; the next request() will fail closed if the bridge is gone.

    def image(self, request_id: str, jpeg_b64: str) -> None:
        """A small copy of the image just sent to the agent, for the user to see (sent-image-preview).
        Display only: it asks for nothing and grants nothing. Klip accepts it only for a look it allowed
        with an image. Best effort: a failure never touches the agent's result."""
        try:
            self._send({"type": "action.image", "id": request_id, "mime": "image/jpeg", "data": jpeg_b64})
        except ToolError:
            pass

    def result(self, request_id: str, ok: bool, summary: str, error: str | None = None) -> None:
        msg: dict[str, Any] = {"type": "action.result", "id": request_id, "ok": ok, "summary": summary}
        if error:
            msg["error"] = error
        try:
            self._send(msg)
        except ToolError:
            pass

    def report_abort(self, reason: str) -> None:
        self._abort_reason = reason
        self._abort.set()
        try:
            self._send({"type": "abort", "reason": reason})
        except ToolError:
            pass
