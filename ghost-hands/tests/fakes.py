"""Test doubles. Nothing here touches the real mouse, keyboard or screen."""

from __future__ import annotations

import threading
from dataclasses import dataclass, field
from typing import Any

from ghost_hands.bridge import Decision
from ghost_hands.core.coords import DisplayGeometry, ImageGeometry, Rect
from ghost_hands.core.errors import ErrorCode, ToolError
from ghost_hands.core.keys import KeyCombo
from ghost_hands.core.page import RawPage
from ghost_hands.core.placement import Placement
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
    # Simulates Klip's panel holding system focus (after the user clicked Approve).
    focused_app: AppInfo | None = None
    # needle -> hits, for text marks; and whether a call is on.
    texts: dict = field(default_factory=dict)
    call: bool = False
    kirogo_focus: RawElement | None = None
    # Where each app's windows are; apps not listed have a window here.
    placements: dict[int, Placement] = field(default_factory=dict)
    # The active app when it isn't the one target_app reports (e.g. its window is on another desktop).
    active_app: AppInfo | None = None
    # What read_page finds, and which apps it read.
    page_raw: RawPage | None = None
    pages_read: list[str] = field(default_factory=list)
    # The app target_app reports; Safari unless a test says otherwise.
    target: AppInfo | None = None
    # How many frames were captured, and a hook that runs after each (to simulate the user acting mid-watch).
    captures: int = 0
    on_capture: Any = None

    def permissions(self):
        return self.perms

    def display(self):
        return self.display_geo

    def capture_jpeg(self, image: ImageGeometry, exclude_pids=frozenset(), quality: int = 70) -> bytes:
        self.captured_excluding = set(exclude_pids)
        self.captures += 1
        if self.on_capture:
            self.on_capture(self)
        return b"\xff\xd8fake"

    def target_app(self, exclude_pids):
        return self.target or BROWSER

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

    def page(self, app, whole=False):
        self.pages_read.append(app.bundle_id)
        self.last_whole = whole
        return self.page_raw

    # What read_document finds: the front window's document address, and the text of files by path.
    doc_url: str | None = None
    doc_texts: dict | None = None
    docs_read: list = field(default_factory=list)
    last_whole: bool = False

    def document_url(self, app):
        return self.doc_url

    def document_text(self, path, progress=None):
        self.docs_read.append(path)
        doc = (self.doc_texts or {})[path]
        if progress is not None:
            for i in range(len(doc.pages)):
                progress(i + 1, len(doc.pages))
        return doc

    window: Any = None  # a Rect for window_frame, or None

    def window_frame(self, app):
        return self.window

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

    on_scroll: Any = None  # hook that changes what is on screen when a scroll lands

    def scroll(self, dx, dy):
        self.inputs.append(("scroll", dx, dy))
        if self.on_scroll:
            self.on_scroll(self)

    def resolve_app(self, name):
        return AppInfo(name, f"com.example.{name.lower()}", 0) if name != "Missing" else None

    quits: list = field(default_factory=list)
    quit_result: bool = True

    def quit_app(self, app, force):
        self.quits.append((app.bundle_id, force))
        return self.quit_result

    def open_app(self, app):
        self.inputs.append(("open", app.bundle_id))
        return AppInfo(app.name, app.bundle_id, app.pid or 900)

    def activate(self, app):
        self.activations.append(app.pid)
        self.front = app.pid

    def window_placement(self, pid):
        return self.placements.get(pid, Placement.HERE)

    def text_ranges(self, app, needle, limit):
        return list(self.texts.get(needle.strip().lower(), []))[:limit]

    def in_call(self):
        return self.call

    def frontmost_app(self, exclude_pids):
        return self.active_app or BROWSER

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
        self.previews: list[str | None] = []
        self.results: list[tuple] = []
        self.progress_events: list[tuple] = []
        self.plans: list[dict] = []
        self.doodles: list[dict | None] = []
        self.images: list[tuple[str, str]] = []
        self._abort = threading.Event()

    def ensure_connected(self):
        if not self.connected:
            raise ToolError(ErrorCode.BRIDGE_UNAVAILABLE, "not connected")

    def request(self, action, preview=None):
        self.ensure_connected()
        self.check_abort()
        self.requests.append(action)
        self.previews.append(preview)
        rid = f"r{len(self.requests)}"
        detail = "Saved.md" if action.get("kind") == "save" else ""
        return rid, Decision(self.decision == "allow", self.reason, detail)

    def plan(self, plan):
        self.ensure_connected()
        self.plans.append(plan)

    def doodle(self, doodle):
        self.ensure_connected()
        self.doodles.append(doodle)

    def progress(self, request_id, phase, data=None):
        self.progress_events.append((request_id, phase, data))

    def image(self, request_id, jpeg_b64):
        self.images.append((request_id, jpeg_b64))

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

    recipe_reply: tuple = ("saved", "")

    def recipe(self, recipe, timeout_s):
        self.ensure_connected()
        self.check_abort()
        self.recipes = [*getattr(self, "recipes", []), recipe]
        return self.recipe_reply

    question_reply: tuple = ("answered", "Yes", 0)

    def question(self, question, options, timeout_s):
        self.ensure_connected()
        self.check_abort()
        self.questions = [*getattr(self, "questions", []), (question, options)]
        return self.question_reply

    permission_reply: tuple = (True, "")

    def mcp_permission(self, tool, tool_use_id, input_json, input_chars):
        self.permissions = [*getattr(self, "permissions", []), (tool, tool_use_id, input_json, input_chars)]
        return self.permission_reply

    @property
    def abort_event(self):
        return self._abort


def button(label: str, x: float, y: float, w: float = 80, h: float = 28, subrole: str = "") -> RawElement:
    return RawElement("AXButton", subrole, label, "", Rect(x, y, w, h))


def terminal(label: str = "Terminal 1, zsh") -> RawElement:
    return RawElement("AXTextField", "", label, "", Rect(10, 10, 200, 24), terminal=True)


def text_field(label: str, x: float, y: float, secure: bool = False) -> RawElement:
    return RawElement("AXTextField", "AXSecureTextField" if secure else "", label, "", Rect(x, y, 200, 24))


@dataclass
class FakeSensors:
    """Scripted sensor facts. Records which apps had their window title read."""

    app: AppInfo | None = BROWSER
    title: str | None = "Inbox (3) - Gmail"
    full: bool = False
    key_idle: float = 3.0
    lid: bool | None = False
    ax: bool = True
    titles_read: list[str] = field(default_factory=list)

    def permissions(self):
        return {"accessibility": self.ax}

    def frontmost(self, exclude_pids):
        return None if self.app is not None and self.app.pid in exclude_pids else self.app

    def window_title(self, app):
        self.titles_read.append(app.bundle_id)
        return self.title

    def is_full_screen(self, app):
        return self.full

    dialog: bool | None = None

    def dialog_open(self, app):
        return self.dialog

    def lid_closed(self):
        self.lid_reads += 1
        return self.lid

    def seconds_since_key(self):
        return self.key_idle

    input_idle: float = 3.0
    lid_reads: int = 0
    media_reads: int = 0

    def seconds_since_input(self):
        return self.input_idle

    scroll_idle: float | None = 4.0
    scroll_reads: int = 0
    url: str | None = "https://user:pw@News.Example.com:8443/story/42?id=7#top"
    urls_read: list[str] = field(default_factory=list)

    def seconds_since_scroll(self):
        self.scroll_reads += 1
        return self.scroll_idle

    def page_url(self, app):
        self.urls_read.append(app.bundle_id)
        return self.url

    badges: dict | None = field(default_factory=lambda: {"Slack": "12", "Messages": "3", "Finder": "9", "Notes": "\u2022"})
    dock_asks: list = field(default_factory=list)

    def dock_badges(self, names):
        self.dock_asks.append(set(names))
        return None if self.badges is None else dict(self.badges)

    copy_count: int | None = 7

    def copies(self):
        return self.copy_count

    clip_text: str | None = None
    clip_reads: int = 0

    def clipboard_text(self):
        self.clip_reads += 1
        return self.clip_text

    mic: bool | None = None
    camera: bool | None = None
    access: str = "denied"
    scheduled: list | None = None
    asked: int = 0
    events_read: int = 0

    def mic_in_use(self):
        self.media_reads += 1
        return self.mic

    def camera_in_use(self):
        return self.camera

    def calendar_access(self):
        return self.access

    def request_calendar(self):
        self.asked += 1

    def events(self, within_s):
        self.events_read += 1
        return self.scheduled if self.access == "granted" else None
