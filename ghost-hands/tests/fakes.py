"""Test doubles. Nothing here touches the real mouse, keyboard or screen."""

from __future__ import annotations

import threading
from dataclasses import dataclass, field
from typing import Any

from ghost_hands.bridge import Decision
from ghost_hands.core.coords import DisplayGeometry, ImageGeometry, Rect
from ghost_hands.core.errors import ErrorCode, ToolError
from ghost_hands.core.keys import KeyCombo
from ghost_hands.core.snapshot import AppInfo, RawElement

BROWSER = AppInfo("Safari", "com.apple.Safari", 501)


@dataclass
class FakeDesktop:
    display_geo: DisplayGeometry = field(default_factory=lambda: DisplayGeometry(1512, 982, backing_scale=2.0))
    raw: list[RawElement] = field(default_factory=list)
    focused: RawElement | None = None
    perms: dict[str, bool] = field(default_factory=lambda: {"accessibility": True, "screenRecording": True})
    pos: tuple[float, float] = (10.0, 10.0)
    inputs: list[tuple] = field(default_factory=list)
    on_move: Any = None  # hook to simulate the user grabbing the mouse
    on_cursor: Any = None  # hook called on every cursor read, to simulate a moving hand
    front: int = BROWSER.pid
    activations: list[int] = field(default_factory=list)
    # Simulates KiroGo's panel holding system focus (after the user clicked Approve).
    focused_app: AppInfo | None = None
    kirogo_focus: RawElement | None = None

    def permissions(self):
        return self.perms

    def display(self):
        return self.display_geo

    def capture_jpeg(self, image: ImageGeometry, exclude_pids=frozenset(), quality: int = 70) -> bytes:
        self.captured_excluding = set(exclude_pids)
        return b"\xff\xd8fake"

    def target_app(self, exclude_pids):
        return BROWSER

    def elements(self, app, limit):
        return self.raw[:limit]

    def element_at(self, x, y):
        for r in self.raw:
            f = r.frame
            if f.x <= x <= f.x + f.width and f.y <= y <= f.y + f.height:
                return r, BROWSER
        return None, BROWSER

    def focused_element(self, pid=None):
        if pid is None and self.focused_app is not None:
            return self.kirogo_focus, self.focused_app
        return self.focused, BROWSER

    def frontmost_pid(self):
        return self.front


    def cursor(self):
        if self.on_cursor:
            self.on_cursor(self)
        return self.pos

    def move_to(self, x, y):
        self.inputs.append(("move", x, y))
        self.pos = (x, y)
        if self.on_move:
            self.on_move(self)

    def click(self, x, y, button="left", count=1):
        self.inputs.append(("click", x, y, button, count))

    def mouse_down(self, x, y):
        self.inputs.append(("down", x, y))
        self.pos = (x, y)

    def drag_to(self, x, y):
        self.inputs.append(("drag", x, y))
        self.pos = (x, y)
        if self.on_move:
            self.on_move(self)

    def mouse_up(self, x, y):
        self.inputs.append(("up", x, y))
        self.pos = (x, y)

    def type_char(self, ch):
        self.inputs.append(("type", ch))

    def press(self, combo: KeyCombo):
        self.inputs.append(("press", combo.format()))

    def scroll(self, dx, dy):
        self.inputs.append(("scroll", dx, dy))

    def resolve_app(self, name):
        return AppInfo(name, f"com.example.{name.lower()}", 0) if name != "Missing" else None

    def open_app(self, app):
        self.inputs.append(("open", app.bundle_id))
        return app

    def activate(self, app):
        self.activations.append(app.pid)
        self.front = app.pid

    @property
    def synthesized(self) -> list[tuple]:
        """Input events that affect other apps (everything except observation)."""
        return list(self.inputs)


class FakeBridge:
    def __init__(self, decision: str = "allow", connected: bool = True, reason: str = "") -> None:
        self.decision = decision
        self.connected = connected
        self.reason = reason
        self.requests: list[dict] = []
        self.results: list[tuple] = []
        self.progress_events: list[tuple] = []
        self._abort = threading.Event()

    def ensure_connected(self):
        if not self.connected:
            raise ToolError(ErrorCode.BRIDGE_UNAVAILABLE, "not connected")

    def request(self, action):
        self.ensure_connected()
        self.check_abort()
        self.requests.append(action)
        rid = f"r{len(self.requests)}"
        return rid, Decision(self.decision == "allow", self.reason)

    def progress(self, request_id, phase, data=None):
        self.progress_events.append((request_id, phase, data))

    def result(self, request_id, ok, summary, error=None):
        self.results.append((request_id, ok, summary, error))

    def report_abort(self, reason):
        self._abort.set()

    def check_abort(self):
        if self._abort.is_set():
            raise ToolError(ErrorCode.ABORTED, "stopped")

    crew_reply: tuple = (True, {"job_id": "j1", "helper": "Wisp"}, "")

    def crew(self, request, timeout_s):
        self.ensure_connected()
        self.check_abort()
        self.crew_requests = [*getattr(self, "crew_requests", []), request]
        return self.crew_reply

    @property
    def abort_event(self):
        return self._abort


def button(label: str, x: float, y: float, w: float = 80, h: float = 28, subrole: str = "") -> RawElement:
    return RawElement("AXButton", subrole, label, "", Rect(x, y, w, h))


def text_field(label: str, x: float, y: float, secure: bool = False) -> RawElement:
    return RawElement("AXTextField", "AXSecureTextField" if secure else "", label, "", Rect(x, y, 200, 24))
