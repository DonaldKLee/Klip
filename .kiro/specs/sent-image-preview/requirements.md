# sent-image-preview: requirements

## Introduction

When an agent looks at the screen with an image, Klip's chat and approval card say "Send an image of the screen to your AI app" (`shared/describe-action.ts`), but the user never sees what was sent. They are asked to trust a picture they can't check.

Requested: "If Klip's going to say sent an image, at least show the image or keep a copy (maybe like a data tag so it doesn't take up storage). For privacy, maybe retain it for the session? And then make it clear the image is deleted or expired."

Today the image never reaches Klip's main process: ghost-hands captures it in `observe()` (`ghost_hands/actions.py`) and returns it straight to the agent CLI over MCP. Only a decision request (`kind: observe, screenshot: true`) and a text `action.result` cross the bridge. Security rule 8 forbids writing screenshots to disk unless the debug setting is on.

## Glossary

- **Sent image**: the exact image ghost-hands attached to an `observe_screen` result that went to the agent CLI.
- **Thumbnail**: a downscaled JPEG of the sent image, at most 640 px on the long side and 150 KB (so its base64 fits the bridge's 256 KB line), held as a `data:` URL in memory only.
- **Session**: the life of the Klip process. A quit, a crash, a wipe or the retention limit ends it for every thumbnail.

## Requirements

### Requirement 1: See what was sent

**User Story:** As a user, I want to see the image an agent sent, so that I know exactly what left my Mac.

#### Acceptance Criteria

1. WHEN ghost-hands sends an image to the agent CLI, THE panel's chat SHALL show a line "Sent an image of the screen to {AI app}." with the thumbnail of that same image. A model on this Mac is named as "{model} on this Mac". The quick bar does not show thumbnails.
2. THE thumbnail SHALL be made from the exact pixels that were sent, not from a second capture.
3. WHEN the user activates the thumbnail, THE panel SHALL show it larger in place (no new window), with Esc to close.
4. THE thumbnail SHALL have alt text "Image of the screen sent to {AI app} at {time}".
5. WHEN a look is text only (`include_screenshot=false`), THE chat SHALL add no image line and show no thumbnail.

### Requirement 2: Kept for the session only, never on disk

**User Story:** As a privacy-minded user, I want the copy to go away on its own, so that Klip does not become a store of my screen.

#### Acceptance Criteria

1. THE system SHALL hold thumbnails in the main process's memory only. It SHALL NOT write them to disk, the SQLite store, logs, crash reports or `localStorage`, unless the existing screenshot debug setting is on.
2. THE system SHALL keep a thumbnail for at most 30 minutes, and at most 20 thumbnails in all, dropping the oldest first.
3. WHEN Klip quits or restarts, THE system SHALL keep no thumbnails.
4. WHEN the user wipes proactive context, deletes the chat, clears its history, or stops sharing the screen with Klip (screen recording revoked), THE system SHALL drop that chat's thumbnails at once.
5. Off-the-record and incognito runs SHALL keep no thumbnail; the line SHALL say "Not kept: this chat is off the record" in place of the image.

### Requirement 3: Say clearly when it's gone

**User Story:** As a user scrolling back, I want to know the image was sent even after Klip let go of it, so that the record stays honest.

#### Acceptance Criteria

1. WHEN a thumbnail has been dropped, THE line SHALL stay, and the thumbnail's place SHALL say "Image deleted after 30 minutes", "Image deleted when Klip quit" or "Image deleted" (the chat was cleared, a wipe, or Screen Recording revoked), with the time it was sent.
2. THE expired state SHALL keep the same height as the thumbnail did, so the chat does not jump.
3. WHILE a thumbnail is shown, THE line SHALL say how long it is kept: "Kept until {time}, then deleted".
4. Saved chat history (after a restart) SHALL show the line with "Image deleted when Klip quit", never a broken image.

### Requirement 4: Safety stays as it is

#### Acceptance Criteria

1. THE bridge SHALL validate the thumbnail message like every other: a known type, no unknown fields, `image/jpeg` only, base64 only, starting with the JPEG marker, at most 200,000 characters. Anything else SHALL be dropped whole. (Dimensions are bounded by ghost-hands; main does not decode the image.)
2. A thumbnail SHALL only be accepted for a request ID of the running task whose decision was `allow` with `screenshot: true`, and only once.
3. THE renderer SHALL render the thumbnail only as an `<img>` with a `data:image/jpeg;base64,` source. The panel's CSP already allows `img-src data:`; it is not widened.
4. Secure fields stay out of images exactly as today; this feature adds no new capture.
