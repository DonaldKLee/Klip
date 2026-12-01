"""A small copy of the image sent to the agent CLI, for the user to see in Klip's chat
(sent-image-preview). Made from the exact JPEG that was sent, in memory only: no file is
written (security rule 8). Pure apart from Pillow decoding bytes it is given."""

from __future__ import annotations

import io

from PIL import Image, UnidentifiedImageError

MAX_SIDE = 640
# Base64 grows a third: this keeps the bridge line well under MAX_LINE_BYTES (256 KB).
MAX_BYTES = 150_000
_QUALITIES = (70, 60, 50, 40, 30)


def thumbnail(jpeg: bytes) -> bytes | None:
    """A JPEG at most MAX_SIDE px on its long side and MAX_BYTES long, or None if `jpeg` isn't an image."""
    try:
        with Image.open(io.BytesIO(jpeg)) as src:
            src.load()
            img = src.convert("RGB")
    except (UnidentifiedImageError, OSError, ValueError):
        return None
    img.thumbnail((MAX_SIDE, MAX_SIDE))
    for quality in _QUALITIES:
        out = io.BytesIO()
        img.save(out, format="JPEG", quality=quality, optimize=True)
        data = out.getvalue()
        if len(data) <= MAX_BYTES:
            return data
    return None
