"""What ghost-hands needs from the operating system, as a small interface."""

from __future__ import annotations

from typing import Protocol

from ..core.coords import DisplayGeometry, ImageGeometry
from ..core.keys import KeyCombo
from ..core.snapshot import AppInfo, RawElement


class Desktop(Protocol):
    def permissions(self) -> dict[str, bool]:
        """{"accessibility": bool, "screenRecording": bool}"""

    def display(self) -> DisplayGeometry: ...

    def capture_jpeg(self, image: ImageGeometry, exclude_pids: set[int], quality: int = 70) -> bytes:
        """Screenshot of the primary display, resized to `image`, without the windows of
        `exclude_pids` (KiroGo's ghosts and panel), so the model sees the user's apps."""

    def target_app(self, exclude_pids: set[int]) -> AppInfo | None:
        """App owning the front-most normal window, skipping KiroGo's own windows."""

    def elements(self, app: AppInfo, limit: int) -> list[RawElement]:
        """Actionable AX elements of the app's focused window and menu bar."""

    def element_at(self, x: float, y: float) -> tuple[RawElement | None, AppInfo | None]: ...

    def focused_element(self, pid: int | None) -> tuple[RawElement | None, AppInfo | None]:
        """Focused element system-wide, or inside the app with `pid` (even if it is not frontmost)."""

    def frontmost_pid(self) -> int: ...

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

    def activate(self, app: AppInfo) -> None: ...
