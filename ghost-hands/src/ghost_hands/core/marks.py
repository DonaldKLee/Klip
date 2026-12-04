"""Doodle marks: circles, arrows and notes drawn on the screen (.kiro/specs/doodle-mode).

Display only. The agent names elements from its latest snapshot, or quotes words that are on screen;
the rectangles come from ghost-hands' own reading of the screen, never from the model, so a mark can't
land somewhere the agent did not look, and a secure text field is never marked. Pure: it builds the
message Klip checks again before drawing it.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Callable

from .coords import DisplayGeometry, Rect
from .snapshot import RawElement, Snapshot, TextHit, _clip, view_fingerprint

KINDS = ("circle", "arrow", "underline", "box", "highlight", "badge", "cross", "note")
# Kinds that can sit on quoted words. An arrow needs two elements.
TEXT_KINDS = ("circle", "underline", "box", "highlight", "badge", "cross", "note")
MAX_MARKS = 12
MAX_NOTE_CHARS = 600
MAX_LABEL_CHARS = 80
MAX_NEEDLE_CHARS = 120
# One quoted phrase marks at most this many places.
MAX_HITS = 4
MAX_UNPLACED = 12
# How long Klip keeps checking that marks still sit on their elements, and how often.
WATCH_S = 60.0
WATCH_EVERY_S = 1.5

TextFind = Callable[[str, int], list[TextHit]]


@dataclass(frozen=True)
class Anchor:
    """What a mark sits on, as it was when the mark was placed: an element, or some quoted words."""

    role: str
    label: str
    frame: Rect
    needle: str | None = None
    # No other element had this role and label when it was drawn. Only then can it be found again after it moves.
    unique: bool = True


@dataclass(frozen=True)
class Placed:
    message: dict[str, Any]
    unplaced: list[str]
    # mark id -> (what it sits on, what an arrow points to)
    anchors: dict[str, tuple[Anchor, Anchor | None]]


def _text(value: object, limit: int) -> str | None:
    if not isinstance(value, str):
        return None
    t = " ".join(value.split()) if limit == MAX_LABEL_CHARS else value.strip()
    return t[:limit] if t else None


def _anchor(snapshot: Snapshot, e: Any) -> Anchor:
    twins = sum(1 for o in snapshot.elements.values() if o.role == e.role and o.label == e.label)
    return Anchor(e.role, e.label, e.frame_pt, unique=twins == 1)


def _rel(r: Rect, d: DisplayGeometry) -> dict[str, float]:
    return {"x": r.x - d.origin_x, "y": r.y - d.origin_y, "width": r.width, "height": r.height}


def build(snapshot: Snapshot, marks: Any, revision: int = 1, text_find: TextFind | None = None, call: bool = False, run: str = "") -> Placed | tuple[None, list[str]]:
    """The wire message for the marks that could be placed, and a line for each that could not.

    `run` prefixes the set's window id. Snapshot ids and revisions start over in every ghost-hands
    process (each chat), so without it a new chat's first set reuses an id ("s1.1") that Klip may
    still remember as cleared by the user, and the new marks would be hidden.

    A bad list (not a list, too long, not objects) raises ValueError for the caller; a single mark that
    can't be placed is reported and skipped, so the rest still show. A mark names `element` (an id from
    the snapshot) or `text_match` (words quoted from the screen), never coordinates."""
    if not isinstance(marks, (list, tuple)) or not 1 <= len(marks) <= MAX_MARKS:
        raise ValueError(f"marks must be a list of 1 to {MAX_MARKS} marks")
    d = snapshot.display
    placed: list[dict[str, Any]] = []
    unplaced: list[str] = []
    anchors: dict[str, tuple[Anchor, Anchor | None]] = {}
    for i, m in enumerate(marks, start=1):
        if not isinstance(m, dict):
            raise ValueError(f"mark {i} must be an object")
        kind = m.get("kind")
        if kind not in KINDS:
            raise ValueError(f"mark {i}: kind must be one of {', '.join(KINDS)}")
        n = m.get("n", i)
        if kind == "badge" and (isinstance(n, bool) or not isinstance(n, int) or not 1 <= n <= 99):
            raise ValueError(f"mark {i}: n must be 1 to 99")
        text = _text(m.get("text"), MAX_NOTE_CHARS if kind == "note" else MAX_LABEL_CHARS)
        if kind == "note" and text is None:
            raise ValueError(f"mark {i}: a note needs text")
        needle = _text(m.get("text_match"), MAX_NEEDLE_CHARS) if m.get("text_match") is not None else None
        if m.get("text_match") is not None and needle is None:
            raise ValueError(f"mark {i}: text_match must be some words from the screen")

        # Where it goes: one or more (rectangle, anchor, label) places.
        spots: list[tuple[Rect, Anchor, str]] = []
        if needle is not None:
            if kind not in TEXT_KINDS:
                raise ValueError(f"mark {i}: an arrow needs element and to_element, not text_match")
            hits = text_find(needle, MAX_HITS) if text_find else []
            if not hits:
                unplaced.append(f"mark {i} ({kind}): the words {needle!r} are not visible on screen")
                continue
            for hit in hits:
                spots.append((hit.rect, Anchor("text", "", hit.rect, needle), needle[:MAX_LABEL_CHARS] + ("" if hit.exact else " (whole line)")))
        else:
            element = snapshot.elements.get(str(m.get("element", "")))
            if element is None:
                unplaced.append(f"mark {i} ({kind}): {m.get('element')!r} is not in snapshot {snapshot.id}")
                continue
            if element.secure:
                unplaced.append(f"mark {i} ({kind}): that is a secure field, so it is never marked")
                continue
            spots.append((element.frame_pt, _anchor(snapshot, element), element.label[:MAX_LABEL_CHARS]))

        target_anchor: Anchor | None = None
        to: dict[str, float] | None = None
        if kind == "arrow":
            target = snapshot.elements.get(str(m.get("to_element", "")))
            if target is None or target.secure:
                unplaced.append(f"mark {i} (arrow): to_element is not a markable element in snapshot {snapshot.id}")
                continue
            ex, ey = edge_point(spots[0][0].center, target.frame_pt)
            to = {"x": ex - d.origin_x, "y": ey - d.origin_y}
            target_anchor = _anchor(snapshot, target)

        for j, (rect, anchor, label) in enumerate(spots):
            mid = f"m{i}" if len(spots) == 1 else f"m{i}.{j + 1}"
            out: dict[str, Any] = {"id": mid, "kind": kind, "rect": _rel(rect, d)}
            if label:
                out["label"] = label
            if kind == "badge":
                out["n"] = n
            if to is not None:
                out["to"] = to
            if text is not None:
                out["text"] = text
            placed.append(out)
            anchors[mid] = (anchor, target_anchor)
    if not placed:
        return None, unplaced
    placed = placed[:MAX_MARKS]
    anchors = {k: v for k, v in anchors.items() if any(p["id"] == k for p in placed)}
    message: dict[str, Any] = {
        "windowId": f"{run}.{snapshot.id}.{revision}" if run else f"{snapshot.id}.{revision}",
        "window": {"x": d.origin_x, "y": d.origin_y, "width": d.width_pt, "height": d.height_pt},
        "marks": placed,
        "unplaced": [u[:160] for u in unplaced[:MAX_UNPLACED]],
    }
    if call:
        message["call"] = True
    return Placed(message, unplaced, anchors)


def edge_point(frm: tuple[float, float], target: Rect, gap: float = 6.0) -> tuple[float, float]:
    """Where an arrow from `frm` meets `target`'s edge, `gap` points short of it, so the head touches the target without covering it."""
    cx, cy = target.center
    dx, dy = frm[0] - cx, frm[1] - cy
    if dx == 0 and dy == 0:
        return cx, cy
    hw, hh = max(target.width / 2, 1.0), max(target.height / 2, 1.0)
    t = min(hw / abs(dx) if dx else math.inf, hh / abs(dy) if dy else math.inf)
    t = min(t, 1.0)
    ex, ey = cx + dx * t, cy + dy * t
    n = math.hypot(dx, dy)
    return ex + dx / n * gap, ey + dy / n * gap


def _dist(a: Rect, b: Rect) -> float:
    (ax, ay), (bx, by) = a.center, b.center
    return math.hypot(ax - bx, ay - by)


def find(anchor: Anchor, raw: list[RawElement]) -> Rect | None:
    """Where the anchor's element is now, or None when it is gone or could be any of several.

    Matched by role and label (an unlabelled element only by its exact old place), never a secure field.
    A label that was shared with other elements when the mark was drawn is dropped once the view changes:
    after a scroll, one "Reply" button looks like every other, and a row at the old spot may be a different
    row. A label that has gained a twin since is dropped too. A wrong circle is worse than none."""
    same = [r for r in raw if r.role == anchor.role and not r.secure and r.frame.width >= 2 and r.frame.height >= 2 and (_clip(r.label) == anchor.label if anchor.label else r.frame == anchor.frame)]
    if not anchor.unique:
        return None
    return same[0].frame if len(same) == 1 else None


def needles(placed: Placed) -> list[str]:
    return sorted({a.needle for a, _ in placed.anchors.values() if a.needle})


def reanchor(placed: Placed, raw: list[RawElement], display: DisplayGeometry, text_find: TextFind | None = None) -> Placed | None:
    """The marks moved with what they sit on after a scroll or a layout change. Marks whose element is
    gone, ambiguous or off the display are dropped. Marks on quoted words are matched to the words'
    new places, nearest first. None when nothing is left."""
    # New places for each quoted phrase, handed out nearest-first so each mark keeps its own occurrence.
    taken: dict[str, dict[str, Rect]] = {}
    for needle in needles(placed):
        fresh = [h.rect for h in (text_find(needle, MAX_HITS * 2) if text_find else [])]
        olds = [(mid, a.frame) for mid, (a, _) in placed.anchors.items() if a.needle == needle]
        pairs = sorted(((_dist(r, f), mid, k) for mid, f in olds for k, r in enumerate(fresh)), key=lambda t: t[0])
        used_mid: set[str] = set()
        used_k: set[int] = set()
        out: dict[str, Rect] = {}
        for _, mid, k in pairs:
            if mid in used_mid or k in used_k:
                continue
            used_mid.add(mid)
            used_k.add(k)
            out[mid] = fresh[k]
        taken[needle] = out

    marks: list[dict[str, Any]] = []
    anchors: dict[str, tuple[Anchor, Anchor | None]] = {}
    for m in placed.message["marks"]:
        el_anchor, to_anchor = placed.anchors[m["id"]]
        now = taken.get(el_anchor.needle or "", {}).get(m["id"]) if el_anchor.needle else find(el_anchor, raw)
        if now is None or not display.contains(*now.center):
            continue
        out = {**m, "rect": _rel(now, display)}
        new_to: Anchor | None = None
        if to_anchor is not None:
            to_now = find(to_anchor, raw)
            if to_now is None or not display.contains(*to_now.center):
                continue
            ex, ey = edge_point(now.center, to_now)
            out["to"] = {"x": ex - display.origin_x, "y": ey - display.origin_y}
            new_to = Anchor(to_anchor.role, to_anchor.label, to_now, None, to_anchor.unique)
        marks.append(out)
        anchors[m["id"]] = (Anchor(el_anchor.role, el_anchor.label, now, el_anchor.needle, el_anchor.unique), new_to)
    if not marks:
        return None
    return Placed({**placed.message, "marks": marks}, placed.unplaced, anchors)


class MarkWatcher:
    """Keeps marks on what they sit on for a short while after they are drawn.

    `step()` is one check and is what tests call. It reads the marked app, and only when what is on
    screen changed does it move the marks (or drop them, when the app is no longer in front). `run()` is
    the loop. Nothing here sends input."""

    def __init__(
        self,
        placed: Placed,
        display: DisplayGeometry,
        read: Callable[[], list[RawElement] | None],
        front_ok: Callable[[], bool],
        send: Callable[[dict[str, Any] | None], None],
        clock: Callable[[], float],
        text_find: TextFind | None = None,
    ) -> None:
        self._placed: Placed | None = placed
        self._display = display
        self._read = read
        self._front_ok = front_ok
        self._send = send
        self._clock = clock
        self._text_find = text_find
        self._until = clock() + WATCH_S
        self._last: tuple | None = None
        self._first = True
        # Front-loss only drops marks once the marked app has actually been in front. Right after a
        # draw the frontmost app is often still Klip or the agent surface (focus has not settled), and
        # dropping then would wipe the marks the instant they appear. Until the app is first seen in
        # front, a not-in-front tick leaves the marks be and waits.
        self._seen_front = False

    @property
    def done(self) -> bool:
        return self._placed is None or self._clock() >= self._until

    def _view(self, raw: list[RawElement], placed: Placed) -> tuple:
        """What is on screen, including where quoted words are (text marks sit on text no button list shows)."""
        words: tuple = ()
        if self._text_find is not None:
            words = tuple((n, tuple((round(h.rect.x), round(h.rect.y)) for h in self._text_find(n, MAX_HITS * 2))) for n in needles(placed))
        return (view_fingerprint(raw, self._display), words)

    def step(self) -> None:
        if self.done:
            return
        placed = self._placed
        assert placed is not None
        if not self._front_ok():
            # Only a real app switch, after the marked app has been in front, drops the marks. A
            # transient not-yet-front state right after the draw is ignored so the marks stay up.
            if self._seen_front:
                self._placed = None
                self._send(None)
            return
        self._seen_front = True
        raw = self._read()
        if raw is None:
            return
        view = self._view(raw, placed)
        if self._first:
            # The view at the moment the marks were drawn is the baseline.
            self._first = False
            self._last = view
            return
        if view == self._last:
            return
        moved = reanchor(placed, raw, self._display, self._text_find)
        self._placed = moved
        self._last = self._view(raw, moved) if moved else view
        self._send(moved.message if moved else None)

    def run(self, stop: Any) -> None:
        """Loop until done or `stop` (a threading.Event) is set."""
        while not stop.wait(WATCH_EVERY_S):
            try:
                self.step()
            except Exception:
                return  # the bridge went away or the app closed: the marks stop being tended
            if self.done:
                return
