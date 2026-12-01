# sent-image-preview: design

## Overview

ghost-hands already holds the sent image. It makes a small JPEG of it and sends it to Klip over the authenticated bridge, tagged with the approved request ID. Main keeps it in an in-memory store with a clock and a cap, and the snapshot carries either the `data:` URL or why it's gone. Nothing new is captured and nothing is written to disk. Decision D85 in `docs/02-high-level-design.md`.

## Answers to the open questions

1. **Retention: 30 minutes, at most 20.** Long enough to scroll back over a task; short enough that Klip is never a store of the screen. "Until the chat is closed" was rejected: a chat can stay open for days.
2. **Panel only.** The quick bar is for short answers and has no room for a picture; the line and its copy are in the chat the bar opens.

## Architecture

```
observe(include_screenshot=True)
  ├─ jpeg → MCP result → agent CLI                (unchanged)
  └─ thumbnail(jpeg) → bridge.image(rid, b64)      (new, best effort)
        └─ main: parseInbound → BridgeServer → ActionGate.onImage
              └─ task.imageLooks has rid? → Controller.showSentImage
                    ├─ addMessage(system, "Sent an image of the screen to {app}.", sentImage)
                    └─ SentImages.put(messageId, chatId, b64)   (memory, 30 min, max 20)
  snapshot: message.sentImage = SentImages.view(id) ?? stored { gone: quit }
        └─ Chat.tsx → <SentImage>
```

## Components and interfaces

### ghost-hands: `core/thumbnail.py` (new)

`thumbnail(jpeg: bytes) -> bytes | None`: decode with Pillow (already a dependency), downscale to 640 px on the long side, save JPEG at quality 70, stepping down to 30 until it is ≤ 150 KB. Not an image: `None`. In memory (`io.BytesIO`); `test_no_disk.py` still guards against temp files.

`Actuator._show_sent(rid, jpeg)`, called in `observe()` after `_run` and only when a JPEG was captured (an allowed image look). `BridgeClient.image(rid, b64)` sends `{"type": "action.image", "id", "mime": "image/jpeg", "data"}` and swallows a send failure: the agent's result never waits on it.

### Shared: `protocol.ts`

- `{ type: 'action.image'; id: string; mime: 'image/jpeg'; data: string }`.
- `MAX_IMAGE_B64 = 200_000`; `isJpegBase64`: groups of four, base64 alphabet, starts with `/9j/` (FF D8 FF).
- Strict: unknown fields rejected (unlike older message types).

### Main

- `ActionGate.onImage`: the allow path adds the request ID to `task.imageLooks` for an observe with `screenshot: true`. `onImage` takes the ID out of that set (once only) and calls `sentImage`. Anything else is dropped unseen.
  - Why a set, not the activity item: `task.requests` keeps the item as it was at request time (`pending`), so its status can't say whether the look was allowed.
- `sent-images.ts` `SentImages`: `put`, `view`, `dropChat`, `wipe`, `size`. One timer for the next expiry. Remembers *why* an ID is gone (ids only, capped at 500) so the chat can say so this session.
- `Controller.showSentImage`: names the AI app (the backend's name, or "{model} on this Mac"); off the record adds the line with `{ gone: off_record }` and keeps nothing.
- Drops: `deleteChat`, deleting an agent (each of its chats), `clearHistory`, proactive "Wipe now", and Screen Recording no longer allowed (checked when the snapshot is built).
- Store v8: `messages.sent_image INTEGER`, a flag. Read back as `{ gone: quit }`.
- `snapshot-builder.ts`: maps each message with `sentImage` to `SentImages.view(id)`, falling back to the stored flag.

### Renderer

- `shared/sent-image.ts` (pure): `sentImageCaption`, `sentImageAlt`.
- `renderer/shared/SentImage.tsx`: kept is a button (160×100, `object-fit: cover`) that expands in place; Esc collapses. Gone is the same box, striped, with the caption. Off the record has no box.
- CSS in `styles/12-polish.css` (the 800-line cap on style files), tokens only.

## Out of scope

- Study frames (`watch`) send several images; they get no copies yet. A follow-up could show the first frame.

## Testing

- Hypothesis (`test_thumbnail.py`): any image comes out a JPEG ≤ 150 KB and ≤ 640 px; non-images give `None`; an image look sends one copy under its request ID, a text-only look sends none.
- fast-check: `action.image` that parses is always a base64 JPEG within the limit; `SentImages` never holds more than 20 or anything past 30 minutes.
- Controller: an allowed image look gets one line with a kept copy (a duplicate image is ignored); a text-only look or an unknown ID gets none; clearing the chat drops the copy.
- `sent-image.test.ts`: every caption.

## Manual check

1. Ask "what's on my screen?" with ⌥Space. Open the chat: the line shows the copy; click it to enlarge, Esc to shrink.
2. Wait 30 minutes (or restart Klip): the box says it was deleted, with the time it was sent.
3. Run a tip off the record: the line says "Not kept: this chat is off the record".
