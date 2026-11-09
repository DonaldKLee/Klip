"""Leftover screenshot files from older versions, which wrote one to a temp file (security rule 8)."""
from __future__ import annotations

from pathlib import Path


def sweep_leftovers(folder: Path) -> int:
    """Delete `kirogo-*.png` in `folder`. Never raises; returns how many were removed."""
    removed = 0
    try:
        for p in folder.glob("kirogo-*.png"):
            try:
                p.unlink()
                removed += 1
            except OSError:
                continue
    except OSError:
        return removed
    return removed
