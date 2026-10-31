"""The only package that touches macOS APIs. Tests use `FakeDesktop` instead."""

from .interface import Desktop

__all__ = ["Desktop"]
