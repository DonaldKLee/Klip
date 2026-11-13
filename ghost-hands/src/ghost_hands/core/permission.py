"""Claude Code's permission prompt for the user's own MCP servers (HLD D65). Pure.

Claude Code calls the permission tool with the tool it wants to run and that tool's input.
Only tools of servers Klip added (named `mcp__klip-<name>__<tool>`) are passed on to Klip;
everything else is denied here, as `dontAsk` mode would have. The answer is the JSON text
Claude Code expects: allow with the input unchanged, or deny with a message.
"""

from __future__ import annotations

import json
import re
from typing import Any

# Klip's own servers only: the prefix Klip gives them in Claude Code's config.
KLIP_TOOL_RE = re.compile(r"^mcp__klip-[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?__[A-Za-z0-9_.:-]{1,128}$")
# Code points; the app checks UTF-16 length against twice this.
MAX_INPUT_CHARS = 8_000


def is_klip_tool(tool_name: object) -> bool:
    return isinstance(tool_name, str) and KLIP_TOOL_RE.match(tool_name) is not None


def input_text(tool_input: Any) -> tuple[str, int]:
    """The input as compact JSON for the approval card, cut to MAX_INPUT_CHARS, and its full length."""
    try:
        text = json.dumps(tool_input if tool_input is not None else {}, ensure_ascii=False, separators=(",", ":"))
    except (TypeError, ValueError):
        text = "{}"
    return text[:MAX_INPUT_CHARS], len(text)


def answer(allowed: bool, tool_input: Any, reason: str) -> str:
    # The input goes back unchanged: Klip approves the call as asked, never an edited one.
    if allowed and isinstance(tool_input, dict):
        return json.dumps({"behavior": "allow", "updatedInput": tool_input})
    return json.dumps({"behavior": "deny", "message": reason or "Klip said no."})
