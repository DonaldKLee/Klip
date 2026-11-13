"""Turning a document file into text on this Mac: PDFs through PDFKit, Word, RTF and OpenDocument
through Cocoa's own readers, HTML and plain text with the standard library. Nothing is opened in
an app, executed or fetched, nothing is written, and a locked PDF is never unlocked.

Which file may be read is decided before this runs (core/document.py)."""

from __future__ import annotations

import os

from ..core.document import MAX_FILE_BYTES, DocText, html_to_text, kind_of
from ..core.errors import ErrorCode, ToolError

MAX_PDF_PAGES = 2000


def extract(path: str, progress=None) -> DocText:
    try:
        size = os.stat(path).st_size
    except OSError:
        raise ToolError(ErrorCode.NO_DOCUMENT, "the document's file could not be found") from None
    if size > MAX_FILE_BYTES:
        raise ToolError(ErrorCode.NO_DOCUMENT, "the document is too large to read here")
    kind = kind_of(path)
    if kind == "pdf":
        return _pdf(path, progress)
    if kind == "rich":
        return _rich(path)
    with open(path, "rb") as f:
        text = f.read(MAX_FILE_BYTES).decode("utf-8", errors="replace")
    return DocText([html_to_text(text) if kind == "html" else text], paged=False)


def _pdf(path: str, progress=None) -> DocText:
    from Foundation import NSURL
    from Quartz import PDFDocument

    doc = PDFDocument.alloc().initWithURL_(NSURL.fileURLWithPath_(path))
    if doc is None:
        raise ToolError(ErrorCode.NO_DOCUMENT, "the PDF could not be opened")
    if doc.isLocked():
        raise ToolError(ErrorCode.NO_DOCUMENT, "the PDF is password protected, so its text cannot be read here")
    count = min(int(doc.pageCount()), MAX_PDF_PAGES)
    pages = []
    for i in range(count):
        page = doc.pageAtIndex_(i)
        pages.append(str(page.string() or "") if page is not None else "")
        if progress is not None:
            progress(i + 1, count)
    return DocText(pages, paged=True)


def _rich(path: str) -> DocText:
    from AppKit import NSAttributedString
    from Foundation import NSURL

    result = NSAttributedString.alloc().initWithURL_options_documentAttributes_error_(NSURL.fileURLWithPath_(path), {}, None, None)
    attributed = result[0] if isinstance(result, tuple) else result
    if attributed is None:
        raise ToolError(ErrorCode.NO_DOCUMENT, "the document could not be read")
    return DocText([str(attributed.string())], paged=False)
