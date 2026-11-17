"""What ghost-hands needs from the operating system, as a small interface."""

from __future__ import annotations

from typing import Any, Protocol

from ..core.coords import DisplayGeometry, ImageGeometry, Rect
from ..core.keys import KeyCombo
from ..core.document import DocText
from ..core.page import RawPage
from ..core.placement import Placement
from ..core.snapshot import AppInfo, RawElement, TextHit


class Desktop(Protocol):
    def permissions(self) -> dict[str, bool]:
        """{"accessibility": bool, "screenRecording": bool}"""

    def display(self) -> DisplayGeometry: ...

    def capture_jpeg(self, image: ImageGeometry, exclude_pids: set[int], quality: int = 70) -> bytes:
        """Screenshot of the primary display, resized to `image`, without the windows of
        `exclude_pids` (Klip's ghosts and panel), so the model sees the user's apps."""

    def target_app(self, exclude_pids: set[int]) -> AppInfo | None:
        """App owning the front-most normal window, skipping Klip's own windows."""

    def elements(self, app: AppInfo, limit: int) -> list[RawElement]:
        """Actionable AX elements of the app's focused window and menu bar."""

    def element_at(self, x: float, y: float) -> tuple[RawElement | None, AppInfo | None]: ...

    def focused_element(self, pid: int | None) -> tuple[RawElement | None, AppInfo | None]:
        """Focused element system-wide, or inside the app with `pid` (even if it is not frontmost)."""

    def frontmost_pid(self) -> int: ...

    def page(self, app: AppInfo, whole: bool = False) -> RawPage | None:
        """The front tab of a browser from its AX tree, in reading order. Reads only: it
        never clicks, types, scrolls or opens developer tools. None: no web area found.
        `whole`: walk further, so a long page's offscreen text is included."""

    def document_url(self, app: AppInfo) -> str | None:
        """The address of the document in the app's front window (AXDocument), or of the web
        page in it. A `file://` URL for a document saved on this Mac. Reads attributes only."""

    def document_text(self, path: str, progress=None) -> "DocText":
        """The text of an allowed document file (core/document.py has already checked the path).
        `progress(done, total)` is called as pages are read, so the ghost can show real progress."""

    def window_frame(self, app: AppInfo) -> Rect | None:
        """The app's front window in screen points, for showing where a read is looking. Reads attributes only."""

    def cursor(self) -> tuple[float, float]: ...

    def move_to(self, x: float, y: float) -> None: ...

    def click(self, x: float, y: float, button: str = "left", count: int = 1) -> None: ...

    def mouse_down(self, x: float, y: float) -> None:
        """Press the left button at x, y and keep it down."""

    def drag_to(self, x: float, y: float) -> None:
        """Move to x, y with the left button held."""

    def mouse_up(self, x: float, y: float) -> None:
        """Release the left button at x, y."""

    def type_char(self, ch: str) -> None: ...

    def press(self, combo: KeyCombo) -> None: ...

    def scroll(self, dx: int, dy: int) -> None: ...

    def resolve_app(self, name: str) -> AppInfo | None:
        """Find an installed app by name without launching it. pid is 0 if not running."""

    def quit_app(self, app: AppInfo, force: bool) -> bool:
        """Ask the app to quit (or end it, with `force`) and wait a few seconds. True once it has gone."""

    def open_app(self, app: AppInfo) -> AppInfo: ...

    def quit_app(self, app: AppInfo, force: bool) -> bool:
        """Ask the app to quit (or end it, with `force`) and wait a few seconds. True once it has gone."""

    def activate(self, app: AppInfo) -> None:
        """Bring the app forward and, when it has a window anywhere, onto this desktop."""

    def window_placement(self, pid: int) -> Placement:
        """Whether the app has a usable window ghost-hands can see."""

    def frontmost_app(self, exclude_pids: set[int]) -> AppInfo | None:
        """The active app (even with no window on this desktop), skipping Klip's own."""

    def text_ranges(self, app: AppInfo, needle: str, limit: int) -> list[TextHit]:
        """Where `needle` is on screen in the app's front window (case-insensitive), at most `limit` places. Never in a secure field."""

    def in_call(self) -> bool:
        """Whether a microphone or camera is in use (a call, probably). False when unknown. Never reads audio or video."""


class Sensors(Protocol):
    """Facts about what the user is doing, for proactive mode. Never content: no
    keystroke values, no page text, no screenshots. See docs/10-proactive-mode-lld.md."""

    def permissions(self) -> dict[str, bool]:
        """{"accessibility": bool}. Screen Recording is not used by sensing."""

    def frontmost(self, exclude_pids: set[int]) -> AppInfo | None:
        """App owning the front-most normal window, skipping Klip's own windows."""

    def window_title(self, app: AppInfo) -> str | None:
        """AXTitle of the app's focused window. Only called for apps on the watch list."""

    def is_full_screen(self, app: AppInfo) -> bool:
        """The app's focused window is full screen."""

    def dialog_open(self, app: AppInfo) -> bool | None:
        """The app's focused window is a dialog, alert or sheet. Structure only (subrole, modal,
        child roles), never text. None: unknown."""

    def clipboard_text(self) -> str | None:
        """The clipboard's text, or None when there is none or it was marked concealed or
        transient (a password manager). Called only right after a copy, and only when
        Klip's main process turned clipboard nudges on."""

    def lid_closed(self) -> bool | None:
        """AppleClamshellState from the IO registry. None on Macs without a lid."""

    def seconds_since_key(self) -> float:
        """Seconds since the last key press (not which key)."""

    def seconds_since_input(self) -> float:
        """Seconds since any key, click or pointer move (not what it was). Cheap: asks no app."""

    def seconds_since_scroll(self) -> float | None:
        """Seconds since the last scroll-wheel or trackpad scroll (not where or how far). Cheap:
        asks no app. Only called when main turned scroll sensing on."""

    def page_url(self, app: AppInfo) -> str | None:
        """The address of the front tab of a browser (AXDocument of the window, or AXURL of its
        web area), from attributes only. Only called for a watched browser when main turned
        domain sensing on; the caller keeps the host alone (core/sensing.clean_domain)."""

    def dock_badges(self, names: set[str]) -> dict[str, str] | None:
        """The badge text on the Dock icons with these names (AXStatusLabel of each AXDockItem),
        for the messaging apps main named (D83). Only those names, only the badge, never anything
        an app shows in its windows. Only called when main turned it on. None: unknown."""

    def copies(self) -> int | None:
        """How many times anything has been copied (the pasteboard's change count), never
        what was copied. None: unknown."""

    def mic_in_use(self) -> bool | None:
        """Any app is recording from the default input. None: unknown."""

    def camera_in_use(self) -> bool | None:
        """Any app is using a camera. None: unknown."""

    def calendar_access(self) -> str:
        """granted, denied or not_determined."""

    def request_calendar(self) -> None:
        """Ask macOS for calendar access, once."""

    def events(self, within_s: int) -> list[dict[str, Any]] | None:
        """Timed events under way or starting within `within_s`: {startAt, endAt, link}. None: not allowed."""
