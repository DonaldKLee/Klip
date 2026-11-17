"""Real macOS implementation of `Sensors` for proactive mode.

Reads only facts: the front app (window list), the front window's AXTitle for watched
apps, AXFullScreen, whether the front window is a dialog or sheet (its subrole and child roles, no text), seconds since the last key press (CGEventSource, no Input Monitoring
needed, verified on the demo Mac), how many times anything was copied (the pasteboard's
change count, which needs no permission; the clipboard itself is never read), the lid state from the IO registry, whether any app
is using the microphone or a camera (CoreAudio, CoreMediaIO; no permission, no audio or
video read), and, only if the user turned it on and allowed it, calendar event times.
Only when main turned them on: seconds since the last scroll (CGEventSource, like keys), and
the address of a watched browser's front tab from AXDocument or the web area's AXURL, which
the caller cuts to a bare domain at once. No page text, no AXSelectedText, no field values.
Also only when main turned it on (D83): the badge on the Dock icons of a few messaging apps,
read from the Dock's own accessibility tree; never anything inside those apps.
"""

from __future__ import annotations


import struct
import subprocess
import threading
import time
from collections import deque
from typing import Any

import ApplicationServices as AX
import Quartz
from AppKit import NSPasteboard

from ..core.clipboard import is_concealed
from ..core.sensing import is_dialog, meeting_link
from ..core.snapshot import AppInfo
from .quartz import AX_TIMEOUT_S, QuartzDesktop, _ax_value, _is_ax_error, _text, _url_text

IOREG = "/usr/sbin/ioreg"
# Finding a tab's web area walks a little of the window's AX tree. Energy (D72): walk only when
# the window or its title changed (a new tab or page), at most this far, and reuse it between.
AREA_NODES = 300
AREA_DEPTH = 10
AREA_BUDGET_S = 0.25
AREA_TTL_S = 30.0


def _shallow_web_area(window):
    """The first AXWebArea under the window, breadth first, small and time-bounded."""
    queue = deque([(window, 0)])
    visited = 0
    deadline = time.monotonic() + AREA_BUDGET_S
    while queue and visited < AREA_NODES and time.monotonic() < deadline:
        node, depth = queue.popleft()
        visited += 1
        if _text(_ax_value(node, "AXRole")) == "AXWebArea":
            return node
        if depth < AREA_DEPTH:
            children = _ax_value(node, "AXChildren")
            if children is not None and not _is_ax_error(children):
                queue.extend((c, depth + 1) for c in children)
    return None


class QuartzSensors:
    def __init__(self) -> None:
        self._desktop = QuartzDesktop()
        # One sample asks for the focused window up to three times (title, full screen, dialog):
        # ask the app once per sample instead of waking it three times.
        self._focused: tuple[int, float, Any] | None = None
        # The last title read per sample, and the web area found for it: (key, when, area or None).
        self._title: tuple[int, str | None] = (0, None)
        self._area: tuple[tuple[int, str | None], float, Any] | None = None

    def permissions(self) -> dict[str, bool]:
        return {"accessibility": bool(AX.AXIsProcessTrusted())}

    def frontmost(self, exclude_pids: set[int]) -> AppInfo | None:
        return self._desktop.target_app(exclude_pids)

    def _focused_window(self, app: AppInfo):
        now = time.monotonic()
        if self._focused is not None and self._focused[0] == app.pid and now - self._focused[1] < 0.5:
            return self._focused[2]
        root = AX.AXUIElementCreateApplication(app.pid)
        AX.AXUIElementSetMessagingTimeout(root, AX_TIMEOUT_S)
        window = _ax_value(root, "AXFocusedWindow") or _ax_value(root, "AXMainWindow")
        self._focused = (app.pid, now, window)
        return window

    def window_title(self, app: AppInfo) -> str | None:
        window = self._focused_window(app)
        title = _ax_value(window, "AXTitle") if window is not None else None
        title = title if isinstance(title, str) else None
        self._title = (app.pid, title)
        return title

    def page_url(self, app: AppInfo) -> str | None:
        """Attributes only. It never wakes a Chromium app's AX tree (that costs the browser
        energy all the time), so a browser that hasn't built one reports None."""
        window = self._focused_window(app)
        if window is None:
            return None
        doc = _url_text(_ax_value(window, "AXDocument"))
        if doc.startswith(("http://", "https://")):
            return doc
        key = (app.pid, self._title[1] if self._title[0] == app.pid else None)
        now = time.monotonic()
        cached = self._area
        if cached is not None and cached[0] == key and 0 <= now - cached[1] < AREA_TTL_S:
            if cached[2] is None:
                return None
            url = _url_text(_ax_value(cached[2], "AXURL"))
            if url:
                return url
        area = _shallow_web_area(window)
        self._area = (key, now, area)
        return (_url_text(_ax_value(area, "AXURL")) or None) if area is not None else None

    def is_full_screen(self, app: AppInfo) -> bool:
        window = self._focused_window(app)
        return window is not None and _ax_value(window, "AXFullScreen") is True

    def dialog_open(self, app: AppInfo) -> bool | None:
        window = self._focused_window(app)
        if window is None:
            return None
        children = _ax_value(window, "AXChildren")
        roles: list[str] = []
        try:
            for child in list(children or [])[:40]:
                role = _ax_value(child, "AXRole")
                if isinstance(role, str):
                    roles.append(role)
        except Exception:
            roles = []
        return is_dialog(_ax_value(window, "AXSubrole"), _ax_value(window, "AXModal"), roles)

    def lid_closed(self) -> bool | None:
        try:
            out = subprocess.run([IOREG, "-r", "-k", "AppleClamshellState", "-d", "1"], capture_output=True, text=True, timeout=2, env={"PATH": "/usr/bin:/bin"}).stdout
        except (OSError, subprocess.SubprocessError):
            return None
        for line in out.splitlines():
            if '"AppleClamshellState"' in line:
                return line.rstrip().endswith("Yes")
        return None

    def seconds_since_key(self) -> float:
        return float(Quartz.CGEventSourceSecondsSinceLastEventType(Quartz.kCGEventSourceStateHIDSystemState, Quartz.kCGEventKeyDown))

    def seconds_since_scroll(self) -> float | None:
        try:
            return float(Quartz.CGEventSourceSecondsSinceLastEventType(Quartz.kCGEventSourceStateHIDSystemState, Quartz.kCGEventScrollWheel))
        except Exception:
            return None

    def seconds_since_input(self) -> float:
        return float(Quartz.CGEventSourceSecondsSinceLastEventType(Quartz.kCGEventSourceStateHIDSystemState, Quartz.kCGAnyInputEventType))

    def dock_badges(self, names: set[str]) -> dict[str, str] | None:
        """AXStatusLabel of the Dock items with these names (D83). The Dock's own AX tree, not
        the apps': no app is woken or asked anything, and nothing but the badge is read."""
        if not names:
            return None
        try:
            from AppKit import NSRunningApplication

            dock = NSRunningApplication.runningApplicationsWithBundleIdentifier_("com.apple.dock")
            if not dock:
                return None
            root = AX.AXUIElementCreateApplication(dock[0].processIdentifier())
            AX.AXUIElementSetMessagingTimeout(root, AX_TIMEOUT_S)
            out: dict[str, str] = {}
            for lst in _ax_value(root, "AXChildren") or []:
                if _text(_ax_value(lst, "AXRole")) != "AXList":
                    continue
                for item in _ax_value(lst, "AXChildren") or []:
                    title = _text(_ax_value(item, "AXTitle"))
                    if title not in names:
                        continue
                    badge = _ax_value(item, "AXStatusLabel")
                    if isinstance(badge, str) and badge:
                        out[title] = badge[:8]
            return out
        except Exception:
            return None

    def copies(self) -> int | None:
        try:
            return int(NSPasteboard.generalPasteboard().changeCount())
        except Exception:
            return None

    def clipboard_text(self) -> str | None:
        try:
            pb = NSPasteboard.generalPasteboard()
            if is_concealed(list(pb.types() or [])):
                return None
            text = pb.stringForType_("public.utf8-plain-text")
            return str(text) if text is not None else None
        except Exception:
            return None

    def mic_in_use(self) -> bool | None:
        """Whether any app is recording from the default input device. Never reads audio."""
        try:
            import CoreAudio as CA

            def u32(obj: int, sel: int) -> int | None:
                addr = CA.AudioObjectPropertyAddress(sel, CA.kAudioObjectPropertyScopeGlobal, CA.kAudioObjectPropertyElementMain)
                err, _n, data = CA.AudioObjectGetPropertyData(obj, addr, 0, b"", 4, None)
                return None if err else struct.unpack("<I", bytes(data)[:4])[0]

            dev = u32(CA.kAudioObjectSystemObject, CA.kAudioHardwarePropertyDefaultInputDevice)
            if not dev:
                return None
            running = u32(dev, CA.kAudioDevicePropertyDeviceIsRunningSomewhere)
            return None if running is None else running != 0
        except Exception:
            return None

    def camera_in_use(self) -> bool | None:
        """Whether any app is using any camera. Never reads video."""
        try:
            import CoreMediaIO as CM

            scope, element = CM.kCMIOObjectPropertyScopeGlobal, CM.kCMIOObjectPropertyElementMain
            addr = CM.CMIOObjectPropertyAddress(CM.kCMIOHardwarePropertyDevices, scope, element)
            err, size = CM.CMIOObjectGetPropertyDataSize(CM.kCMIOObjectSystemObject, addr, 0, None, None)
            if err or not size:
                return None
            err, _q, used, data = CM.CMIOObjectGetPropertyData(CM.kCMIOObjectSystemObject, addr, 0, None, size, None, None)
            if err:
                return None
            running = CM.CMIOObjectPropertyAddress(CM.kCMIODevicePropertyDeviceIsRunningSomewhere, scope, element)
            for dev in struct.unpack(f"<{used // 4}I", bytes(data)[:used]):
                e, _q2, _u, d = CM.CMIOObjectGetPropertyData(dev, running, 0, None, 4, None, None)
                if not e and struct.unpack("<I", bytes(d)[:4])[0]:
                    return True
            return False
        except Exception:
            return None

    # ---- calendar (only when the user turned it on in Settings) -------------------------

    _store: Any = None
    _asked = False

    def calendar_access(self) -> str:
        """granted, denied or not_determined."""
        try:
            import EventKit as EK

            status = EK.EKEventStore.authorizationStatusForEntityType_(EK.EKEntityTypeEvent)
            if status in (getattr(EK, "EKAuthorizationStatusFullAccess", 3), EK.EKAuthorizationStatusAuthorized):
                return "granted"
            return "not_determined" if status == EK.EKAuthorizationStatusNotDetermined else "denied"
        except Exception:
            return "denied"

    def request_calendar(self) -> None:
        """Ask macOS once. The answer arrives later; `events` returns None until it's yes."""
        if self._asked:
            return
        self._asked = True
        try:
            import EventKit as EK
            from Foundation import NSBundle

            # A command-line tool has no Info.plist; macOS needs this text before it asks.
            info = NSBundle.mainBundle().infoDictionary()
            info["NSCalendarsFullAccessUsageDescription"] = "Klip’s proactive mode checks when your next meeting starts. Event titles and notes stay on this Mac."
            info["NSCalendarsUsageDescription"] = info["NSCalendarsFullAccessUsageDescription"]
            store = EK.EKEventStore.alloc().init()
            done = threading.Event()
            if hasattr(store, "requestFullAccessToEventsWithCompletion_"):
                store.requestFullAccessToEventsWithCompletion_(lambda granted, err: done.set())
            else:
                store.requestAccessToEntityType_completion_(EK.EKEntityTypeEvent, lambda granted, err: done.set())
            done.wait(0.1)
        except Exception:
            pass

    def events(self, within_s: int) -> list[dict[str, Any]] | None:
        """Timed events from now to `within_s` ahead (and ones under way): times and an https video link only."""
        if self.calendar_access() != "granted":
            return None
        try:
            import EventKit as EK
            from Foundation import NSDate

            if self._store is None:
                self._store = EK.EKEventStore.alloc().init()
            now = time.time()
            start = NSDate.dateWithTimeIntervalSince1970_(now - 4 * 3600)
            end = NSDate.dateWithTimeIntervalSince1970_(now + within_s)
            pred = self._store.predicateForEventsWithStartDate_endDate_calendars_(start, end, None)
            out = []
            for ev in self._store.eventsMatchingPredicate_(pred) or []:
                if ev.isAllDay():
                    continue
                s = ev.startDate().timeIntervalSince1970()
                e = ev.endDate().timeIntervalSince1970()
                if e <= now:
                    continue
                url = ev.URL()
                link = meeting_link(str(url.absoluteString()) if url is not None else None, ev.location(), ev.notes())
                out.append({"startAt": int(s * 1000), "endAt": int(e * 1000), "link": link})
            return out
        except Exception:
            return None


__all__ = ["QuartzSensors"]
