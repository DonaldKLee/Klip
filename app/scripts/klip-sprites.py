"""Draw Klip, the helper character, and write its sprites and sprite sheets.

Run from the repo root:  uv run --directory ghost-hands python ../app/scripts/klip-sprites.py
Then measure the new sprites:  uv run --directory ghost-hands python ../app/scripts/mascot-geometry.py

Klip is a blob spirit with a paperclip for a tail, drawn in the same style as the app icon:
flat color, a rounded body, tall rounded eyes with a square glint, rounded drips. It writes:
- app/src/renderer/assets/klip/<look>.png: the 256 x 256 sprite the app shows, one per look;
- docs/assets/klip/klip-<look>-sheet.png: every frame of that look in a row, 256 x 256 each,
  in the order of FRAMES below;
- app/build/icon.png and icon.icns (and docs/assets/klip/klip-icon.png): the app icon,
  Klip's face filling a rounded square (the .icns needs macOS's iconutil);
- docs/assets/klip/klip-mark.png, klip-logo.png (horizontal, dark ink), klip-logo-white.png
  (for dark backgrounds) and klip-logo-stacked.png: the logo, on transparent backgrounds;
- app/src/renderer/assets/klip/app-icon.png: the icon's rounded square alone, for the logo
  inside the app;
- app/src/renderer/assets/icons/<state>.png: the flat status badges, in Klip's colors;
- app/src/main/tray-icon.ts: Klip's outline as a menu bar template image.
"""

import math
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SPRITES = ROOT / "src/renderer/assets/klip"
SHEETS = ROOT.parent / "docs/assets/klip"
ICON = ROOT / "build/icon.png"
ICNS = ROOT / "build/icon.icns"
BADGES = ROOT / "src/renderer/assets/icons"
TRAY = ROOT / "src/main/tray-icon.ts"

SIZE = 256
# Frames are drawn this many times larger and scaled down, for smooth edges.
S = 4
INK = (27, 21, 48, 255)
WHITE = (255, 255, 255, 255)

# Klip in 256 x 256 sprite units. The body: a rounded dome over a short straight-sided
# middle, with three drips of different lengths hanging from it.
BODY_X = (14, 184)
BODY = [
    ((14, 70, 184, 200), 64),
    ((14, 130, 184, 206), 12),
    ((18, 170, 60, 232), 21),
    ((72, 170, 122, 244), 25),
    ((134, 170, 168, 224), 17),
]
EYE_X, EYE_Y = (72, 126), 124
# The paperclip tail: centre, turn (degrees, counter-clockwise from upright) and size.
TAIL = ((190, 184), -78, 0.21)
# How far each frame lifts off the baseline, in sprite units.
RISE = 8

# name, eyes, rise, mark
FRAMES = [
    ("idle", "open", 0, None),
    ("float", "open", 1, None),
    ("blink", "lid", 0, None),
    ("look-left", "left", 0, None),
    ("look-right", "right", 0, None),
    ("happy", "happy", 1, None),
    ("alert", "wide", 1, "alert"),
    ("dizzy", "dizzy", 0, None),
    ("sleeping", "asleep", 0, "sleep"),
]

# Body and paperclip per look. The clip is the accent, amber as on the icon (violet on the
# amber look). Both are light enough (luminance > 70) that the geometry script never
# mistakes them for an eye.
AMBER, VIOLET = "#F5B23E", "#7B5CF0"
LOOKS = {
    "mist": ("#CFC6F7", AMBER),
    "frost": ("#5DB8F0", AMBER),
    "ember": ("#F5B23E", VIOLET),
    "moss": ("#6CC66A", AMBER),
    "dusk": ("#9877EE", AMBER),
    "rose": ("#EE7BB0", AMBER),
}

# Colors used only in the logo, not as a look in the app.
LOGO_LOOKS = {"white": ("#F7F6FB", AMBER)}


def paperclip(scale, width, color, margin=None):
    """A smooth paperclip, standing up, as a thick rounded stroke: outer loop on top, inner
    loop at the bottom, two free ends. Returns an RGBA image. Clips drawn with the same
    `margin` line up, whatever their stroke width."""

    R, r, bottom = 70, 46, 400
    pts = [(0, 340), (0, R)]
    pts += [(R - R * math.cos(math.pi * t / 24), R - R * math.sin(math.pi * t / 24)) for t in range(25)]
    pts += [(2 * R, bottom)]
    cx = 2 * R - r
    pts += [(cx + r * math.cos(math.pi * t / 24), bottom + r * math.sin(math.pi * t / 24)) for t in range(25)]
    pts += [(2 * R - 2 * r, 150)]
    m = width if margin is None else margin
    im = Image.new("RGBA", (round((2 * R + 2 * m) * scale), round((bottom + r + 2 * m) * scale)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pts = [((x + m) * scale, (y + m) * scale) for x, y in pts]
    w = round(width * scale)
    d.line(pts, fill=color, width=w, joint="curve")
    for x, y in (pts[0], pts[-1]):
        d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=color)
    return im


def draw_eyes(d, kind, dy):
    """The eyes for one frame, in sprite units scaled by S."""
    k = lambda *v: [round(x * S) for x in v]
    for cx in EYE_X:
        cy = EYE_Y + dy
        if kind in ("open", "left", "right", "wide"):
            cx += {"left": -7, "right": 7}.get(kind, 0)
            w, h = (16, 30) if kind == "wide" else (14, 26)
            d.rounded_rectangle(k(cx - w, cy - h, cx + w, cy + h), radius=w * S, fill=INK)
            d.rounded_rectangle(k(cx + 1, cy - h + 6, cx + 9, cy - h + 14), radius=2 * S, fill=WHITE)
        elif kind == "lid":
            d.rounded_rectangle(k(cx - 15, cy + 6, cx + 15, cy + 14), radius=4 * S, fill=INK)
        elif kind == "happy":
            d.arc(k(cx - 17, cy - 8, cx + 17, cy + 26), 195, 345, fill=INK, width=7 * S)
        elif kind == "asleep":
            d.arc(k(cx - 16, cy - 10, cx + 16, cy + 14), 20, 160, fill=INK, width=6 * S)
        elif kind == "dizzy":
            for a, b in (((-12, -12), (12, 12)), ((-12, 12), (12, -12))):
                d.line(k(cx + a[0], cy + a[1], cx + b[0], cy + b[1]), fill=INK, width=7 * S)
                for x, y in (a, b):
                    d.ellipse(k(cx + x - 3.5, cy + y - 3.5, cx + x + 3.5, cy + y + 3.5), fill=INK)


def draw_mark(d, mark, dy):
    k = lambda *v: [round(x * S) for x in v]
    if mark == "alert":
        d.rounded_rectangle(k(214, 40 + dy, 224, 76 + dy), radius=5 * S, fill=INK)
        d.ellipse(k(213, 82 + dy, 225, 94 + dy), fill=INK)
    elif mark == "sleep":
        for x, y, size in ((190, 74, 14), (212, 40, 22)):
            pts = [(x, y + dy), (x + size, y + dy), (x, y + size + dy), (x + size, y + size + dy)]
            d.line([(px * S, py * S) for px, py in pts], fill=INK, width=round(4.5 * S), joint="curve")


def frame(look, eyes, rise=0, mark=None, outline=False):
    """One frame on a 256 x 256 canvas. With `outline`, the canvas grows on each side and
    the body and paperclip get an ink border, so a white Klip reads on a light background."""
    body, clip = LOOKS.get(look) or LOGO_LOOKS[look]
    pad = 16 if outline else 0
    dy = -RISE * rise
    big = (SIZE + 2 * pad) * S
    im = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    at = lambda v: (v + pad) * S

    (cx, cy), turn, scale = TAIL
    for ring, color in (((3, INK), (0, clip)) if outline else ((0, clip),)):
        tail = paperclip(scale * S, 40 + ring * 2 / scale, color, margin=60).rotate(turn, Image.BICUBIC, expand=True)
        im.alpha_composite(tail, (round(at(cx) - tail.width / 2), round(at(cy + dy) - tail.height / 2)))
    for ring, color in (((7, INK), (0, body)) if outline else ((0, body),)):
        for (x0, y0, x1, y1), radius in BODY:
            d.rounded_rectangle([at(x0 - ring), at(y0 - ring + dy), at(x1 + ring), at(y1 + ring + dy)], radius=(radius + ring) * S, fill=color)
    shifted = Image.new("RGBA", im.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shifted)
    draw_eyes(sd, eyes, dy)
    draw_mark(sd, mark, dy)
    im.alpha_composite(shifted, (pad * S, pad * S))
    return im.resize((SIZE + 2 * pad, SIZE + 2 * pad), Image.LANCZOS)


def klip_at(look, width, eyes="open", outline=False):
    """Klip cropped to the character and scaled to `width`. Returns the image and where
    its body's left and right edges fall, as fractions of that width."""
    im = frame(look, eyes, outline=outline)
    box = im.getbbox()
    pad, ring = (16, 7) if outline else (0, 0)
    left = (BODY_X[0] - ring + pad - box[0]) / (box[2] - box[0])
    right = (BODY_X[1] + ring + pad - box[0]) / (box[2] - box[0])
    im = im.crop(box)
    return im.resize((width, round(im.height * width / im.width)), Image.LANCZOS), left, right


# The wordmark, drawn from thick rounded strokes (no font), in units where the letters run
# from 0 (top) to 330 (baseline) and the p's tail to 440. The l ends in a curl like a bent
# paperclip wire; the i's dot is brand purple.
STROKE = 60
BRAND = (152, 119, 238, 255)
WORD_WIDTH, WORD_HEIGHT, BASE = 770, 440, 330


def wordmark(height, ink=INK):
    """"Klip" with its baseline `height` pixels below the top. Transparent background."""
    k = height / BASE * S
    im = Image.new("RGBA", (round(WORD_WIDTH * k), round(WORD_HEIGHT * k)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w = STROKE * k

    def stroke(*pts, color=ink):
        pts = [(x * k, y * k) for x, y in pts]
        d.line(pts, fill=color, width=round(w), joint="curve")
        for x, y in (pts[0], pts[-1]):
            d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=color)

    # K
    stroke((30, 30), (30, 300))
    stroke((45, 205), (195, 30))
    stroke((105, 135), (200, 300))
    # l, curling into the baseline
    stroke((310, 30), (310, 240))
    d.arc([310 * k - w / 2, 180 * k - w / 2, 430 * k + w / 2, 300 * k + w / 2], 90, 180, fill=ink, width=round(w))
    stroke((370, 300), (372, 300))
    # i
    d.ellipse([444 * k, 9 * k, 516 * k, 81 * k], fill=BRAND)
    stroke((480, 150), (480, 300))
    # p
    stroke((590, 150), (590, 410))
    d.ellipse([560 * k, 120 * k, 770 * k, 330 * k], outline=ink, width=round(w))
    return im.resize((round(WORD_WIDTH * height / BASE), round(WORD_HEIGHT * height / BASE)), Image.LANCZOS)


def mark():
    """The logo mark: a white Klip in front, a blue one peeking out from behind its left
    side and an orange one from behind its right, heads leaning out at an angle, eyes on
    the white Klip. Cropped tight, transparent background. Returns it and a unit size
    for spacing the lockups."""
    size = 1400
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    white, wl, wr = klip_at("white", 680, "open", outline=True)
    # Centre the white Klip on its body, not its body plus tail.
    wx = round(size / 2 - white.width * (wl + wr) / 2)
    left_edge, right_edge = wx + round(white.width * wl), wx + round(white.width * wr)
    # Blue leans out to the left (top tilted left) and looks right, at the white Klip.
    blue = klip_at("frost", 440, "right", outline=True)[0].rotate(24, Image.BICUBIC, expand=True)
    # Orange is mirrored, so its tail hides behind the white Klip, and leans out to the right.
    orange = ImageOps.mirror(klip_at("ember", 440, "right", outline=True)[0]).rotate(-24, Image.BICUBIC, expand=True)
    out.alpha_composite(blue, (left_edge - round(blue.width * 0.5), 360))
    out.alpha_composite(orange, (right_edge - round(orange.width * 0.5), 360))
    out.alpha_composite(white, (wx, 470))
    return out.crop(out.getbbox()), 28


def on_canvas(parts, w, h):
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    for part, (x, y) in parts:
        im.alpha_composite(part, (x, y))
    return im


def logo():
    m, unit = mark()
    pad = 2 * unit
    # Mark alone, square, filling the frame.
    side = max(m.size) + 2 * pad
    on_canvas([(m, ((side - m.width) // 2, (side - m.height) // 2))], side, side).resize((1024, 1024), Image.LANCZOS).save(SHEETS / "klip-mark.png")
    # The letters stand about half as tall as the mark.
    cap = round(m.height * 0.5)
    for name, ink in (("klip-logo", INK), ("klip-logo-white", WHITE)):
        w = wordmark(cap, ink)
        # Horizontal: mark, then the wordmark, its letters (above the baseline) centred on the mark.
        gap = round(cap * 0.3)
        top = pad + (m.height - cap) // 2
        h = max(pad + m.height, top + w.height) + pad
        canvas = on_canvas([(m, (pad, pad)), (w, (pad + m.width + gap, top))], pad * 2 + m.width + gap + w.width, h)
        canvas.crop(canvas.getbbox()).save(SHEETS / f"{name}.png")
    # Stacked: mark above the wordmark, both centred.
    w = wordmark(cap)
    width = max(m.width, w.width) + 2 * pad
    gap = round(cap * 0.25)
    stacked = on_canvas([(m, ((width - m.width) // 2, pad)), (w, ((width - w.width) // 2, pad + m.height + gap))], width, pad * 2 + m.height + gap + w.height)
    stacked.crop(stacked.getbbox()).save(SHEETS / "klip-logo-stacked.png")


def icon():
    """The app icon, in the macOS grid: an 824 px rounded square on a 1024 canvas, with a
    soft shadow. The square is Klip itself: its face fills it, wisps drip along the bottom,
    and an amber paperclip tail curls in at the lower right. Drawn 4x and scaled down."""
    size = 1024 * S
    x0, y0, x1, y1, radius = 100 * S, 92 * S, 924 * S, 916 * S, 186 * S

    body = Image.new("RGBA", (size, size))
    d = ImageDraw.Draw(body)
    top, bottom = (176, 156, 252), (140, 110, 242)
    for y in range(y0, y1 + 1):
        t = (y - y0) / (y1 - y0)
        d.line([(x0, y), (x1, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)) + (255,))
    # Below the wisps: a deeper violet, so the body reads as a spirit dripping off the edge.
    hem = Image.new("L", (size, size), 0)
    hd = ImageDraw.Draw(hem)
    hd.rectangle([x0, 790 * S, x1, y1], fill=255)
    for left, right, depth in ((160, 290, 880), (350, 500, 900), (560, 650, 862), (700, 790, 892)):
        hd.rounded_rectangle([left * S, 700 * S, right * S, depth * S], radius=(right - left) * S // 2, fill=0)
    body.paste((106, 79, 214, 255), (0, 0), hem)

    # Eyes: Klip's tall eyes, each with a square glint.
    for cx in (392, 632):
        d.rounded_rectangle([(cx - 62) * S, 330 * S, (cx + 62) * S, 590 * S], radius=52 * S, fill=INK)
        d.rounded_rectangle([(cx + 2) * S, 362 * S, (cx + 40) * S, 400 * S], radius=8 * S, fill=WHITE)

    clip = paperclip(S * 0.56, 40, (245, 178, 62, 255)).rotate(-32, Image.BICUBIC, expand=True)
    body.alpha_composite(clip, (676 * S, 560 * S))

    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([x0, y0, x1, y1], radius=radius, fill=255)
    shaped = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    shaped.paste(body, (0, 0), mask)
    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([x0, y0 + 12 * S, x1, y1 + 12 * S], radius=radius, fill=(20, 10, 40, 90))
    out = shadow.filter(ImageFilter.GaussianBlur(14 * S))
    out.alpha_composite(shaped)
    out = out.resize((1024, 1024), Image.LANCZOS)
    ICON.parent.mkdir(parents=True, exist_ok=True)
    out.save(ICON)
    out.save(SHEETS / "klip-icon.png")
    # The rounded square alone (no shadow, no margin), for the logo inside the app.
    shaped.crop((x0, y0, x1, y1)).resize((128, 128), Image.LANCZOS).save(SPRITES / "app-icon.png")

    if shutil.which("iconutil"):
        with tempfile.TemporaryDirectory() as tmp:
            iconset = Path(tmp) / "icon.iconset"
            iconset.mkdir()
            for px in (16, 32, 128, 256, 512):
                out.resize((px, px), Image.LANCZOS).save(iconset / f"icon_{px}x{px}.png")
                out.resize((px * 2, px * 2), Image.LANCZOS).save(iconset / f"icon_{px}x{px}@2x.png")
            subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(ICNS)], check=True)


def badges():
    """The status badges, flat in Klip's state hues with a white rim so they read on any
    look: thinking, using your Mac (the amber of the paperclip), needs you, done, a
    problem, stopped. 64 x 64."""
    size = 64
    glyph = lambda d, *pts: d.line([(x * S, y * S) for x, y in pts], fill=WHITE, width=6 * S, joint="curve")

    def cap(d, x, y, r=3):
        d.ellipse([(x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S], fill=WHITE)

    def badge(name, color, draw=None):
        im = Image.new("RGBA", (size * S, size * S), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        d.ellipse([3 * S, 3 * S, 61 * S, 61 * S], fill=WHITE)
        d.ellipse([7 * S, 7 * S, 57 * S, 57 * S], fill=color)
        if draw:
            draw(d)
        im.resize((size, size), Image.LANCZOS).save(BADGES / f"{name}.png")

    def check(d):
        glyph(d, (21, 33), (29, 41), (44, 25))
        for x, y in ((21, 33), (44, 25)):
            cap(d, x, y)

    def alert(d):
        glyph(d, (32, 19), (32, 35))
        cap(d, 32, 19), cap(d, 32, 35), cap(d, 32, 45, 4)

    def pause(d):
        for x in (26, 38):
            glyph(d, (x, 23), (x, 41))
            cap(d, x, 23), cap(d, x, 41)

    badge("dot-cyan", "#5DB8F0")
    badge("live", AMBER, lambda d: d.ellipse([22 * S, 22 * S, 42 * S, 42 * S], fill=WHITE))
    badge("dot-violet", "#9877EE")
    badge("check", "#3FAE68", check)
    badge("alert", "#EC6A5C", alert)
    badge("pause", "#6A4FD6", pause)


def tray_icon():
    """Klip's outline for the menu bar: a template image (black and clear; macOS tints it),
    with its eyes cut out and its paperclip tail. 18 x 18 pt, at 1x and 2x."""
    import base64
    import io

    im = frame("dusk", "open")
    px = im.load()
    mask = Image.new("L", im.size, 0)
    mp = mask.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            dark = 0.299 * r + 0.587 * g + 0.114 * b < 70
            mp[x, y] = 0 if dark and a > 128 else a
    mask = mask.crop(mask.getbbox())
    urls = []
    for pt in (18, 36):
        k = (pt - 2) / max(mask.size)
        small = mask.resize((round(mask.width * k), round(mask.height * k)), Image.LANCZOS)
        out = Image.new("RGBA", (pt, pt), (0, 0, 0, 0))
        out.paste((0, 0, 0, 255), ((pt - small.width) // 2, (pt - small.height) // 2), small)
        buf = io.BytesIO()
        out.save(buf, "PNG")
        urls.append("data:image/png;base64," + base64.b64encode(buf.getvalue()).decode())
    TRAY.write_text(
        "/**\n"
        " * Generated by app/scripts/klip-sprites.py: Klip's outline for the menu bar, as template\n"
        " * images at 1x and 2x. Do not edit by hand: change the script and run it again.\n"
        " */\n\n"
        f"export const TRAY_ICON_1X =\n  '{urls[0]}'\n\n"
        f"export const TRAY_ICON_2X =\n  '{urls[1]}'\n"
    )


def main():
    SPRITES.mkdir(parents=True, exist_ok=True)
    SHEETS.mkdir(parents=True, exist_ok=True)
    for look in LOOKS:
        frame(look, "open").save(SPRITES / f"{look}.png")
        sheet = Image.new("RGBA", (SIZE * len(FRAMES), SIZE), (0, 0, 0, 0))
        for i, (_, eyes, rise, mark) in enumerate(FRAMES):
            sheet.paste(frame(look, eyes, rise, mark), (i * SIZE, 0))
        sheet.save(SHEETS / f"klip-{look}-sheet.png")
    icon()
    badges()
    tray_icon()
    logo()
    print("frames:", ", ".join(name for name, *_ in FRAMES))


if __name__ == "__main__":
    main()
