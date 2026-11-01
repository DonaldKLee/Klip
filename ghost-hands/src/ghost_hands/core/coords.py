"""Mapping between screenshot pixels (what the model sees) and screen points (what macOS clicks).

macOS input uses logical points with the origin at the top-left of the primary display.
Screenshots are captured at backing pixels (2x on Retina), then resized so the image is
at most `max_long_edge` pixels on its long side. The model only ever sees image pixels,
so every coordinate it sends must be mapped back through the snapshot's geometry.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from .errors import ErrorCode, ToolError

DEFAULT_MAX_LONG_EDGE = 1280


@dataclass(frozen=True)
class DisplayGeometry:
    """The primary display in logical points. `backing_scale` is 2.0 on Retina."""

    width_pt: float
    height_pt: float
    origin_x: float = 0.0
    origin_y: float = 0.0
    backing_scale: float = 1.0

    def contains(self, x: float, y: float) -> bool:
        return (
            self.origin_x <= x < self.origin_x + self.width_pt
            and self.origin_y <= y < self.origin_y + self.height_pt
        )


@dataclass(frozen=True)
class ImageGeometry:
    width_px: int
    height_px: int


def fit_image(display: DisplayGeometry, max_long_edge: int = DEFAULT_MAX_LONG_EDGE) -> ImageGeometry:
    """Size of the screenshot sent to the model: logical size, capped on the long edge."""
    if display.width_pt <= 0 or display.height_pt <= 0:
        raise ValueError("display must have a positive size")
    if max_long_edge < 1:
        raise ValueError("max_long_edge must be positive")
    factor = min(1.0, max_long_edge / max(display.width_pt, display.height_pt))
    return ImageGeometry(
        width_px=max(1, round(display.width_pt * factor)),
        height_px=max(1, round(display.height_pt * factor)),
    )


def points_per_pixel(display: DisplayGeometry, image: ImageGeometry) -> tuple[float, float]:
    return display.width_pt / image.width_px, display.height_pt / image.height_px


def image_to_point(x: float, y: float, display: DisplayGeometry, image: ImageGeometry) -> tuple[float, float]:
    """Map an image pixel to a screen point. Rejects coordinates outside the image.

    Out-of-range input raises instead of clamping, because a clamped click lands on a
    screen edge (the menu bar, the Dock) that the model never intended to touch.
    """
    if not (math.isfinite(x) and math.isfinite(y)):
        raise ToolError(ErrorCode.OUT_OF_BOUNDS, "coordinates must be finite numbers")
    if not (0 <= x < image.width_px and 0 <= y < image.height_px):
        raise ToolError(
            ErrorCode.OUT_OF_BOUNDS,
            f"({x}, {y}) is outside the {image.width_px}x{image.height_px} screenshot",
        )
    sx, sy = points_per_pixel(display, image)
    # Aim at the centre of the pixel, then keep the result strictly inside the display.
    px = display.origin_x + min((math.floor(x) + 0.5) * sx, display.width_pt - 0.5)
    py = display.origin_y + min((math.floor(y) + 0.5) * sy, display.height_pt - 0.5)
    return px, py


def point_to_image(px: float, py: float, display: DisplayGeometry, image: ImageGeometry) -> tuple[int, int]:
    """Map a screen point to the image pixel that contains it, clamped to the image."""
    sx, sy = points_per_pixel(display, image)
    ix = math.floor((px - display.origin_x) / sx)
    iy = math.floor((py - display.origin_y) / sy)
    return min(max(ix, 0), image.width_px - 1), min(max(iy, 0), image.height_px - 1)


@dataclass(frozen=True)
class Rect:
    x: float
    y: float
    width: float
    height: float

    @property
    def center(self) -> tuple[float, float]:
        return self.x + self.width / 2, self.y + self.height / 2


def rect_to_image(rect: Rect, display: DisplayGeometry, image: ImageGeometry) -> Rect:
    """Convert a rect in screen points to image pixels (for listing elements to the model)."""
    sx, sy = points_per_pixel(display, image)
    return Rect(
        x=round((rect.x - display.origin_x) / sx),
        y=round((rect.y - display.origin_y) / sy),
        width=max(1, round(rect.width / sx)),
        height=max(1, round(rect.height / sy)),
    )


def ease_in_out_cubic(t: float) -> float:
    t = min(max(t, 0.0), 1.0)
    return 4 * t**3 if t < 0.5 else 1 - (-2 * t + 2) ** 3 / 2


ARC_MAX_PT = 48.0


def glide_path(
    start: tuple[float, float],
    end: tuple[float, float],
    duration_s: float,
    step_s: float = 1 / 60,
    bounds: DisplayGeometry | None = None,
) -> list[tuple[float, float]]:
    """Points the cursor visits when gliding from start to end: eased in and out, on a
    gentle arc so it reads as a hand moving rather than a teleport. Always ends exactly at
    `end`, and stays inside `bounds` when given (macOS would clamp an off-screen point,
    which the user-movement check would then mistake for the user's hand)."""
    steps = max(1, math.ceil(duration_s / step_s))
    (x0, y0), (x1, y1) = start, end
    dx, dy = x1 - x0, y1 - y0
    dist = math.hypot(dx, dy)
    # Bow to the left of the direction of travel, by up to 12% of the distance.
    arc = min(ARC_MAX_PT, dist * 0.12)
    nx, ny = (-dy / dist, dx / dist) if dist > 0 else (0.0, 0.0)
    path = []
    for i in range(1, steps + 1):
        t = i / steps
        k = ease_in_out_cubic(t)
        bow = math.sin(math.pi * t) * arc
        x, y = x0 + dx * k + nx * bow, y0 + dy * k + ny * bow
        if bounds is not None:
            x = min(max(x, bounds.origin_x), bounds.origin_x + bounds.width_pt - 1)
            y = min(max(y, bounds.origin_y), bounds.origin_y + bounds.height_pt - 1)
        path.append((x, y))
    path[-1] = end
    return path


def drag_path(start: tuple[float, float], end: tuple[float, float], steps: int) -> list[tuple[float, float]]:
    """Points a held drag visits after the press: a straight line at constant speed, so
    the dragged item only passes over what lies between the two points, and a quick drag
    still has velocity at release (iOS reads that as a swipe). Always ends exactly at `end`."""
    if steps < 1:
        raise ValueError("steps must be positive")
    (x0, y0), (x1, y1) = start, end
    path = [(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps) for i in range(1, steps + 1)]
    path[-1] = end
    return path


def glide_duration(start: tuple[float, float], end: tuple[float, float]) -> float:
    """Unhurried enough to follow by eye: 0.55 s for short hops, up to 1.3 s across the screen."""
    distance = math.dist(start, end)
    return min(1.3, max(0.55, distance / 900))


def distance_to_path(point: tuple[float, float], path: list[tuple[float, float]]) -> float:
    """Shortest distance from `point` to the polyline through `path`.

    The reported cursor position can trail the events we post by a few frames, so "the
    user moved the mouse" means "the cursor left the route we drew", not "it isn't at the
    last point yet"."""
    if not path:
        return math.inf
    if len(path) == 1:
        return math.dist(point, path[0])
    px, py = point
    best = math.inf
    for (ax, ay), (bx, by) in zip(path, path[1:]):
        vx, vy = bx - ax, by - ay
        seg = vx * vx + vy * vy
        t = 0.0 if seg == 0 else min(1.0, max(0.0, ((px - ax) * vx + (py - ay) * vy) / seg))
        best = min(best, math.hypot(px - (ax + t * vx), py - (ay + t * vy)))
    return best
