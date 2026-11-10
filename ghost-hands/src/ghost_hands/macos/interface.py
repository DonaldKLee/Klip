"""What ghost-hands needs from the operating system, as a small interface."""

from __future__ import annotations

from typing import Any, Protocol

from ..core.coords import DisplayGeometry, ImageGeometry
from ..core.keys import KeyCombo
from ..core.page import RawPage
from ..core.placement import Placement
from ..core.snapshot import AppInfo, RawElement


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

    def page(self, app: AppInfo) -> RawPage | None:
        """The front tab of a browser from its AX tree, in reading order. Reads only: it
        never clicks, types, scrolls or opens developer tools. None: no web area found."""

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

    def open_app(self, app: AppInfo) -> AppInfo: ...

    def activate(self, app: AppInfo) -> None:
        """Bring the app forward and, when it has a window anywhere, onto this desktop."""

    def window_placement(self, pid: int) -> Placement:
        """Whether the app has a usable window ghost-hands can see."""

    def frontmost_app(self, exclude_pids: set[int]) -> AppInfo | None:
        """The active app (even with no window on this desktop), skipping Klip's own."""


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

    def lid_closed(self) -> bool | None:
        """AppleClamshellState from the IO registry. None on Macs without a lid."""

    def seconds_since_key(self) -> float:
        """Seconds since the last key press (not which key)."""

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
