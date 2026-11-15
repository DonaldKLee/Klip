"""Real macOS implementation of `Desktop`, using Quartz events, the AX API and mss.

Coordinates are global display points with the origin at the top-left of the primary
display, which is what both Quartz events and the AX API use.
"""

from __future__ import annotations

import io
import os
import subprocess
import time
from collections import deque
from dataclasses import replace
from pathlib import Path

import ApplicationServices as AX
import Quartz
from AppKit import NSRunningApplication, NSWorkspace
from Foundation import NSBundle
from PIL import Image

from ..core.errors import ErrorCode, ToolError
from ..core.coords import DisplayGeometry, ImageGeometry, Rect
from ..core.keys import KeyCombo
from ..core.page import RawNode, RawPage
from ..core.placement import Placement, WindowFact, placement
from ..core.snapshot import ACTIONABLE_ROLES, AppInfo, RawElement, TextHit

AX_TIMEOUT_S = 1.0
# Switching desktops (Spaces) animates for up to about a second; wait for it to finish
# before anything looks at the screen.
ARRIVE_TIMEOUT_S = 2.5
ARRIVE_POLL_S = 0.1
SPACE_SETTLE_S = 0.35
MAX_AX_NODES = 4000
MAX_AX_DEPTH = 40
ELEMENT_ATTRS = ["AXRole", "AXSubrole", "AXTitle", "AXDescription", "AXValue", "AXPlaceholderValue", "AXPosition", "AXSize", "AXEnabled", "AXChildren"]
# Chromium and Electron apps only build their AX tree when asked to.
CHROMIUM_FLAGS = ("AXManualAccessibility", "AXEnhancedUserInterface")
# How long a Chromium app gets to build that tree, the first time it's asked.
AX_WAKE_S = 2.0
AX_WAKE_POLL_S = 0.1
# Reading a page (read_page): how far and how long the AX walk may go.
PAGE_FIND_NODES = 800
PAGE_FIND_DEPTH = 14
PAGE_MAX_NODES = 6000
PAGE_MAX_DEPTH = 60
PAGE_READ_S = 3.0
# Reading the whole page (read_page with all_text): a long page needs a longer walk.
PAGE_WHOLE_NODES = 40_000
PAGE_WHOLE_READ_S = 8.0
# xterm.js, the terminal in VS Code and the editors built on it. A DOM class, so it holds in every language.
TERMINAL_CLASSES = frozenset({"xterm-helper-textarea"})
APP_DIRS = ("/Applications", "/System/Applications", "/System/Applications/Utilities", str(Path.home() / "Applications"))
FLAG_MASKS = {
    "cmd": Quartz.kCGEventFlagMaskCommand,
    "ctrl": Quartz.kCGEventFlagMaskControl,
    "alt": Quartz.kCGEventFlagMaskAlternate,
    "shift": Quartz.kCGEventFlagMaskShift,
}
RETURN_KEY, TAB_KEY = 36, 48


def _ax_value(element, attribute):
    err, value = AX.AXUIElementCopyAttributeValue(element, attribute, None)
    return value if err == AX.kAXErrorSuccess else None


def _is_ax_error(value) -> bool:
    try:
        return AX.AXValueGetType(value) == AX.kAXValueAXErrorType
    except Exception:
        return False


def _text(value) -> str:
    if value is None or _is_ax_error(value):
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return str(value)
    return ""


def _point(value):
    if value is None or _is_ax_error(value):
        return None
    ok, p = AX.AXValueGetValue(value, AX.kAXValueCGPointType, None)
    return (p.x, p.y) if ok else None


def _size(value):
    if value is None or _is_ax_error(value):
        return None
    ok, s = AX.AXValueGetValue(value, AX.kAXValueCGSizeType, None)
    return (s.width, s.height) if ok else None


def _app_info(pid: int) -> AppInfo | None:
    app = NSRunningApplication.runningApplicationWithProcessIdentifier_(pid)
    if app is None:
        return None
    return AppInfo(name=str(app.localizedName() or ""), bundle_id=str(app.bundleIdentifier() or ""), pid=pid)


def _raw_from_values(values) -> tuple[RawElement | None, list]:
    role, subrole, title, desc, value, placeholder, pos, size, enabled, children = values
    role_s, subrole_s = _text(role), _text(subrole)
    children_list = list(children) if children is not None and not _is_ax_error(children) else []
    p, s = _point(pos), _size(size)
    if not role_s or p is None or s is None:
        return None, children_list
    secure = subrole_s == "AXSecureTextField"
    label = _text(title) or _text(desc) or _text(placeholder)
    return (
        RawElement(
            role=role_s,
            subrole=subrole_s,
            label=label,
            value="" if secure else _text(value),
            frame=Rect(p[0], p[1], s[0], s[1]),
            enabled=enabled is not False,
        ),
        children_list,
    )


def _raw_element(element) -> RawElement | None:
    err, values = AX.AXUIElementCopyMultipleAttributeValues(element, ELEMENT_ATTRS[:-1] + ["AXChildren"], 0, None)
    if err != AX.kAXErrorSuccess or values is None:
        return None
    raw, _ = _raw_from_values(list(values))
    return _with_title_element(raw, element)


# Fields whose name usually comes from a separate <label> (AXTitleUIElement), not from their own title.
_LABELLED_BY_ROLES = frozenset({"AXTextField", "AXTextArea", "AXComboBox", "AXSearchField", "AXPopUpButton", "AXCheckBox", "AXRadioButton"})


def _with_title_element(raw: RawElement | None, element) -> RawElement | None:
    """A form field with no title of its own, named by a <label for> in a web page: Chromium and WebKit
    give the label as AXTitleUIElement instead of AXTitle. Without it every field of a web form looks the
    same to the agent, and it has to guess which box is which. Reads one or two attributes, only for such fields."""
    if raw is None or raw.label or raw.secure or raw.role not in _LABELLED_BY_ROLES:
        return raw
    title_el = _ax_value(element, "AXTitleUIElement")
    if title_el is None or _is_ax_error(title_el):
        return raw
    text = _text(_ax_value(title_el, "AXValue")) or _text(_ax_value(title_el, "AXTitle")) or _child_text(title_el)
    text = " ".join(text.split())
    return replace(raw, label=text) if text else raw


def _url_text(value) -> str:
    if value is None or _is_ax_error(value):
        return ""
    try:
        return str(value.absoluteString())
    except Exception:
        return _text(value)


TEXT_ROLES = frozenset({"AXStaticText", "AXTextArea", "AXTextField", "AXHeading", "AXLink", "AXButton", "AXCell", "AXRow", "AXMenuItem", "AXRadioButton", "AXCheckBox", "AXTab"})
TEXT_FIND_S = 2.0


def _range_hit(node, start: int, length: int, screen: DisplayGeometry) -> TextHit | None:
    """The words' own rectangle when macOS gives it, else the element's, and None when it is off screen."""
    exact = True
    rect: Rect | None = None
    try:
        span = AX.AXValueCreate(AX.kAXValueCFRangeType, (start, length))
        err, bounds = AX.AXUIElementCopyParameterizedAttributeValue(node, "AXBoundsForRange", span, None)
        if err == AX.kAXErrorSuccess and bounds is not None:
            ok, box = AX.AXValueGetValue(bounds, AX.kAXValueCGRectType, None)
            if ok and box.size.width > 1 and box.size.height > 1:
                rect = Rect(float(box.origin.x), float(box.origin.y), float(box.size.width), float(box.size.height))
    except Exception:
        rect = None
    if rect is None:
        rect, exact = _frame_of(node), False
    if rect is None or rect.width < 2 or rect.height < 2 or not screen.contains(*rect.center):
        return None
    return TextHit(rect, exact)


def _frame_of(element) -> Rect | None:
    p, s = _point(_ax_value(element, "AXPosition")), _size(_ax_value(element, "AXSize"))
    return Rect(p[0], p[1], s[0], s[1]) if p is not None and s is not None else None


def _find_web_area(window):
    """The first AXWebArea under the window, breadth first, shallow. The front tab's page."""
    queue = deque([(window, 0)])
    visited = 0
    while queue and visited < PAGE_FIND_NODES:
        node, depth = queue.popleft()
        visited += 1
        if _text(_ax_value(node, "AXRole")) == "AXWebArea":
            return node
        if depth < PAGE_FIND_DEPTH:
            children = _ax_value(node, "AXChildren")
            if children is not None and not _is_ax_error(children):
                queue.extend((c, depth + 1) for c in children)
    return None


def _inside(frame: Rect | None, window: Rect | None) -> bool:
    if frame is None or window is None:
        return True
    return frame.x < window.x + window.width and frame.x + frame.width > window.x and frame.y < window.y + window.height and frame.y + frame.height > window.y


def _child_text(node) -> str:
    """The text of a heading, link or button that has no title of its own: its static-text children."""
    out: list[str] = []
    stack = [(node, 0)]
    while stack and len(out) < 20:
        n, depth = stack.pop()
        if _text(_ax_value(n, "AXRole")) == "AXStaticText":
            out.append(_text(_ax_value(n, "AXValue")))
        elif depth < 4:
            children = _ax_value(n, "AXChildren")
            if children is not None and not _is_ax_error(children):
                stack.extend((c, depth + 1) for c in reversed(list(children)))
    return " ".join(t for t in out if t)


def _scroll_positions(node) -> tuple[float | None, float | None]:
    """A scroll area's place along each axis (0 start, 1 end) from its scroll bars; None where it does not scroll that way."""
    out: list[float | None] = []
    for attribute in ("AXVerticalScrollBar", "AXHorizontalScrollBar"):
        bar = _ax_value(node, attribute)
        pos = None
        if bar is not None and not _is_ax_error(bar) and _ax_value(bar, "AXEnabled") is not False:
            value = _ax_value(bar, "AXValue")
            if isinstance(value, (int, float)) and not isinstance(value, bool):
                pos = min(1.0, max(0.0, float(value)))
        out.append(pos)
    return out[0], out[1]


def _collect_page(area, window: Rect | None, nodes: list[RawNode], deadline: float, max_nodes: int = PAGE_MAX_NODES) -> bool:
    """Depth first, so nodes come out in reading order. Reads attributes only. Password
    fields and the values of text fields are skipped (security rule 4). True if the whole
    tree was walked, False if it stopped at the node or time limit."""
    stack = [(area, 0)]
    visited = 0
    while stack and visited < max_nodes and time.monotonic() < deadline:
        node, depth = stack.pop()
        visited += 1
        role = _text(_ax_value(node, "AXRole"))
        subrole = _text(_ax_value(node, "AXSubrole"))
        if subrole == "AXSecureTextField" or role in ("AXTextField", "AXTextArea", "AXComboBox", "AXSearchField"):
            continue
        visible = _inside(_frame_of(node), window)
        if role == "AXStaticText":
            nodes.append(RawNode("text", _text(_ax_value(node, "AXValue")), visible=visible))
        elif role in ("AXHeading", "AXLink", "AXButton"):
            label = _text(_ax_value(node, "AXTitle")) or _text(_ax_value(node, "AXDescription")) or _child_text(node)
            if role == "AXHeading":
                level = _ax_value(node, "AXHeadingLevel")
                nodes.append(RawNode("heading", label, level=int(level) if isinstance(level, (int, float)) else 0, visible=visible))
            elif role == "AXLink":
                nodes.append(RawNode("link", label, href=_url_text(_ax_value(node, "AXURL")), visible=visible))
            else:
                nodes.append(RawNode("button", label, visible=visible))
        if depth < PAGE_MAX_DEPTH:
            children = _ax_value(node, "AXChildren")
            if children is not None and not _is_ax_error(children):
                stack.extend((c, depth + 1) for c in reversed(list(children)))
    return not stack


def _active_displays() -> list[int]:
    err, ids, count = Quartz.CGGetActiveDisplayList(16, None, None)
    return list(ids[:count]) if err == 0 and ids else [Quartz.CGMainDisplayID()]


def _display_rect(did: int) -> Rect:
    b = Quartz.CGDisplayBounds(did)
    return Rect(float(b.origin.x), float(b.origin.y), float(b.size.width), float(b.size.height))


def _display_holding(frame: Rect) -> int | None:
    """The display showing the largest part of `frame`."""
    best, best_area = None, 0.0
    for did in _active_displays():
        r = _display_rect(did)
        w = min(frame.x + frame.width, r.x + r.width) - max(frame.x, r.x)
        h = min(frame.y + frame.height, r.y + r.height) - max(frame.y, r.y)
        if w > 0 and h > 0 and w * h > best_area:
            best, best_area = did, w * h
    return best


class QuartzDesktop:
    """ghost-hands works on one display at a time: the one holding the window it last
    looked at or brought forward (the main display until then). Snapshots record their
    display, so switching displays makes older snapshots stale."""

    def __init__(self) -> None:
        self._woken: set[int] = set()
        self._display_id: int | None = None

    def _work_display(self) -> int:
        if self._display_id is not None and self._display_id in _active_displays():
            return self._display_id
        return Quartz.CGMainDisplayID()

    def permissions(self) -> dict[str, bool]:
        return {
            "accessibility": bool(AX.AXIsProcessTrusted()),
            "screenRecording": bool(Quartz.CGPreflightScreenCaptureAccess()),
        }

    def display(self) -> DisplayGeometry:
        did = self._work_display()
        bounds = Quartz.CGDisplayBounds(did)
        mode = Quartz.CGDisplayCopyDisplayMode(did)
        scale = 1.0
        if mode is not None and Quartz.CGDisplayModeGetWidth(mode):
            scale = Quartz.CGDisplayModeGetPixelWidth(mode) / Quartz.CGDisplayModeGetWidth(mode)
        return DisplayGeometry(
            width_pt=float(bounds.size.width),
            height_pt=float(bounds.size.height),
            origin_x=float(bounds.origin.x),
            origin_y=float(bounds.origin.y),
            backing_scale=float(scale),
        )

    def capture_jpeg(self, image: ImageGeometry, exclude_pids: set[int], quality: int = 70) -> bytes:
        frame = self._capture_without(exclude_pids)
        if frame is None:
            try:
                import mss

                r = _display_rect(self._work_display())
                with mss.mss() as sct:
                    shot = sct.grab({"left": int(r.x), "top": int(r.y), "width": int(r.width), "height": int(r.height)})
                    frame = Image.frombytes("RGB", shot.size, shot.bgra, "raw", "BGRX")
            except Exception:
                # Never fall back to a tool that writes the screen to a file (security rule 8).
                raise ToolError(ErrorCode.CAPTURE_FAILED, "Klip could not capture the screen. Check that Screen Recording is on for Klip.") from None
        frame = frame.resize((image.width_px, image.height_px), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        frame.save(out, format="JPEG", quality=quality, optimize=True)
        return out.getvalue()

    def _capture_without(self, exclude_pids: set[int]) -> Image.Image | None:
        """Composite every on-screen window except Klip's into one image of the work
        display. Returns None if macOS refuses, and the caller falls back to a full grab."""
        try:
            own = {os.getpid(), *exclude_pids}
            options = Quartz.kCGWindowListOptionOnScreenOnly
            infos = Quartz.CGWindowListCopyWindowInfo(options, Quartz.kCGNullWindowID) or []
            ids = [int(w[Quartz.kCGWindowNumber]) for w in infos if int(w.get(Quartz.kCGWindowOwnerPID, 0)) not in own]
            if not ids:
                return None
            bounds = Quartz.CGDisplayBounds(self._work_display())
            cg = Quartz.CGWindowListCreateImageFromArray(bounds, ids, Quartz.kCGWindowImageDefault)
            if cg is None or Quartz.CGImageGetWidth(cg) == 0:
                return None
            w, h = Quartz.CGImageGetWidth(cg), Quartz.CGImageGetHeight(cg)
            stride = Quartz.CGImageGetBytesPerRow(cg)
            data = Quartz.CGDataProviderCopyData(Quartz.CGImageGetDataProvider(cg))
            return Image.frombuffer("RGBA", (w, h), bytes(data), "raw", "BGRA", stride, 1).convert("RGB")
        except Exception:
            return None

    def target_app(self, exclude_pids: set[int]) -> AppInfo | None:
        options = Quartz.kCGWindowListOptionOnScreenOnly | Quartz.kCGWindowListExcludeDesktopElements
        windows = Quartz.CGWindowListCopyWindowInfo(options, Quartz.kCGNullWindowID) or []
        own = {os.getpid(), *exclude_pids}
        for w in windows:  # front to back
            pid = int(w.get(Quartz.kCGWindowOwnerPID, 0))
            if pid in own or w.get(Quartz.kCGWindowLayer, 1) != 0 or w.get(Quartz.kCGWindowAlpha, 1) == 0:
                continue
            bounds = w.get(Quartz.kCGWindowBounds) or {}
            if bounds.get("Width", 0) < 80 or bounds.get("Height", 0) < 60:
                continue
            info = _app_info(pid)
            if info is not None:
                # Work on the display showing this window.
                self._display_id = _display_holding(Rect(float(bounds.get("X", 0)), float(bounds.get("Y", 0)), float(bounds["Width"]), float(bounds["Height"]))) or self._display_id
                return info
        return None

    def elements(self, app: AppInfo, limit: int) -> list[RawElement]:
        root = AX.AXUIElementCreateApplication(app.pid)
        AX.AXUIElementSetMessagingTimeout(root, AX_TIMEOUT_S)
        for flag in CHROMIUM_FLAGS:
            AX.AXUIElementSetAttributeValue(root, flag, True)
        window = _ax_value(root, "AXFocusedWindow") or _ax_value(root, "AXMainWindow")
        starts = [w for w in (window, _ax_value(root, "AXMenuBar")) if w is not None]
        found: list[RawElement] = []
        queue = deque((s, 0) for s in starts)
        visited = 0
        while queue and visited < MAX_AX_NODES and len(found) < limit:
            node, depth = queue.popleft()
            visited += 1
            err, values = AX.AXUIElementCopyMultipleAttributeValues(node, ELEMENT_ATTRS, 0, None)
            if err != AX.kAXErrorSuccess or values is None:
                continue
            raw, children = _raw_from_values(list(values))
            if raw is not None and raw.role in ACTIONABLE_ROLES:
                raw = _with_title_element(raw, node) or raw
                if raw.role == "AXScrollArea":
                    v, h = _scroll_positions(node)
                    raw = replace(raw, scroll_v=v, scroll_h=h)
                found.append(raw)
            # Do not descend into closed menus: their items are not on screen.
            if depth < MAX_AX_DEPTH and not (raw is not None and raw.role == "AXMenuBarItem"):
                queue.extend((c, depth + 1) for c in children)
        return found

    def element_at(self, x: float, y: float):
        system = AX.AXUIElementCreateSystemWide()
        AX.AXUIElementSetMessagingTimeout(system, AX_TIMEOUT_S)
        err, element = AX.AXUIElementCopyElementAtPosition(system, x, y, None)
        if err != AX.kAXErrorSuccess or element is None:
            return None, None
        return _raw_element(element), self._pid_app(element)

    def _wake_chromium(self, pid: int) -> bool:
        """Ask an app for its AX tree, once. Until then a Chromium app reports no focus at all."""
        if pid <= 0 or pid in self._woken:
            return False
        self._woken.add(pid)
        root = AX.AXUIElementCreateApplication(pid)
        AX.AXUIElementSetMessagingTimeout(root, AX_TIMEOUT_S)
        for flag in CHROMIUM_FLAGS:
            AX.AXUIElementSetAttributeValue(root, flag, True)
        return True

    def focused_element(self, pid: int | None = None):
        woke = self._wake_chromium(pid or self.frontmost_pid())
        root = AX.AXUIElementCreateApplication(pid) if pid else AX.AXUIElementCreateSystemWide()
        AX.AXUIElementSetMessagingTimeout(root, AX_TIMEOUT_S)
        element = _ax_value(root, "AXFocusedUIElement")
        deadline = time.monotonic() + AX_WAKE_S
        while element is None and woke and time.monotonic() < deadline:
            time.sleep(AX_WAKE_POLL_S)
            element = _ax_value(root, "AXFocusedUIElement")
        if element is None:
            return None, _app_info(pid) if pid else None
        raw = _raw_element(element)
        classes = _ax_value(element, "AXDOMClassList")
        if raw is not None and classes is not None and TERMINAL_CLASSES.intersection(str(c) for c in classes):
            raw = replace(raw, terminal=True)
        return raw, self._pid_app(element)

    def frontmost_pid(self) -> int:
        app = NSWorkspace.sharedWorkspace().frontmostApplication()
        return int(app.processIdentifier()) if app is not None else 0

    def page(self, app: AppInfo, whole: bool = False) -> RawPage | None:
        """Read the front tab of a browser. Only reads attributes: no actions are performed."""
        woke = self._wake_chromium(app.pid)
        root = AX.AXUIElementCreateApplication(app.pid)
        AX.AXUIElementSetMessagingTimeout(root, AX_TIMEOUT_S)
        window = _ax_value(root, "AXFocusedWindow") or _ax_value(root, "AXMainWindow")
        if window is None:
            return None
        area = _find_web_area(window)
        deadline = time.monotonic() + AX_WAKE_S
        while area is None and woke and time.monotonic() < deadline:
            time.sleep(AX_WAKE_POLL_S)
            area = _find_web_area(window)
        if area is None:
            return None
        frame = _frame_of(window)
        page = RawPage(url=_url_text(_ax_value(area, "AXURL")), title=_text(_ax_value(area, "AXTitle")) or _text(_ax_value(window, "AXTitle")))
        if whole:
            page.complete = _collect_page(area, frame, page.nodes, time.monotonic() + PAGE_WHOLE_READ_S, PAGE_WHOLE_NODES)
        else:
            page.complete = _collect_page(area, frame, page.nodes, time.monotonic() + PAGE_READ_S)
        return page

    def document_url(self, app: AppInfo) -> str | None:
        """The file or address of the document in the app's front window, as the window reports it
        (AXDocument), else the address of a web page in it. Reads attributes only."""
        self._wake_chromium(app.pid)
        root = AX.AXUIElementCreateApplication(app.pid)
        AX.AXUIElementSetMessagingTimeout(root, AX_TIMEOUT_S)
        window = _ax_value(root, "AXFocusedWindow") or _ax_value(root, "AXMainWindow")
        if window is None:
            return None
        doc = _url_text(_ax_value(window, "AXDocument"))
        if doc:
            return doc
        area = _find_web_area(window)
        return _url_text(_ax_value(area, "AXURL")) or None if area is not None else None

    def document_text(self, path: str, progress=None):
        from .documents import extract

        return extract(path, progress)

    def text_ranges(self, app: AppInfo, needle: str, limit: int) -> list[TextHit]:
        """Where `needle` is in the app's front window. macOS gives the bounds of just those words
        (AXBoundsForRange) for most text; where it does not, the whole element is returned, marked inexact.
        Secure fields are never read. Only what is visible on this display is returned."""
        want = needle.strip().lower()
        if not want or limit < 1:
            return []
        root = AX.AXUIElementCreateApplication(app.pid)
        AX.AXUIElementSetMessagingTimeout(root, AX_TIMEOUT_S)
        for flag in CHROMIUM_FLAGS:
            AX.AXUIElementSetAttributeValue(root, flag, True)
        window = _ax_value(root, "AXFocusedWindow") or _ax_value(root, "AXMainWindow")
        if window is None:
            return []
        screen = self.display()
        hits: list[TextHit] = []
        queue = deque([window])
        visited = 0
        deadline = time.monotonic() + TEXT_FIND_S
        while queue and visited < MAX_AX_NODES and len(hits) < limit and time.monotonic() < deadline:
            node = queue.popleft()
            visited += 1
            if _text(_ax_value(node, "AXSubrole")) == "AXSecureTextField":
                continue
            role = _text(_ax_value(node, "AXRole"))
            if role in TEXT_ROLES:
                for attr in ("AXValue", "AXTitle", "AXDescription"):
                    text = _text(_ax_value(node, attr))
                    at = text.lower().find(want) if text else -1
                    if at < 0:
                        continue
                    hit = _range_hit(node, at, len(want), screen)
                    if hit is not None:
                        hits.append(hit)
                    break
            kids = _ax_value(node, "AXChildren")
            if kids is not None and not _is_ax_error(kids):
                queue.extend(list(kids))
        return hits

    def in_call(self) -> bool:
        """A microphone or camera is in use: probably a call, maybe a screen share. Unknown counts as no."""
        from .sensors import QuartzSensors

        try:
            sensors = QuartzSensors()
            return bool(sensors.mic_in_use() or sensors.camera_in_use())
        except Exception:
            return False

    def window_frame(self, app: AppInfo) -> Rect | None:
        root = AX.AXUIElementCreateApplication(app.pid)
        AX.AXUIElementSetMessagingTimeout(root, AX_TIMEOUT_S)
        window = _ax_value(root, "AXFocusedWindow") or _ax_value(root, "AXMainWindow")
        return _frame_of(window) if window is not None else None

    @staticmethod
    def _pid_app(element) -> AppInfo | None:
        err, pid = AX.AXUIElementGetPid(element, None)
        return _app_info(pid) if err == AX.kAXErrorSuccess else None

    def cursor(self) -> tuple[float, float]:
        loc = Quartz.CGEventGetLocation(Quartz.CGEventCreate(None))
        return float(loc.x), float(loc.y)

    @staticmethod
    def _post(event) -> None:
        Quartz.CGEventPost(Quartz.kCGHIDEventTap, event)

    def move_to(self, x: float, y: float) -> None:
        self._post(Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventMouseMoved, (x, y), Quartz.kCGMouseButtonLeft))

    def click(self, x: float, y: float, button: str = "left", count: int = 1) -> None:
        if button == "right":
            down, up, btn = Quartz.kCGEventRightMouseDown, Quartz.kCGEventRightMouseUp, Quartz.kCGMouseButtonRight
        else:
            down, up, btn = Quartz.kCGEventLeftMouseDown, Quartz.kCGEventLeftMouseUp, Quartz.kCGMouseButtonLeft
        # A real press: the pointer is already there, the button is held briefly, and
        # double-clicks are spaced. Web apps drop presses with no hold time.
        self.move_to(x, y)
        for n in range(1, count + 1):
            for kind, hold in ((down, 0.06), (up, 0.0)):
                ev = Quartz.CGEventCreateMouseEvent(None, kind, (x, y), btn)
                Quartz.CGEventSetIntegerValueField(ev, Quartz.kCGMouseEventClickState, n)
                self._post(ev)
                if hold:
                    time.sleep(hold)
            if n < count:
                time.sleep(0.08)

    def _left(self, kind, x: float, y: float) -> None:
        ev = Quartz.CGEventCreateMouseEvent(None, kind, (x, y), Quartz.kCGMouseButtonLeft)
        Quartz.CGEventSetIntegerValueField(ev, Quartz.kCGMouseEventClickState, 1)
        self._post(ev)

    # A held drag: the window server keeps the button down between these, as for a real mouse.
    def mouse_down(self, x: float, y: float) -> None:
        self.move_to(x, y)
        self._left(Quartz.kCGEventLeftMouseDown, x, y)

    def drag_to(self, x: float, y: float) -> None:
        self._left(Quartz.kCGEventLeftMouseDragged, x, y)

    def mouse_up(self, x: float, y: float) -> None:
        self._left(Quartz.kCGEventLeftMouseUp, x, y)

    def _key(self, code: int, flags: int = 0) -> None:
        for down in (True, False):
            ev = Quartz.CGEventCreateKeyboardEvent(None, code, down)
            Quartz.CGEventSetFlags(ev, flags)
            self._post(ev)
            if down:
                time.sleep(0.03)

    def type_char(self, ch: str) -> None:
        if ch == "\n":
            self._key(RETURN_KEY)
            return
        if ch == "\t":
            self._key(TAB_KEY)
            return
        units = len(ch.encode("utf-16-le")) // 2
        for down in (True, False):
            ev = Quartz.CGEventCreateKeyboardEvent(None, 0, down)
            Quartz.CGEventSetFlags(ev, 0)
            Quartz.CGEventKeyboardSetUnicodeString(ev, units, ch)
            self._post(ev)

    def press(self, combo: KeyCombo) -> None:
        flags = 0
        for m in combo.modifiers:
            flags |= FLAG_MASKS[m]
        self._key(combo.key_code, flags)

    def scroll(self, dx: int, dy: int) -> None:
        self._post(Quartz.CGEventCreateScrollWheelEvent(None, Quartz.kCGScrollEventUnitLine, 2, dy, dx))

    def resolve_app(self, name: str) -> AppInfo | None:
        lowered = name.lower().removesuffix(".app")
        for running in NSWorkspace.sharedWorkspace().runningApplications():
            if str(running.localizedName() or "").lower() == lowered and running.bundleIdentifier():
                return AppInfo(str(running.localizedName()), str(running.bundleIdentifier()), int(running.processIdentifier()))
        for directory in APP_DIRS:
            try:
                entries = os.listdir(directory)
            except OSError:
                continue
            for entry in entries:
                if entry.lower() == f"{lowered}.app":
                    bundle = NSBundle.bundleWithPath_(os.path.join(directory, entry))
                    if bundle is not None and bundle.bundleIdentifier():
                        return AppInfo(entry.removesuffix(".app"), str(bundle.bundleIdentifier()), 0)
        return None

    def open_app(self, app: AppInfo) -> AppInfo:
        subprocess.run(["open", "-b", app.bundle_id], check=True, timeout=10)
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            running = NSRunningApplication.runningApplicationsWithBundleIdentifier_(app.bundle_id)
            if running and len(running) > 0:
                pid = int(running[0].processIdentifier())
                opened = AppInfo(app.name, app.bundle_id, pid)
                self.activate(opened)
                return opened
            time.sleep(0.1)
        return app

    def quit_app(self, app: AppInfo, force: bool) -> bool:
        running = NSRunningApplication.runningApplicationWithProcessIdentifier_(app.pid)
        if running is None:
            return True
        if running.bundleIdentifier() != app.bundle_id:
            return False  # the pid was reused by another app; never quit that one
        if force:
            running.forceTerminate()
        else:
            running.terminate()
        deadline = time.monotonic() + 4
        while time.monotonic() < deadline:
            if running.isTerminated():
                return True
            time.sleep(0.1)
        return bool(running.isTerminated())

    def activate(self, app: AppInfo) -> None:
        """Bring the app forward with a window on this desktop, when it has one anywhere.
        macOS switches to the desktop (Space) holding the app's windows; this waits for
        that to finish. If no window arrives, it raises one through Accessibility, the
        way clicking the app's Dock icon does (un-minimizing it if needed)."""
        self._bring_forward(app)
        if self._wait_until_here(app.pid):
            return
        if self._raise_a_window(app.pid):
            self._bring_forward(app)
            self._wait_until_here(app.pid)

    def _bring_forward(self, app: AppInfo) -> None:
        running = NSRunningApplication.runningApplicationWithProcessIdentifier_(app.pid)
        if running is not None:
            if running.isHidden():
                running.unhide()
            # 1 | 2: all windows, ignoring other apps. macOS 14+ may refuse while another
            # app is active, so fall back to Launch Services, which always brings it forward.
            running.activateWithOptions_(3)
            time.sleep(0.15)
        front = NSWorkspace.sharedWorkspace().frontmostApplication()
        if (front is None or int(front.processIdentifier()) != app.pid) and app.bundle_id:
            subprocess.run(["open", "-b", app.bundle_id], check=False, timeout=5)

    def _wait_until_here(self, pid: int) -> bool:
        deadline = time.monotonic() + ARRIVE_TIMEOUT_S
        while time.monotonic() < deadline:
            if self.window_placement(pid) is Placement.HERE:
                time.sleep(SPACE_SETTLE_S)
                self._follow_window(pid)
                return True
            time.sleep(ARRIVE_POLL_S)
        return False

    def _raise_a_window(self, pid: int) -> bool:
        root = AX.AXUIElementCreateApplication(pid)
        AX.AXUIElementSetMessagingTimeout(root, AX_TIMEOUT_S)
        windows = _ax_value(root, "AXWindows") or []
        for window in windows:
            if _ax_value(window, "AXRole") != "AXWindow":
                continue
            if _ax_value(window, "AXMinimized") is True:
                AX.AXUIElementSetAttributeValue(window, "AXMinimized", False)
            AX.AXUIElementSetAttributeValue(window, "AXMain", True)
            AX.AXUIElementPerformAction(window, "AXRaise")
            return True
        return False

    def window_placement(self, pid: int) -> Placement:
        infos = Quartz.CGWindowListCopyWindowInfo(Quartz.kCGWindowListOptionOnScreenOnly | Quartz.kCGWindowListExcludeDesktopElements, Quartz.kCGNullWindowID) or []
        facts = []
        for w in infos:
            if int(w.get(Quartz.kCGWindowOwnerPID, 0)) != pid:
                continue
            b = w.get(Quartz.kCGWindowBounds) or {}
            frame = Rect(float(b.get("X", 0)), float(b.get("Y", 0)), float(b.get("Width", 0)), float(b.get("Height", 0)))
            facts.append(WindowFact(pid, int(w.get(Quartz.kCGWindowLayer, 1)), float(w.get(Quartz.kCGWindowAlpha, 1)), True, frame))
        return placement(pid, facts, [_display_rect(did) for did in _active_displays()])

    def _follow_window(self, pid: int) -> None:
        """Work on the display showing the app's largest visible window."""
        infos = Quartz.CGWindowListCopyWindowInfo(Quartz.kCGWindowListOptionOnScreenOnly | Quartz.kCGWindowListExcludeDesktopElements, Quartz.kCGNullWindowID) or []
        best, best_area = None, 0.0
        for w in infos:
            if int(w.get(Quartz.kCGWindowOwnerPID, 0)) != pid or w.get(Quartz.kCGWindowLayer, 1) != 0:
                continue
            b = w.get(Quartz.kCGWindowBounds) or {}
            area = float(b.get("Width", 0)) * float(b.get("Height", 0))
            if area > best_area:
                best, best_area = Rect(float(b.get("X", 0)), float(b.get("Y", 0)), float(b.get("Width", 0)), float(b.get("Height", 0))), area
        if best is not None:
            self._display_id = _display_holding(best) or self._display_id

    def frontmost_app(self, exclude_pids: set[int]) -> AppInfo | None:
        front = NSWorkspace.sharedWorkspace().frontmostApplication()
        if front is None:
            return None
        pid = int(front.processIdentifier())
        if pid in exclude_pids or pid == os.getpid():
            return None
        return _app_info(pid)
