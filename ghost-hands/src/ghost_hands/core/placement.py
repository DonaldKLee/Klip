"""Where an app's windows are, relative to what ghost-hands can see.

ghost-hands sees and acts on one display's current desktop (Space) at a time, and follows
the app it works in to whichever display shows it. An app can still be frontmost while
every window it has sits on another desktop or in the Dock, and then the agent sees
nothing of it. This module decides that from plain window facts, so the rule is
testable without macOS.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum

from .coords import Rect

# Smaller windows are tooltips, popovers and menu-bar helpers, not something to work in.
MIN_WINDOW_W = 160
MIN_WINDOW_H = 120


class Placement(str, Enum):
    HERE = "here"
    """A usable window is visible on a display's current desktop."""
    AWAY = "away"
    """No visible window: on another desktop, minimized, hidden, or none open."""


@dataclass(frozen=True)
class WindowFact:
    """One window from the window server. `on_screen` is false for windows on other desktops and minimized ones."""

    pid: int
    layer: int
    alpha: float
    on_screen: bool
    frame: Rect


def usable(w: WindowFact) -> bool:
    return w.layer == 0 and w.alpha > 0 and w.frame.width >= MIN_WINDOW_W and w.frame.height >= MIN_WINDOW_H


def placement(pid: int, windows: list[WindowFact], displays: list[Rect]) -> Placement:
    mine = [w for w in windows if w.pid == pid and w.on_screen and usable(w)]
    if any(_overlaps(w.frame, d) for w in mine for d in displays):
        return Placement.HERE
    return Placement.AWAY


def note(app_name: str, where: Placement) -> str | None:
    """What to tell the agent, or None when the app is in view."""
    if where is Placement.HERE:
        return None
    return (
        f"{app_name} is open, but none of its windows is on this desktop. They may be on another desktop, "
        f"minimized, or closed. Press cmd+n to open a new {app_name} window here if the app supports it, "
        "or ask the user to bring a window to this desktop."
    )


def _overlaps(a: Rect, b: Rect) -> bool:
    return a.x < b.x + b.width and b.x < a.x + a.width and a.y < b.y + b.height and b.y < a.y + a.height
