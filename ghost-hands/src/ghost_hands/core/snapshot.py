"""Screen snapshots: what the model saw, and the geometry needed to act on it safely."""

from __future__ import annotations

import time
from dataclasses import dataclass, field

from .coords import DisplayGeometry, ImageGeometry, Rect, rect_to_image
from .errors import ErrorCode, ToolError

# Roles worth showing to the model. Static text and groups add noise and tokens.
ACTIONABLE_ROLES = frozenset(
    {
        "AXButton", "AXCheckBox", "AXComboBox", "AXDisclosureTriangle", "AXIncrementor",
        "AXLink", "AXMenuBarItem", "AXMenuButton", "AXMenuItem", "AXPopUpButton",
        "AXRadioButton", "AXSearchField", "AXSlider", "AXTab", "AXTabButton", "AXTextArea",
        "AXTextField", "AXCell", "AXRow", "AXImage",
        # Regions that scroll. Without them the model cannot tell which pane to aim a scroll at, or how far it has gone.
        "AXScrollArea",
    }
)

MAX_ELEMENTS = 150
MAX_LABEL_CHARS = 80
SNAPSHOT_MAX_AGE_S = 120.0


@dataclass(frozen=True)
class AppInfo:
    name: str
    bundle_id: str
    pid: int

    def to_dict(self) -> dict:
        return {"name": self.name, "bundleId": self.bundle_id, "pid": self.pid}


@dataclass(frozen=True)
class RawElement:
    """One AX element as reported by macOS, frame in screen points."""

    role: str
    subrole: str
    label: str
    value: str
    frame: Rect
    enabled: bool = True
    # macOS reports it as a terminal; only set for the focused element.
    terminal: bool = False
    # A scroll area's position along each axis, 0 (start) to 1 (end); None when it does not scroll that way.
    scroll_v: float | None = None
    scroll_h: float | None = None

    @property
    def secure(self) -> bool:
        return self.subrole == "AXSecureTextField"


@dataclass(frozen=True)
class TextHit:
    """Where some words are on screen. `exact` is False when macOS gave only the whole element, not the words."""

    rect: Rect
    exact: bool


@dataclass(frozen=True)
class Element:
    id: str
    role: str
    label: str
    value: str
    secure: bool
    enabled: bool
    frame_pt: Rect
    frame_px: Rect
    scroll_v: float | None = None
    scroll_h: float | None = None

    def to_model(self) -> dict:
        """The element as listed to the model. Secure fields never expose a value."""
        f = self.frame_px
        item = {
            "id": self.id,
            "role": self.role.removeprefix("AX"),
            "label": self.label,
            "box": [int(f.x), int(f.y), int(f.width), int(f.height)],
        }
        if self.value and not self.secure:
            item["value"] = self.value
        scroll = scroll_hint(self.scroll_v, self.scroll_h)
        if scroll:
            item["scroll"] = scroll
        if self.secure:
            item["secure"] = True
        if not self.enabled:
            item["enabled"] = False
        return item


def scroll_hint(v: float | None, h: float | None) -> dict | None:
    """How a scroll area can still move, in words the model can act on: which way, and how far along it is."""
    out: dict = {}
    for axis, pos, less, more in (("vertical", v, "up", "down"), ("horizontal", h, "left", "right")):
        if pos is None:
            continue
        pos = min(1.0, max(0.0, pos))
        can = [d for d, ok in ((less, pos > 0.01), (more, pos < 0.99)) if ok]
        out[axis] = {"at": f"{round(pos * 100)}%", "can_scroll": can or ["nowhere"]}
    return out or None


def _clip(text: str, limit: int = MAX_LABEL_CHARS) -> str:
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1] + "\u2026"


def build_elements(raw: list[RawElement], display: DisplayGeometry, image: ImageGeometry) -> list[Element]:
    """Keep visible, labelled, actionable elements inside the display, in reading order."""
    kept: list[Element] = []
    for r in raw:
        if r.role not in ACTIONABLE_ROLES:
            continue
        if r.frame.width < 2 or r.frame.height < 2:
            continue
        cx, cy = r.frame.center
        if not display.contains(cx, cy):
            continue
        label = _clip(r.label)
        value = "" if r.secure else _clip(r.value)
        if r.role == "AXScrollArea":
            # Only a scroll area that really moves is worth listing: one with a position on some axis.
            if r.scroll_v is None and r.scroll_h is None:
                continue
        elif not label and not value and r.role not in {"AXTextField", "AXTextArea", "AXSearchField"}:
            continue
        kept.append(
            Element(
                id="",
                role=r.role,
                label=label,
                value=value,
                secure=r.secure,
                enabled=r.enabled,
                frame_pt=r.frame,
                frame_px=rect_to_image(r.frame, display, image),
                scroll_v=r.scroll_v,
                scroll_h=r.scroll_h,
            )
        )
    kept.sort(key=lambda e: (round(e.frame_pt.y / 8), e.frame_pt.x))
    kept = kept[:MAX_ELEMENTS]
    return [
        Element(e.id or f"e{i + 1}", e.role, e.label, e.value, e.secure, e.enabled, e.frame_pt, e.frame_px, e.scroll_v, e.scroll_h)
        for i, e in enumerate(kept)
    ]


def view_fingerprint(raw: list[RawElement], display: DisplayGeometry) -> tuple:
    """A cheap summary of what is on screen: what, and roughly where. Two equal fingerprints
    before and after a scroll mean the view did not move (the end, or not scrollable there)."""
    items = [
        (r.role, r.label[:30], r.value[:30], round(r.frame.y / 4), round(r.frame.x / 8))
        for r in raw
        if r.role != "AXScrollArea" and r.frame.width >= 2 and r.frame.height >= 2 and display.contains(*r.frame.center)
    ]
    return tuple(sorted(items)[:400])


@dataclass
class Snapshot:
    id: str
    display: DisplayGeometry
    image: ImageGeometry
    app: AppInfo | None
    elements: dict[str, Element]
    taken_at: float = field(default_factory=time.monotonic)


class SnapshotStore:
    """Only the latest snapshot can be acted on. Older ones are stale by definition,
    because the screen has changed since the model last looked."""

    def __init__(self, clock=time.monotonic) -> None:
        self._clock = clock
        self._counter = 0
        self._latest: Snapshot | None = None

    def add(self, display: DisplayGeometry, image: ImageGeometry, app: AppInfo | None, elements: list[Element]) -> Snapshot:
        self._counter += 1
        snap = Snapshot(
            id=f"s{self._counter}",
            display=display,
            image=image,
            app=app,
            elements={e.id: e for e in elements},
            taken_at=self._clock(),
        )
        self._latest = snap
        return snap

    def require(self, snapshot_id: str, current_display: DisplayGeometry) -> Snapshot:
        snap = self._latest
        if snap is None:
            raise ToolError(ErrorCode.UNKNOWN_SNAPSHOT, "no snapshot yet; call observe_screen first")
        if snapshot_id != snap.id:
            raise ToolError(
                ErrorCode.STALE_SNAPSHOT,
                f"{snapshot_id} is not the latest snapshot ({snap.id}); call observe_screen again",
            )
        if snap.display != current_display:
            raise ToolError(ErrorCode.STALE_SNAPSHOT, "the display changed; call observe_screen again")
        if self._clock() - snap.taken_at > SNAPSHOT_MAX_AGE_S:
            raise ToolError(ErrorCode.STALE_SNAPSHOT, "snapshot is older than 2 minutes; call observe_screen again")
        return snap

    def invalidate(self) -> None:
        self._latest = None
