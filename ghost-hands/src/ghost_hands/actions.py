"""The actuator: every tool goes through here.

The order for each action is fixed:
  1. validate arguments and resolve the target (app, element, point)
  2. ask the bridge for a decision      -> deny or no bridge: stop, nothing happened
  3. report progress (the ghost glides to the target)
  4. execute, checking for abort (Esc, Stop, Quit) between every step
  5. report the result
No code path synthesizes input without an `allow` from step 2.
"""

from __future__ import annotations

import base64
import json
import math
import os
import re
import secrets
import threading
import time
from dataclasses import dataclass
from typing import Any

from .bridge import Bridge, Decision
from .core.coords import drag_path, fit_image, glide_duration, glide_path, image_to_point, point_to_image
from .core.errors import ErrorCode, ToolError
from .core.keys import has_line_break, parse_combo
from .core.document import build_document, check_path, file_path_from_url
from .core.page import RawPage, build_page, is_browser
from .core.placement import note as placement_note
from .core import marks as marking
from .core import plan as planning
from .core.progress import ACTING_KINDS, Progress
from .core.thumbnail import thumbnail
from .core.snapshot import AppInfo, MAX_ELEMENTS, RawElement, SnapshotStore, build_elements, view_fingerprint
from .macos.interface import Desktop

# Before taking the cursor, wait until the user's hand is still: STILL_SAMPLES readings
# HANDS_OFF_POLL_S apart, each within STILL_PT of the last, for at most HANDS_OFF_MAX_S.
# Right after the user clicks Approve, a trackpad still drifts for a moment.
STILL_PT = 1.5
STILL_SAMPLES = 3
HANDS_OFF_POLL_S = 0.05
HANDS_OFF_MAX_S = 1.2
# The ghost hovers on the target briefly before clicking, so the user sees where it will
# click, and so web pages register the hover before the press.
CLICK_DWELL_S = 0.18
FRONTMOST_WAIT_S = 1.0
# An app that just came to the front reports no focus for a moment (60 ms in VS Code).
FOCUS_SETTLE_S = 0.5
TYPE_CHAR_DELAY_S = 0.012
MAX_TYPE_CHARS = 2000
# Notes (D43). Limits match app/src/shared/notes.ts.
MAX_NOTE_BYTES = 64 * 1024
MAX_NOTE_TITLE_CHARS = 120
# Pointing: the caption shown beside the ghost while it points (app/src/shared/protocol.ts).
MAX_CAPTION_CHARS = 80
POINT_GLIDE_MIN_S = 0.4
NOTE_FORMATS = ('md', 'txt')
MAX_SCROLL = 25
# A text-only look that finds fewer controls than this suggests the app draws its own UI.
THIN_TREE = 6
# A read is shown as a scan: the ghost sweeps the window being read. Even a quick read stays on screen this long, so it can be seen.
SCAN_MIN_S = 0.6
SCAN_PROGRESS_MIN_S = 0.12
# After a scroll, wait for the content to settle before looking again.
SCROLL_SETTLE_S = 0.25
MAX_WAIT_S = 10.0
STEP_S = 1 / 60
# Press-hold-drag limits (docs/03-drag-gesture.md).
MAX_HOLD_MS = 5000
MIN_DRAG_MS, MAX_DRAG_MS = 50, 5000
MIN_DRAG_STEPS, MAX_DRAG_STEPS = 2, 300
# Crew mode (docs/04-crew-voice-glance.md). Limits match app/src/shared/protocol.ts.
MAX_CREW_TASK_CHARS = 2000
MAX_RECIPE_BYTES = 8 * 1024
# A follow-up question (ask_user, D82). The same limits Klip checks on its side.
MAX_QUESTION_CHARS = 300
MAX_OPTION_CHARS = 80
MIN_OPTIONS, MAX_OPTIONS = 2, 3
# Klip stops waiting after 110 s; wait a little longer so its answer decides, and stay under the CLIs' 150 s tool limit.
QUESTION_WAIT_S = 125
MAX_CREW_WAIT_S = 120
CREW_JOB_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


@dataclass
class Observation:
    summary: dict[str, Any]
    jpeg: bytes | None


# watch_screen (study-tools spec). The policy engine holds the real caps (12 frames, 60 s);
# these only reject nonsense before a request is made.
WATCH_GUARD_FRAMES = 120
WATCH_GUARD_SECONDS = 600
WATCH_LONG_EDGE = 640
WATCH_JPEG_QUALITY = 60
WATCH_SLICE_S = 0.1


@dataclass
class Watched:
    """Frames taken in memory, each with its time from the start, and why a watch ended early."""

    frames: list[tuple[float, bytes]]
    asked: int
    seconds: int
    stopped: str | None = None


class Actuator:
    def __init__(self, desktop: Desktop, bridge: Bridge, sleep=time.sleep, exclude_pids: set[int] | None = None, blocked_apps: frozenset[str] | None = None, home: str | None = None) -> None:
        self.desktop = desktop
        # Where read_document may read: this folder and mounted drives (core/document.py).
        self._home = home if home is not None else os.path.expanduser("~")
        self.bridge = bridge
        self.snapshots = SnapshotStore()
        self._sleep = sleep
        self._exclude = exclude_pids if exclude_pids is not None else _pids_from_env()
        # Bundle ids Klip's policy blocks, handed over by Klip at start, so a watch can stop the moment one comes to the front.
        self._blocked = blocked_apps if blocked_apps is not None else _blocked_from_env()
        # The app the ghost is working in: from the latest observation or click. Keys and
        # text go here even if Klip's panel took focus while the user approved something.
        self._work_app: AppInfo | None = None
        # Whether the last steps changed the screen, and what has been tried (core/progress.py).
        self.progress = Progress()
        # The agent's own plan, shown to the user as a checklist (core/plan.py). Display only.
        self.plan: planning.Plan | None = None
        # Doodle marks (core/marks.py): a counter so each set has its own id, and the watcher that keeps them in place.
        # The run id makes those ids unique across processes too: the counter starts over in every chat.
        self._mark_revision = 0
        self._mark_run = secrets.token_hex(4)
        self._marks_stop: threading.Event | None = None
        self.mark_watch = True
        self._pending_kind: object = None

    # ---- shared steps -----------------------------------------------------------

    def _decide(self, action: dict[str, Any], preview: str | None = None) -> str:
        return self._decide_with_detail(action, preview)[0]

    def _decide_with_detail(self, action: dict[str, Any], preview: str | None = None) -> tuple[str, str]:
        if preview is None:
            rid, decision = self.bridge.request(action)
        else:
            rid, decision = self.bridge.request(action, preview)
        self._raise_if_denied(decision)
        self._pending_kind = action.get("kind")
        self.progress.acted(self._pending_kind)
        return rid, decision.detail

    def _raise_if_denied(self, decision: Decision) -> None:
        if not decision.allowed:
            if decision.reason == "aborted":
                self.bridge.check_abort()
            raise ToolError(ErrorCode.POLICY_DENIED, decision.reason or "Klip did not allow this action")

    def _check_user(self, expected=None) -> None:
        """Stop if the user pressed Esc, Stop or Quit. Moving the mouse does not stop a
        task (D52), so `expected`, where the cursor was put, is no longer compared."""
        self.bridge.check_abort()

    def _wait_for_hands_off(self) -> tuple[float, float]:
        """Give the cursor a moment to settle, then return where it rests.

        Right after the user clicks Approve their hand is still on the mouse. Waiting for
        it to stop keeps the glide from starting mid-drift, but it never ends the task: moving
        the mouse no longer takes control back (D52). Esc, Stop and the corner button do."""
        last = self.desktop.cursor()
        still = 1
        for _ in range(round(HANDS_OFF_MAX_S / HANDS_OFF_POLL_S)):
            if still >= STILL_SAMPLES:
                return last
            self.bridge.check_abort()
            self._sleep(HANDS_OFF_POLL_S)
            now = self.desktop.cursor()
            still = still + 1 if math.dist(now, last) <= STILL_PT else 1
            last = now
        return last

    def _ensure_frontmost(self, app: AppInfo | None) -> None:
        """Bring the app the action is for to the front. Part of executing an allowed
        action, never a substitute for one."""
        if app is None or app.pid <= 0 or app.pid in self._exclude:
            return
        if self.desktop.frontmost_pid() == app.pid:
            return
        self.desktop.activate(app)
        for _ in range(round(FRONTMOST_WAIT_S / HANDS_OFF_POLL_S)):
            self._sleep(HANDS_OFF_POLL_S)
            if self.desktop.frontmost_pid() == app.pid:
                return

    def _glide(self, rid: str, target: tuple[float, float], bounds) -> None:
        start = self._wait_for_hands_off()
        duration = glide_duration(start, target)
        self.bridge.progress(rid, "moving", {"from": _pt(start), "to": _pt(target), "durationMs": round(duration * 1000)})
        drawn: list[tuple[float, float]] = [start]
        for point in glide_path(start, target, duration, STEP_S, bounds):
            self._check_route(drawn)
            self.desktop.move_to(*point)
            drawn.append(point)
            self._sleep(STEP_S)
        # Let the cursor catch up with the last posted event before the final check.
        for _ in range(6):
            if math.dist(self.desktop.cursor(), target) <= STILL_PT:
                break
            self._sleep(0.02)
        self._check_route(drawn[-2:])

    def _check_route(self, drawn: list[tuple[float, float]]) -> None:
        # Only Esc, Stop and Quit end a task. The user's own mouse movement is ignored (D52):
        # each step puts the cursor back on the route.
        self.bridge.check_abort()

    def _input_target(self):
        """The focused element and app for keys and text. Reads the work app's focus
        directly, so it is right even while Klip's panel is the active app."""
        app = self._work_app
        if app is None or app.pid <= 0:
            focused, owner = self.desktop.focused_element(None)
            # Focus it can't read still has an app: the policy needs to know it's an editor.
            return focused, owner or self.desktop.frontmost_app(self._exclude)
        focused, owner = self.desktop.focused_element(app.pid)
        return focused, owner or app

    def _refuse_terminal(self, app: AppInfo | None, settle: bool = False):
        """The focused element in `app`, read just before input. Klip's decision can come
        while the app is still behind another one, when macOS can't say what has focus
        inside it, so a terminal only shows up here, with the app in front. Right after
        coming to the front the app reports no focus for a moment: `settle` waits that out.
        It asks the app itself, since system-wide focus can still be the previous app's."""
        pid = app.pid if app is not None and app.pid > 0 else None
        now, _ = self.desktop.focused_element(pid)
        for _ in range(round(FOCUS_SETTLE_S / HANDS_OFF_POLL_S) if settle else 0):
            if now is not None:
                break
            self._sleep(HANDS_OFF_POLL_S)
            now, _ = self.desktop.focused_element(pid)
        if now is not None and now.terminal:
            raise ToolError(ErrorCode.TERMINAL, "focus is in a terminal; stopped")
        return now

    def _run(self, rid: str, fn, summary: str) -> str:
        """Run the side effect, report the outcome, and convert unexpected errors."""
        try:
            fn()
        except ToolError as err:
            self.bridge.result(rid, False, err.message, err.code)
            raise
        except Exception as exc:  # macOS API failure: report it, never crash the server
            self.bridge.result(rid, False, str(exc), ErrorCode.ACTION_FAILED)
            raise ToolError(ErrorCode.ACTION_FAILED, str(exc)) from exc
        self.bridge.result(rid, True, summary)
        if self._pending_kind in ACTING_KINDS:
            self.progress.did(summary)
        return summary

    def _require_permission(self, name: str) -> None:
        if not self.desktop.permissions().get(name, False):
            pretty = {"accessibility": "Accessibility", "screenRecording": "Screen Recording"}[name]
            raise ToolError(ErrorCode.PERMISSION_MISSING, f"macOS {pretty} permission is not granted to Klip")

    def _show_sent(self, rid: str, jpeg: bytes | None) -> None:
        """Best effort, after the result already went: nothing here may fail the look."""
        if not jpeg:
            return
        try:
            small = thumbnail(jpeg)
            if small is not None:
                self.bridge.image(rid, base64.b64encode(small).decode("ascii"))
        except Exception:  # noqa: BLE001 - a copy for display only; the agent already has its image
            pass

    # ---- tools ------------------------------------------------------------------

    def observe(self, include_screenshot: bool = True) -> Observation:
        self.bridge.ensure_connected()
        self._require_permission("accessibility")
        if include_screenshot:
            self._require_permission("screenRecording")
        # The target app decides which display to look at, so find it first.
        app = self.desktop.target_app(self._exclude)
        display = self.desktop.display()
        rid = self._decide({"kind": "observe", "app": app.to_dict() if app else None, "screenshot": include_screenshot})
        image = fit_image(display)
        jpeg = None
        raw: list[RawElement] = []

        def work() -> None:
            nonlocal jpeg, raw
            started = time.monotonic()
            self._scan(rid, app)
            if include_screenshot:
                jpeg = self.desktop.capture_jpeg(image, self._exclude)
            if app is not None:
                raw = self.desktop.elements(app, limit=MAX_ELEMENTS * 4)
            self._dwell(started)

        self._run(rid, work, "observed the screen")
        # The user sees what left their Mac: a small copy of this exact image goes to Klip's chat.
        self._show_sent(rid, jpeg)
        elements = build_elements(raw, display, image)
        snap = self.snapshots.add(display, image, app, elements)
        if app is not None:
            self._work_app = app
        # The active app may have no window here (another desktop or display), and then
        # the screenshot shows some other app. Say so, so the agent doesn't act on that one.
        front = self.desktop.frontmost_app(self._exclude)
        away = placement_note(front.name, self.desktop.window_placement(front.pid)) if front is not None and (app is None or front.pid != app.pid) else None
        summary = {
            "snapshot_id": snap.id,
            "app": app.name if app else None,
            **({"note": away} if away else {}),
            "screenshot_size": [image.width_px, image.height_px],
            "screenshot": "attached" if include_screenshot else "none: this look is text only, so no image of the screen was taken or sent",
            "coordinates": ("All boxes and x/y values are pixels in this screenshot. " if include_screenshot else "All boxes and x/y values are pixels in the screen image Klip uses (no image was taken). ") + "box is [x, y, width, height].",
            "more": "Only what is visible is listed. A ScrollArea shows how far along it is and which ways it can still move: scroll it by passing its element_id. To READ a long page or file, do not scroll: use read_page with all_text=true (web pages) or read_document (PDF, Word, text files in the front window). The instructions list more ways.",
            "elements": [e.to_model() for e in elements],
            # Did the last step work, and what next? Escalating advice when nothing has changed (core/progress.py).
            "progress": {**self.progress.looked(view_fingerprint(raw, display), app.bundle_id if app else None), **self._plan_note()},
        }
        if not include_screenshot and len(elements) < THIN_TREE:
            # Text only is the default, so nothing is sent that the task does not need. Say how to get more when the tree is thin.
            summary["text_only_hint"] = "Few controls were found. If you need to see the screen (a canvas, an image, a custom-drawn app), call observe_screen with include_screenshot=true. Klip asks the user first, once per task."
        return Observation(summary=summary, jpeg=jpeg)

    def read_page(self, all_text: bool = False, offset: int = 0) -> dict[str, Any]:
        """URL, title, text and outline of the front browser tab. By default only the text in view;
        with `all_text` the whole page, in chunks (`offset` continues). Reads the AX tree
        only: no click, key, scroll or developer tools. The policy is asked first, so a blocked
        app is refused before anything is read and its name is not echoed back."""
        if not isinstance(all_text, bool):
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "all_text must be true or false")
        if not isinstance(offset, int) or isinstance(offset, bool) or offset < 0:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "offset must be a whole number, 0 or more")
        self.bridge.ensure_connected()
        self._require_permission("accessibility")
        app = self.desktop.target_app(self._exclude)
        rid = self._decide({"kind": "read_page", "app": app.to_dict() if app else None})
        page: RawPage | None = None

        def work() -> None:
            nonlocal page
            if app is None or not is_browser(app.bundle_id):
                raise ToolError(ErrorCode.NOT_A_BROWSER, f"read_page reads Safari and Chromium browsers; the front app is {app.name if app else 'not known'}. Use observe_screen instead.")
            started = time.monotonic()
            self._scan(rid, app)
            page = self.desktop.page(app, whole=all_text)
            self._dwell(started)
            if page is None:
                raise ToolError(ErrorCode.ACTION_FAILED, f"no web page was found in {app.name}'s front window")

        self._run(rid, work, "read the page")
        assert page is not None
        result = build_page(page, whole=all_text, offset=offset)
        result["app"] = app.name if app else None
        return result

    def read_document(self, page: int | None = None, offset: int = 0) -> dict[str, Any]:
        """The text of the document open in the front window: a PDF page by page, or a text,
        Word, RTF or HTML file in chunks. The agent never gives a path: it comes from the window's
        own document, so only what the user is looking at can be read. The policy is asked first
        (it is look-only, like read_page), nothing is opened, run or written, and a locked PDF
        is not unlocked."""
        if page is not None and (not isinstance(page, int) or isinstance(page, bool)):
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "page must be a whole number, starting at 1")
        if not isinstance(offset, int) or isinstance(offset, bool) or offset < 0:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "offset must be a whole number, 0 or more")
        self.bridge.ensure_connected()
        self._require_permission("accessibility")
        app = self.desktop.target_app(self._exclude)
        rid = self._decide({"kind": "read_document", "app": app.to_dict() if app else None})
        result: dict[str, Any] = {}

        def work() -> None:
            if app is None:
                raise ToolError(ErrorCode.NO_DOCUMENT, "no app is in front")
            path = file_path_from_url(self.desktop.document_url(app))
            if path is None:
                raise ToolError(
                    ErrorCode.NO_DOCUMENT,
                    f"the front window of {app.name} has no document file on this Mac (it may be a web page, a document that is not saved, or a file on a website). For a web page use read_page with all_text=true; otherwise use observe_screen.",
                )
            real = check_path(path, self._home)
            started = time.monotonic()
            self._scan(rid, app, 0.0)
            last = [0.0]

            def reading(done: int, total: int) -> None:
                # Real progress: pages read so far. Throttled so a long document does not flood the bridge.
                if total > 0 and (done == total or time.monotonic() - last[0] >= SCAN_PROGRESS_MIN_S):
                    last[0] = time.monotonic()
                    self._scan(rid, app, done / total, f"page {done} of {total}")
                    self.bridge.check_abort()

            doc = self.desktop.document_text(real, reading)
            self._dwell(started)
            result.update(build_document(os.path.basename(real), doc, page, offset))

        self._run(rid, work, "read the document")
        result["app"] = app.name if app else None
        return result

    def point_at(self, snapshot_id: str, element_id: str, caption: str = "") -> str:
        """Fly the ghost to an element and say why, without touching the mouse or the keyboard.

        With Remote control off, Klip's policy denies every click and keystroke, so the agent points
        and the user clicks. The real cursor never moves; only the ghost does."""
        self.bridge.ensure_connected()
        if not isinstance(caption, str):
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "caption must be text")
        caption = " ".join(caption.split())[:MAX_CAPTION_CHARS]
        snap = self.snapshots.require(snapshot_id, self.desktop.display())
        element = snap.elements.get(element_id)
        if element is None:
            raise ToolError(ErrorCode.UNKNOWN_ELEMENT, f"{element_id} is not in snapshot {snapshot_id}")
        target = element.frame_pt.center
        rid = self._decide({"kind": "point", "app": snap.app.to_dict() if snap.app else None, "point": _pt(target), "caption": caption})
        duration = max(POINT_GLIDE_MIN_S, glide_duration(self.desktop.cursor(), target))

        def work() -> None:
            self.bridge.check_abort()
            self.bridge.progress(rid, "moving", {"to": _pt(target), "durationMs": round(duration * 1000)})
            self._sleep(duration)
            self.bridge.check_abort()

        label = element.label or "the control"
        return self._run(rid, work, f"pointed at {label}")

    def watch(self, frames: int, seconds: int) -> Watched:
        """Sample the screen `frames` times over `seconds` seconds. Look-only: no input, no sound.

        Frames are JPEG bytes held in memory and returned; nothing is written to disk (security
        rule 8). Klip's own windows are left out, as for observe_screen. The user ends it with
        Esc or Stop, and the frames taken so far come back."""
        self.bridge.ensure_connected()
        if isinstance(frames, bool) or not isinstance(frames, int) or not 2 <= frames <= WATCH_GUARD_FRAMES:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "frames must be a whole number of at least 2")
        if isinstance(seconds, bool) or not isinstance(seconds, int) or not 1 <= seconds <= WATCH_GUARD_SECONDS:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "seconds must be a whole number of at least 1")
        self._require_permission("accessibility")
        self._require_permission("screenRecording")
        app = self.desktop.target_app(self._exclude)
        display = self.desktop.display()
        image = fit_image(display, WATCH_LONG_EDGE)
        rid = self._decide({"kind": "watch", "app": app.to_dict() if app else None, "frames": frames, "seconds": seconds})
        gap = seconds / (frames - 1)
        taken: list[tuple[float, bytes]] = []
        stopped: str | None = None

        def work() -> None:
            nonlocal stopped
            anchor = self._wait_for_hands_off()
            for i in range(frames):
                started = time.monotonic()
                elapsed = i * gap
                try:
                    self._check_user(anchor)
                except ToolError as err:
                    if err.code != ErrorCode.ABORTED:
                        raise
                    stopped = "user"
                    return
                front = self.desktop.frontmost_app(self._exclude)
                if front is not None and front.bundle_id in self._blocked:
                    stopped = "blocked_app"
                    return
                self.bridge.progress(rid, "acting", {"elapsedMs": round(elapsed * 1000)})
                taken.append((elapsed, self.desktop.capture_jpeg(image, self._exclude, quality=WATCH_JPEG_QUALITY)))
                if i == frames - 1:
                    break
                remaining = max(0.0, gap - (time.monotonic() - started))
                while remaining > 0:
                    step = min(WATCH_SLICE_S, remaining)
                    self._sleep(step)
                    remaining -= step
                    try:
                        self.bridge.check_abort()
                    except ToolError as err:
                        if err.code != ErrorCode.ABORTED:
                            raise
                        stopped = "user"
                        return

        self._run(rid, work, f"watched for {seconds} seconds")
        return Watched(frames=taken, asked=frames, seconds=seconds, stopped=stopped)

    def click_element(self, snapshot_id: str, element_id: str, double: bool = False) -> str:
        self.bridge.ensure_connected()
        snap = self.snapshots.require(snapshot_id, self.desktop.display())
        element = snap.elements.get(element_id)
        if element is None:
            raise ToolError(ErrorCode.UNKNOWN_ELEMENT, f"{element_id} is not in snapshot {snapshot_id}")
        if not element.enabled:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"{element_id} is disabled")
        target = element.frame_pt.center
        return self._click(target, snap.app, {"role": element.role, "label": element.label, "secure": element.secure}, double, "left", snap.id)

    def click_point(self, snapshot_id: str, x: float, y: float, double: bool = False, button: str = "left") -> str:
        self.bridge.ensure_connected()
        if button not in ("left", "right"):
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "button must be 'left' or 'right'")
        snap = self.snapshots.require(snapshot_id, self.desktop.display())
        target = image_to_point(x, y, snap.display, snap.image)
        hit, hit_app = self.desktop.element_at(*target)
        target_info = {"role": hit.role, "label": hit.label, "secure": hit.secure} if hit else None
        return self._click(target, hit_app or snap.app, target_info, double, button, snap.id)

    def _click(self, target, app: AppInfo | None, target_info, double: bool, button: str, snapshot_id: str) -> str:
        self._require_permission("accessibility")
        action = {
            "kind": "click",
            "app": app.to_dict() if app else None,
            "target": target_info,
            "point": _pt(target),
            "button": button,
            "count": 2 if double else 1,
        }
        rid = self._decide(action)
        label = (target_info or {}).get("label") or "the point"
        desc = f"{'double-' if double else ''}{'right-' if button == 'right' else ''}clicked {label}"

        bounds = self.desktop.display()

        def work() -> None:
            self._ensure_frontmost(app)
            self._glide(rid, target, bounds)
            self.bridge.progress(rid, "acting", {"at": _pt(target)})
            self._sleep(CLICK_DWELL_S)
            self._check_route([target])
            self.desktop.click(*target, button=button, count=2 if double else 1)

        result = self._run(rid, work, desc)
        if app is not None and app.pid not in self._exclude:
            self._work_app = app
        self.snapshots.invalidate()  # the screen probably changed
        return result

    def drag(
        self,
        snapshot_id: str,
        from_x: float,
        from_y: float,
        to_x: float,
        to_y: float,
        hold_ms: int = 150,
        duration_ms: int = 600,
        end_hold_ms: int = 150,
        steps: int | None = None,
    ) -> str:
        """Press at one point, hold, move to another with the button down, then release.
        See docs/03-drag-gesture.md."""
        self.bridge.ensure_connected()
        for name, value, low, high in (("hold_ms", hold_ms, 0, MAX_HOLD_MS), ("duration_ms", duration_ms, MIN_DRAG_MS, MAX_DRAG_MS), ("end_hold_ms", end_hold_ms, 0, MAX_HOLD_MS)):
            if not _is_int(value) or not low <= value <= high:
                raise ToolError(ErrorCode.INVALID_ARGUMENT, f"{name} must be an integer from {low} to {high}")
        if steps is None:
            steps = min(MAX_DRAG_STEPS, max(MIN_DRAG_STEPS, round(duration_ms / 1000 / STEP_S)))
        elif not _is_int(steps) or not MIN_DRAG_STEPS <= steps <= MAX_DRAG_STEPS:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"steps must be an integer from {MIN_DRAG_STEPS} to {MAX_DRAG_STEPS}")
        snap = self.snapshots.require(snapshot_id, self.desktop.display())
        start = image_to_point(from_x, from_y, snap.display, snap.image)
        end = image_to_point(to_x, to_y, snap.display, snap.image)
        self._require_permission("accessibility")
        hit, hit_app = self.desktop.element_at(*start)
        drop, drop_app = self.desktop.element_at(*end)
        app = hit_app or snap.app
        target_info = {"role": hit.role, "label": hit.label, "secure": hit.secure} if hit else None
        drop_info = {"role": drop.role, "label": drop.label, "secure": drop.secure} if drop else None
        rid = self._decide({
            "kind": "drag",
            "app": app.to_dict() if app else None,
            "target": target_info,
            "dropApp": (drop_app or snap.app).to_dict() if (drop_app or snap.app) else None,
            "dropTarget": drop_info,
            "from": _pt(start),
            "to": _pt(end),
            "holdMs": hold_ms,
            "durationMs": duration_ms,
            "endHoldMs": end_hold_ms,
        })
        label = (target_info or {}).get("label") or "the point"
        same = start == end
        desc = f"pressed and held {label}" if same else f"dragged {label} to {(drop_info or {}).get('label') or 'the point'}"

        bounds = self.desktop.display()

        def work() -> None:
            self._ensure_frontmost(app)
            self._glide(rid, start, bounds)
            self.bridge.progress(rid, "acting", {"at": _pt(start)})
            self._sleep(CLICK_DWELL_S)
            self._check_route([start])
            self.desktop.mouse_down(*start)
            drawn: list[tuple[float, float]] = [start]
            try:
                self._hold([start], hold_ms)
                if not same:
                    self.bridge.progress(rid, "acting", {"to": _pt(end), "durationMs": duration_ms})
                    step_s = duration_ms / 1000 / steps
                    for point in drag_path(start, end, steps):
                        self._check_route(drawn)
                        self.desktop.drag_to(*point)
                        drawn.append(point)
                        self._sleep(step_s)
                    # The reported cursor can trail the last event, so the end of the route counts.
                    self._hold(drawn[-2:], end_hold_ms)
            finally:
                # Never leave the button down: release where the ghost last had it, even on abort.
                self.desktop.mouse_up(*drawn[-1])

        try:
            result = self._run(rid, work, desc)
        finally:
            self.snapshots.invalidate()  # even a cancelled drag may have moved something
        if app is not None and app.pid not in self._exclude:
            self._work_app = app
        return result

    def _hold(self, route: list[tuple[float, float]], ms: int) -> None:
        """Keep the button still, checking for abort and the user's hand every 50 ms."""
        if ms <= 0:
            return
        n = max(1, math.ceil(ms / 1000 / HANDS_OFF_POLL_S))
        for _ in range(n):
            self._check_route(route)
            self._sleep(ms / 1000 / n)
        self._check_route(route)

    def crew_delegate(self, task: str, helper: str | None = None) -> str:
        """Hand one part of the task to another ghost. Lead ghosts in crew mode only;
        Klip enforces that, and the limits, in code."""
        self.bridge.ensure_connected()
        if not isinstance(task, str) or not task.strip():
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "task is empty")
        if len(task) > MAX_CREW_TASK_CHARS:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"task is longer than {MAX_CREW_TASK_CHARS} characters")
        if helper is not None and (not isinstance(helper, str) or not helper.strip() or len(helper) > 64):
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "helper must be a ghost's name, or left out")
        data = self._crew({"op": "delegate", "task": task.strip(), "helper": helper.strip() if helper else None}, 15)
        return json.dumps(data, ensure_ascii=False)

    def crew_wait(self, job_ids: list[str] | None = None, timeout_s: int = 90) -> str:
        """Wait for crew jobs to finish and read their results."""
        self.bridge.ensure_connected()
        if job_ids is not None and (not isinstance(job_ids, list) or len(job_ids) > 8 or not all(isinstance(j, str) and CREW_JOB_RE.match(j) for j in job_ids)):
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "job_ids must be up to 8 ids from crew_delegate")
        if not _is_int(timeout_s) or not 0 <= timeout_s <= MAX_CREW_WAIT_S:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"timeout_s must be an integer from 0 to {MAX_CREW_WAIT_S}")
        data = self._crew({"op": "wait", "jobs": job_ids, "timeoutS": timeout_s}, timeout_s + 15)
        # Helpers may have used the desktop while we waited.
        self.snapshots.invalidate()
        return json.dumps(data, ensure_ascii=False)

    def _plan_note(self) -> dict[str, Any]:
        """The plan for a look's progress section. A finished plan is reported once, then dropped, so it can't leak into the next task."""
        if self.plan is None:
            return {}
        note = {"plan": planning.summary(self.plan)}
        if planning.finished(self.plan):
            self.plan = None
        return note

    def set_plan(self, goal: Any, steps: Any, done_when: Any) -> str:
        """Write the plan (or replace it). Klip shows it as a checklist; nothing here asks for approval."""
        self.bridge.ensure_connected()
        self.bridge.check_abort()
        try:
            plan = planning.make_plan(goal, steps, done_when, (self.plan.revision + 1) if self.plan else 1)
        except planning.PlanError as exc:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, str(exc)) from exc
        self.plan = plan
        self.bridge.plan(planning.wire(plan))
        return f"Plan saved. Step 1 of {len(plan.steps)}: {plan.steps[0].text}. Done when: {plan.done_when}"

    def mark_screen(self, snapshot_id: str, marks: Any) -> str:
        """Draw marks on the screen over elements of the latest snapshot. Display only: no input, no approval."""
        self.bridge.ensure_connected()
        self.bridge.check_abort()
        snap = self.snapshots.require(snapshot_id, self.desktop.display())
        self._stop_marks()
        self._mark_revision += 1
        try:
            app = snap.app
            find = (lambda needle, limit: self.desktop.text_ranges(app, needle, limit)) if app is not None else None
            built = marking.build(snap, marks, self._mark_revision, find, self._in_call(), run=self._mark_run)
        except ValueError as exc:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, str(exc)) from exc
        if isinstance(built, tuple):
            message, unplaced = None, built[1]
        else:
            message, unplaced = built.message, built.unplaced
            self.bridge.doodle(message)
            self._tend_marks(built, snap)
        shown = len(message["marks"]) if message else 0
        note = f" Not placed: {'; '.join(unplaced)}." if unplaced else ""
        return f"Marked {shown} item{'s' if shown != 1 else ''}. They stay until the user clears them.{note}"

    def clear_marks(self) -> str:
        self.bridge.ensure_connected()
        self._stop_marks()
        self.bridge.doodle(None)
        return "Cleared."

    def _stop_marks(self) -> None:
        stop = self._marks_stop
        self._marks_stop = None
        if stop is not None:
            stop.set()

    def _tend_marks(self, placed: marking.Placed, snap: Any) -> None:
        """For a minute, move the marks with their elements when the view scrolls or changes, and drop
        them when another app comes to the front. Off in tests unless `mark_watch` is on."""
        app = snap.app
        if app is None or not self.mark_watch:
            return
        stop = threading.Event()
        self._marks_stop = stop
        watcher = marking.MarkWatcher(
            placed,
            snap.display,
            read=lambda: self._read_elements(app),
            front_ok=lambda: (front := self.desktop.frontmost_app(self._exclude)) is not None and front.pid == app.pid,
            send=self.bridge.doodle,
            clock=time.monotonic,
            text_find=lambda needle, limit: self.desktop.text_ranges(app, needle, limit),
        )
        threading.Thread(target=watcher.run, args=(stop,), daemon=True, name="mark-watcher").start()

    def _in_call(self) -> bool:
        try:
            return bool(self.desktop.in_call())
        except Exception:
            return False

    def _read_elements(self, app: AppInfo):
        try:
            return self.desktop.elements(app, limit=MAX_ELEMENTS * 4)
        except Exception:
            return None

    def update_plan(self, step: Any, status: Any, note: Any = "") -> str:
        """Mark one step. Returns where you are, and what to do if the plan is finished or blocked."""
        self.bridge.ensure_connected()
        self.bridge.check_abort()
        if self.plan is None:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "There is no plan yet: call set_plan first")
        try:
            plan = planning.update_plan(self.plan, step, status, note)
        except planning.PlanError as exc:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, str(exc)) from exc
        self.plan = plan
        self.bridge.plan(planning.wire(plan))
        return json.dumps(planning.summary(plan), ensure_ascii=False, separators=(",", ":"))

    def propose_recipe(self, recipe: Any) -> str:
        """Propose a routine. Klip checks it, shows the user a card, and saves it only if
        they approve. Proposals can't make a routine run without asking."""
        self.bridge.ensure_connected()
        if not isinstance(recipe, dict):
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "recipe must be an object")
        try:
            size = len(json.dumps(recipe))
        except (TypeError, ValueError) as exc:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "recipe must be plain JSON") from exc
        if size > MAX_RECIPE_BYTES:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"recipe is larger than {MAX_RECIPE_BYTES} bytes")
        # The card waits up to 60 s; wait a little longer so Klip's expiry decides.
        status, error = self.bridge.recipe(recipe, 75)
        self.bridge.check_abort()
        if status == "invalid":
            raise ToolError(ErrorCode.INVALID_ARGUMENT, error or "Klip couldn't read that routine")
        if status == "refused":
            raise ToolError(ErrorCode.RECIPE_REFUSED, error or "Klip refused this routine")
        return json.dumps({"status": status})

    def ask_user(self, question: Any, options: Any) -> str:
        """Ask the user a follow-up question with options to pick from (they can also write their
        own answer). Shown in Klip's chat; touches nothing on the desktop."""
        self.bridge.ensure_connected()
        if not isinstance(question, str) or not question.strip() or len(question) > MAX_QUESTION_CHARS:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"question must be 1 to {MAX_QUESTION_CHARS} characters")
        if not isinstance(options, list) or not MIN_OPTIONS <= len(options) <= MAX_OPTIONS:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"options must be a list of {MIN_OPTIONS} to {MAX_OPTIONS} answers")
        clean: list[str] = []
        for o in options:
            if not isinstance(o, str) or not o.strip() or len(o) > MAX_OPTION_CHARS:
                raise ToolError(ErrorCode.INVALID_ARGUMENT, f"each option must be 1 to {MAX_OPTION_CHARS} characters")
            clean.append(o.strip())
        if len({o.lower() for o in clean}) != len(clean):
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "options must differ")
        status, answer, choice = self.bridge.question(question.strip(), clean, QUESTION_WAIT_S)
        self.bridge.check_abort()
        if status == "answered":
            return json.dumps({"status": "answered", "answer": answer, "choice": choice}, ensure_ascii=False)
        if status == "waiting":
            return json.dumps({"status": "waiting", "note": "The user has not answered yet. End your turn now in one short sentence, without repeating the question; their answer arrives as their next message."})
        raise ToolError(ErrorCode.ABORTED, "the task was stopped before the user answered")

    def _crew(self, request: dict[str, Any], timeout_s: float) -> Any:
        ok, data, error = self.bridge.crew(request, timeout_s)
        self.bridge.check_abort()
        if not ok:
            raise ToolError(ErrorCode.CREW_REFUSED, error or "Klip refused this crew request")
        return data

    def type_text(self, text: str) -> str:
        self.bridge.ensure_connected()
        if not isinstance(text, str) or not text:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "text is empty")
        if len(text) > MAX_TYPE_CHARS:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"text is longer than {MAX_TYPE_CHARS} characters")
        self._require_permission("accessibility")
        focused, app = self._input_target()
        if focused is not None and focused.secure:
            raise ToolError(ErrorCode.SECURE_FIELD, "the focused field is a password field; Klip never types into it")
        target_info = {"role": focused.role, "label": focused.label, "secure": False, "terminal": focused.terminal} if focused else None
        rid = self._decide({"kind": "type", "app": app.to_dict() if app else None, "target": target_info, "textLength": len(text), "hasNewline": has_line_break(text)}, preview=text)

        def work() -> None:
            anchor = self._wait_for_hands_off()
            self._ensure_frontmost(app)
            self.bridge.progress(rid, "acting", {"at": _pt(anchor)})
            self._refuse_terminal(app, settle=True)
            for ch in text:
                self._check_user(anchor)
                # Re-check focus mid-typing: a page can move focus into a password field.
                now = self._refuse_terminal(app)
                if now is not None and now.secure:
                    raise ToolError(ErrorCode.SECURE_FIELD, "focus moved into a password field; stopped typing")
                self.desktop.type_char(ch)
                self._sleep(TYPE_CHAR_DELAY_S)

        return self._run(rid, work, f"typed {len(text)} characters")

    def save_note(self, title: str, text: str, format: str = "md") -> str:
        """Hand the user a file: one Markdown or text note in this task's own folder.

        Klip's main process writes it, after the policy says yes; this process never opens a
        file (security rule 8, D43). The text travels beside the action, for the approval card.
        """
        self.bridge.ensure_connected()
        if not isinstance(title, str) or not title.strip():
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "give the note a title")
        if len(title) > MAX_NOTE_TITLE_CHARS:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"the title is longer than {MAX_NOTE_TITLE_CHARS} characters")
        if format not in NOTE_FORMATS:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "format must be 'md' or 'txt'")
        if not isinstance(text, str) or not text.strip():
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "the note is empty")
        size = len(text.encode("utf-8"))
        if size > MAX_NOTE_BYTES:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"the note is {size} bytes; the most is {MAX_NOTE_BYTES // 1024} KB")
        rid, name = self._decide_with_detail({"kind": "save", "app": None, "name": title.strip(), "format": format, "bytes": size}, preview=text)
        summary = f"saved {name or 'the note'} ({size} bytes)"
        self.bridge.result(rid, True, summary)
        return summary

    def press_keys(self, combo_text: str) -> str:
        self.bridge.ensure_connected()
        combo = parse_combo(combo_text)
        self._require_permission("accessibility")
        focused, app = self._input_target()
        target_info = {"role": focused.role, "label": focused.label, "secure": focused.secure, "terminal": focused.terminal} if focused else None
        rid = self._decide({"kind": "keys", "app": app.to_dict() if app else None, "target": target_info, "keys": combo.format()})

        def work() -> None:
            anchor = self._wait_for_hands_off()
            self._ensure_frontmost(app)
            self.bridge.progress(rid, "acting", {"at": _pt(anchor)})
            self._check_user(anchor)
            now = self._refuse_terminal(app, settle=True)
            # Same race as the terminal check: the decision came while the app was behind another,
            # so a password field only shows up as focus once the app is in front (security rule 4).
            if now is not None and now.secure:
                raise ToolError(ErrorCode.SECURE_FIELD, "focus is in a password field; stopped")
            self.desktop.press(combo)

        result = self._run(rid, work, f"pressed {combo.format()}")
        self.snapshots.invalidate()
        return result

    def scroll(
        self,
        direction: str,
        amount: int = 3,
        snapshot_id: str | None = None,
        element_id: str | None = None,
        x: float | None = None,
        y: float | None = None,
    ) -> str:
        """Scroll where the mouse is, or, given a target, move the mouse there first.

        Scrolling happens under the pointer, so "where the mouse happens to be" is often the
        wrong pane. With `element_id` (or `x`, `y` in the screenshot) the ghost glides to that
        spot, in view of the user, and scrolls there. The policy is asked about that spot and
        the app under it, exactly as for a click."""
        self.bridge.ensure_connected()
        if direction not in ("up", "down", "left", "right"):
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "direction must be up, down, left or right")
        if not isinstance(amount, int) or isinstance(amount, bool) or not 1 <= amount <= MAX_SCROLL:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"amount must be an integer from 1 to {MAX_SCROLL}")
        aimed = element_id is not None or x is not None or y is not None
        target: tuple[float, float] | None = None
        snap_app: AppInfo | None = None
        if aimed:
            if snapshot_id is None:
                raise ToolError(ErrorCode.INVALID_ARGUMENT, "give snapshot_id from the latest observe_screen with element_id, or with x and y")
            snap = self.snapshots.require(snapshot_id, self.desktop.display())
            snap_app = snap.app
            if element_id is not None:
                element = snap.elements.get(element_id)
                if element is None:
                    raise ToolError(ErrorCode.UNKNOWN_ELEMENT, f"{element_id} is not in snapshot {snapshot_id}")
                target = element.frame_pt.center
            elif x is not None and y is not None:
                target = image_to_point(x, y, snap.display, snap.image)
            else:
                raise ToolError(ErrorCode.INVALID_ARGUMENT, "give both x and y, or an element_id")
        self._require_permission("accessibility")
        point = target if target is not None else self.desktop.cursor()
        hit, app = self.desktop.element_at(*point)
        app = app or snap_app
        rid = self._decide({"kind": "scroll", "app": app.to_dict() if app else None, "point": _pt(point), "direction": direction, "amount": amount})
        dx, dy = {"up": (0, amount), "down": (0, -amount), "left": (amount, 0), "right": (-amount, 0)}[direction]
        bounds = self.desktop.display()
        moved: bool | None = None

        def work() -> None:
            nonlocal moved
            self._ensure_frontmost(app)
            before = self._view(app, bounds)
            if target is not None:
                self._glide(rid, target, bounds)
                self.bridge.progress(rid, "acting", {"at": _pt(target)})
                self._check_route([target])
            else:
                anchor = self._wait_for_hands_off()
                self._check_user(point)
                self.bridge.progress(rid, "acting", {"at": _pt(anchor)})
            self.desktop.scroll(dx, dy)
            # Say whether the view moved, so the agent knows it reached the end (or aimed at the wrong pane)
            # instead of guessing or repeating. A fingerprint of what is on screen, before and after.
            if before is not None:
                self._sleep(SCROLL_SETTLE_S)
                after = self._view(app, bounds)
                moved = None if after is None else after != before

        result = self._run(rid, work, f"scrolled {direction} by {amount}")
        self.snapshots.invalidate()
        if moved is True:
            return f"{result}. The view changed."
        if moved is False:
            return f"{result}. The view did NOT change: this is probably the end, or this pane does not scroll. Aim at a different ScrollArea, press_keys pagedown or end, or read the text instead (read_page with all_text=true, or read_document)."
        return result

    # ---- showing a read ---------------------------------------------------------

    def _scan(self, rid: str, app: AppInfo | None, fraction: float | None = None, label: str | None = None) -> None:
        """Tell Klip where a read is looking, so the ghost sweeps that window (cosmetic: geometry only,
        never content). `fraction` is real progress (pages read of pages), or None while it is not known."""
        try:
            frame = self.desktop.window_frame(app) if app is not None else None
        except Exception:
            frame = None
        if frame is None:
            d = self.desktop.display()
            region = {"x": d.origin_x, "y": d.origin_y, "width": d.width_pt, "height": d.height_pt}
        else:
            region = {"x": frame.x, "y": frame.y, "width": frame.width, "height": frame.height}
        data: dict[str, Any] = {"region": region}
        if fraction is not None:
            data["fraction"] = round(min(1.0, max(0.0, fraction)), 3)
        if label:
            data["label"] = label[:40]
        self.bridge.progress(rid, "scanning", data)

    def _dwell(self, started: float) -> None:
        """Keep a quick read visible for at least SCAN_MIN_S."""
        left = SCAN_MIN_S - (time.monotonic() - started)
        if left > 0:
            self._sleep(left)

    def _view(self, app: AppInfo | None, bounds):
        """What is on screen now, as a fingerprint, or None when it cannot be read."""
        if app is None:
            return None
        try:
            return view_fingerprint(self.desktop.elements(app, limit=MAX_ELEMENTS * 2), bounds)
        except Exception:
            return None

    def open_app(self, name: str) -> str:
        self.bridge.ensure_connected()
        if not isinstance(name, str) or not name.strip() or "/" in name:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "give an app name such as 'Finder' or 'Safari'")
        app = self.desktop.resolve_app(name.strip())
        if app is None:
            raise ToolError(ErrorCode.APP_NOT_FOUND, f"no installed app named {name!r}")
        rid = self._decide({"kind": "open_app", "app": app.to_dict()})
        opened: list[AppInfo] = []

        def work() -> None:
            self._check_user(None)
            opened.append(self.desktop.open_app(app))
            if opened[-1].pid > 0:
                self._work_app = opened[-1]

        self._run(rid, work, f"opened {app.name}")
        self.snapshots.invalidate()
        # Opening can succeed while every window stays on another desktop or display.
        # Without a pid (still launching) there's nothing to check yet.
        if not opened or opened[-1].pid <= 0:
            return f"opened {app.name}"
        return placement_note(app.name, self.desktop.window_placement(opened[-1].pid)) or f"opened {app.name}"

    def quit_app(self, name: str, force: bool = False) -> str:
        """Ask a running app to quit, so it can be opened again fresh. Needs the user's approval. With
        `force`, end it without letting it save: only for an app that is frozen, and it always asks."""
        self.bridge.ensure_connected()
        if not isinstance(name, str) or not name.strip() or "/" in name:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "give an app name such as 'Preview' or 'Safari'")
        if not isinstance(force, bool):
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "force must be true or false")
        app = self.desktop.resolve_app(name.strip())
        if app is None:
            raise ToolError(ErrorCode.APP_NOT_FOUND, f"no installed app named {name!r}")
        if app.pid <= 0:
            return f"{app.name} is not running, so there is nothing to quit. Use open_app to open it."
        rid = self._decide({"kind": "quit_app", "app": app.to_dict(), "force": force})
        quit_ok = False

        def work() -> None:
            nonlocal quit_ok
            self._check_user(None)
            quit_ok = self.desktop.quit_app(app, force)

        self._run(rid, work, f"{'forced ' if force else 'asked '}{app.name} to quit")
        self.snapshots.invalidate()
        if self._work_app is not None and self._work_app.pid == app.pid:
            self._work_app = None
        if quit_ok:
            return f"{app.name} quit. Use open_app to open it again."
        return f"{app.name} is still open: it may be asking to save, or it may be frozen. Look at the screen. If a save dialog is showing, deal with it; if the app is frozen, quit_app with force=true."

    def wait(self, seconds: float) -> str:
        self.bridge.ensure_connected()
        if not isinstance(seconds, (int, float)) or not 0 < seconds <= MAX_WAIT_S:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"seconds must be between 0 and {MAX_WAIT_S}")
        rid = self._decide({"kind": "wait", "app": None, "seconds": seconds})

        def work() -> None:
            deadline = time.monotonic() + seconds
            while time.monotonic() < deadline:
                self._check_user(None)
                self._sleep(min(0.1, max(0.0, deadline - time.monotonic())))

        return self._run(rid, work, f"waited {seconds:g} s")


def _pt(p: tuple[float, float]) -> dict[str, float]:
    return {"x": round(p[0], 1), "y": round(p[1], 1)}


def _is_int(v) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def _blocked_from_env() -> frozenset[str]:
    raw = os.environ.get("KIROGO_BLOCKED_APPS", "")
    return frozenset(x.strip() for x in raw.split(",") if x.strip())


def _pids_from_env() -> set[int]:
    raw = os.environ.get("KIROGO_APP_PIDS", "")
    pids = set()
    for part in raw.split(","):
        part = part.strip()
        if part.isdigit():
            pids.add(int(part))
    return pids


def observation_text(obs: Observation) -> str:
    return json.dumps(obs.summary, ensure_ascii=False, separators=(",", ":"))


__all__ = ["Actuator", "Observation", "observation_text", "point_to_image"]
