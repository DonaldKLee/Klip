"""Measure each Klip sprite and write app/src/renderer/ghost/mascot-geometry.ts.

Run from the repo root:  uv run --directory ghost-hands python ../app/scripts/mascot-geometry.py

For every color it records, in the sprite's own 256 x 256 coordinates:
- fit: a scale and offset that give every sprite the same visual size (same visible
  area) on a shared baseline, so a row of helpers looks consistent;
- anchors that costumes attach to: head (top center and width), face (eye center,
  eye span, tilt), chin, neck band, sides (for bolts) and hand (for the pail);
- each eye's box and the skin color just above it, for the eyelids moods draw, and
  whether the eyes were found well enough to draw lids at all.
Eyes are found automatically (the two largest near-black blobs).

It also writes REFERENCE_GEOMETRY: the measurements of the original Kiro ghost, which the
costume and hair art is drawn on (Costume.tsx). That sprite is gone, so its numbers are
kept here as they were measured.
"""

import math
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "src/renderer/assets"
OUT = ROOT / "src/renderer/ghost/mascot-geometry.ts"
LOOKS = ["mist", "frost", "ember", "moss", "dusk", "rose"]
FOLDER = ASSETS / "klip"
# Same visible area for every mascot: sqrt(w * h) of the visible box, in sprite units.
TARGET_MASS = 196
BASELINE = 244
MAX_EXTENT = 248

# The Kiro ghost (mist) the costume art is drawn on, as last measured from its sprite.
REFERENCE = {
    "fit": {"scale": 0.7824, "dx": 27.85, "dy": 46.04},
    "head": {"x": 142.5, "y": 22, "w": 131, "top": 4},
    "face": {"x": 175.4, "y": 92.7, "span": 51.3, "tilt": -10.2},
    "chin": {"x": 175.4, "y": 160},
    "neck": {"x": 131.0, "y": 160, "w": 236},
    "sides": {"l": 30, "r": 251, "y": 111},
    "hand": {"x": 203.4, "y": 198},
    "eyes": {
        "l": {"x": 150.2, "y": 97.2, "w": 31, "h": 44},
        "r": {"x": 200.7, "y": 88.1, "w": 28, "h": 41},
        "skin": "#e8e2fb",
        "lids": True,
    },
}


def alpha_mask(im):
    a = im.getchannel("A").load()
    w, h = im.size
    return lambda x, y: 0 <= x < w and 0 <= y < h and a[x, y] > 60


def dark_blobs(im):
    px = im.load()
    w, h = im.size
    seen = set()
    blobs = []
    for y in range(h):
        for x in range(w):
            if (x, y) in seen:
                continue
            r, g, b, a = px[x, y]
            if a < 200 or 0.299 * r + 0.587 * g + 0.114 * b >= 70:
                continue
            stack, pts = [(x, y)], []
            seen.add((x, y))
            while stack:
                cx, cy = stack.pop()
                pts.append((cx, cy))
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in seen:
                        R, G, B, A = px[nx, ny]
                        if A >= 200 and 0.299 * R + 0.587 * G + 0.114 * B < 70:
                            seen.add((nx, ny))
                            stack.append((nx, ny))
            blobs.append(pts)
    return [
        (len(b), sum(p[0] for p in b) / len(b), sum(p[1] for p in b) / len(b), min(p[0] for p in b), min(p[1] for p in b), max(p[0] for p in b), max(p[1] for p in b))
        for b in blobs
    ]


def eye_box(blobs, x, y, span):
    """The dark blob at an eye center: (width, height, True). Eyes the detector can't
    isolate (behind glasses, merged with outlines) get a size from the eye span and
    False, so no eyelids are drawn over them."""
    hits = [b for b in blobs if 30 <= b[0] <= 3000 and b[3] - 2 <= x <= b[5] + 2 and b[4] - 2 <= y <= b[6] + 2]
    if hits:
        b = min(hits, key=lambda b: b[0])
        w, h = b[5] - b[3] + 1, b[6] - b[4] + 1
        if w <= span * 0.75 and h <= span:
            return (w, h, True)
    return (round(span * 0.26), round(span * 0.3), False)


def skin_above(im, x, y, w, h):
    """Median color of the opaque, non-dark pixels in a band just above an eye."""
    px = im.load()
    W, H = im.size
    rs, gs, bs = [], [], []
    for yy in range(int(y - h / 2 - max(4, h * 0.5)), int(y - h / 2 - 1)):
        for xx in range(int(x - w / 2), int(x + w / 2) + 1):
            if 0 <= xx < W and 0 <= yy < H:
                r, g, b, a = px[xx, yy]
                if a > 220 and 0.299 * r + 0.587 * g + 0.114 * b > 90:
                    rs.append(r), gs.append(g), bs.append(b)
    if not rs:
        return "#ffffff"
    m = lambda v: sorted(v)[len(v) // 2]
    return "#%02x%02x%02x" % (m(rs), m(gs), m(bs))


def eye_pair(blobs, y_limit):
    """Two blobs that look like a pair of eyes: in the upper part of the body, similar in
    size, side by side. Ignores bow ties, berets and glasses frames."""
    cands = [b for b in blobs if 30 <= b[0] <= 3000 and b[2] < y_limit]
    best, score = None, None
    for i, a in enumerate(cands):
        for b in cands[i + 1 :]:
            dx, dy = abs(a[1] - b[1]), abs(a[2] - b[2])
            if dx < 15:
                continue
            sc = dy / dx + abs(a[0] - b[0]) / max(a[0], b[0])
            if score is None or sc < score:
                best, score = (a, b), sc
    if not best:
        raise SystemExit("no eye pair found")
    return tuple(sorted(((best[0][1], best[0][2]), (best[1][1], best[1][2]))))


def row_extent(on, y, w):
    xs = [x for x in range(w) if on(x, y)]
    return (min(xs), max(xs)) if xs else None


def measure(look):
    im = Image.open(FOLDER / f"{look}.png").convert("RGBA")
    w, h = im.size
    on = alpha_mask(im)
    x0, y0, x1, y1 = im.getchannel("A").point(lambda v: 255 if v > 60 else 0).getbbox()
    blobs = dark_blobs(im)
    eyes = eye_pair(blobs, y0 + 0.62 * (y1 - y0))
    (ex1, ey1), (ex2, ey2) = sorted(eyes)
    ecx, ecy = (ex1 + ex2) / 2, (ey1 + ey2) / 2
    span = math.dist((ex1, ey1), (ex2, ey2))
    tilt = math.degrees(math.atan2(ey2 - ey1, ex2 - ex1))
    # Head: the highest opaque pixel near the eyes' center column.
    top = min(y for y in range(h) for x in range(int(ecx) - 12, int(ecx) + 13) if on(x, y))
    # Hat line: the first row (from the top) where the head is at least 60% as wide as at
    # the eyes. On a round dome that is well below the top; on a flat head it is the top.
    el, er = row_extent(on, round(ecy), w)
    hat_y = next(y for y in range(top, round(ecy) + 1) if (row_extent(on, y, w) or (0, -1))[1] - (row_extent(on, y, w) or (0, -1))[0] >= 0.6 * (er - el))
    hl, hr = row_extent(on, hat_y, w)
    chin_y = round(ecy + (y1 - ecy) * 0.42)
    nl, nr = row_extent(on, chin_y, w)
    side_y = round(ecy + 18)
    sl, sr = row_extent(on, side_y, w)
    hand_y = round(ecy + (y1 - ecy) * 0.66)
    _, hand_r = row_extent(on, hand_y, w)
    lw, lh, lok = eye_box(blobs, ex1, ey1, span)
    rw, rh, rok = eye_box(blobs, ex2, ey2, span)
    skin = skin_above(im, ex1, ey1, lw, lh)
    bw, bh = x1 - x0, y1 - y0
    scale = min(TARGET_MASS / math.sqrt(bw * bh), MAX_EXTENT / bw, MAX_EXTENT / bh)
    return {
        "fit": {"scale": round(scale, 4), "dx": round(128 - scale * (x0 + x1) / 2, 2), "dy": round(BASELINE - scale * y1, 2)},
        "head": {"x": round((hl + hr) / 2, 1), "y": hat_y, "w": hr - hl, "top": top},
        "face": {"x": round(ecx, 1), "y": round(ecy, 1), "span": round(span, 1), "tilt": round(tilt, 1)},
        "chin": {"x": round(ecx, 1), "y": chin_y},
        "neck": {"x": round((nl + nr) / 2, 1), "y": chin_y, "w": nr - nl},
        "sides": {"l": sl, "r": sr, "y": side_y},
        "hand": {"x": round(hand_r - (hand_r - nl) * 0.15, 1), "y": hand_y},
        "eyes": {
            "l": {"x": round(ex1, 1), "y": round(ey1, 1), "w": lw, "h": lh},
            "r": {"x": round(ex2, 1), "y": round(ey2, 1), "w": rw, "h": rh},
            "skin": skin,
            "lids": lok and rok,
        },
    }


def main():
    data = {look: measure(look) for look in LOOKS}
    lines = [
        "/**",
        " * Generated by app/scripts/mascot-geometry.py from the sprites. Do not edit by hand:",
        " * change the script or the sprites and run it again.",
        " */",
        "",
        "import type { LookId } from '@shared/ghosts'",
        "",
        "export interface MascotGeometry {",
        "  /** Scale and offset (sprite units) that give every sprite the same visual size. */",
        "  fit: { scale: number; dx: number; dy: number }",
        "  /** Hat line (where a brim rests), its center and width, and the very top. */",
        "  head: { x: number; y: number; w: number; top: number }",
        "  face: { x: number; y: number; span: number; tilt: number }",
        "  chin: { x: number; y: number }",
        "  neck: { x: number; y: number; w: number }",
        "  sides: { l: number; r: number; y: number }",
        "  hand: { x: number; y: number }",
        "  /** Each eye's center and size, and the skin color above them (for eyelids). */",
        "  eyes: { l: Eye; r: Eye; skin: string; lids: boolean }",
        "}",
        "",
        "export interface Eye {",
        "  x: number",
        "  y: number",
        "  w: number",
        "  h: number",
        "}",
        "",
        "/** The original Kiro ghost, which the costume and hair art is drawn on. */",
        "export const REFERENCE_GEOMETRY: MascotGeometry = " + json(REFERENCE),
        "",
        "/** Klip, per look. */",
        "export const KLIP_GEOMETRY: Record<LookId, MascotGeometry> = " + json(data),
        "",
    ]
    OUT.write_text("\n".join(lines))
    g = data["mist"]
    print("klip fit", g["fit"], "head", g["head"], "face", g["face"], "eyes", g["eyes"])


def json(v):
    import json as j

    return j.dumps(v, indent=2).replace('"', "'").replace("'fit'", "fit").replace("'head'", "head").replace("'face'", "face").replace("'chin'", "chin").replace("'neck'", "neck").replace("'sides'", "sides").replace("'hand'", "hand").replace("'eyes'", "eyes")


if __name__ == "__main__":
    main()
