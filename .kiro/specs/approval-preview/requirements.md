# Requirements Document

## Introduction

Klip is pitched on trust, and approving text you cannot see is the weakest moment in it. Today a `type` approval says "Type 42 characters". The text never leaves ghost-hands: the bridge carries only `textLength` and `hasNewline`, and the audit log keeps the same.

This spec lets the user see the text before approving it, without storing it. It changes a documented property ("text is length-only"), so it needs a numbered decision in `docs/02-high-level-design.md` (D40). It does not weaken a rule in `.kiro/steering/security.md`: rule 8 asks only that typed text be redacted to its length in the audit log, and rule 4 (secure fields) is unchanged.

## Glossary

- **Preview**: the exact text a `type` action will type, shown on an approval card.
- **Approval card**: `ApprovalCard` in `panel/Chat.tsx`, `ApprovalBubble` in `overlay/Overlay.tsx`, `QuickApproval` in `quickbar/QuickBar.tsx`.
- **Secure field**: an element with subrole `AXSecureTextField`.

## Requirements

### Requirement 1: The card shows what will be typed

**User Story:** As a user, I want to read the text before a ghost types it, so that I approve what will actually happen.

#### Acceptance Criteria

1. WHEN a `type` action needs approval, THE approval card SHALL show the exact text to be typed, in a monospace block, with line breaks kept.
2. THE card SHALL show the preview on all three surfaces: `ApprovalCard`, `ApprovalBubble` and `QuickApproval`.
3. WHEN an action is not a `type` action, or has no preview, THE card SHALL look as it does today.
4. THE preview SHALL be rendered as plain text, never as Markdown or HTML (security rule 6).

### Requirement 2: The text is kept only as long as the card

**User Story:** As a user, I want the text to exist only while I am deciding, so that nothing I type is written down.

#### Acceptance Criteria

1. THE text SHALL cross the bridge only in a `preview` field of the `action.request` message, outside the `action` object.
2. THE System SHALL keep the preview only in the pending approval, in memory, and drop it when the approval resolves, expires or is cancelled.
3. THE audit log, the activity list, the database, the ghost state machine and every log line SHALL NOT contain the text. They keep `textLength` and `hasNewline` only (security rule 8).
4. WHEN the verdict is `allow` or `deny`, THE System SHALL discard the preview without showing it.

### Requirement 3: Secure fields never show text

**User Story:** As a user, I want text bound for a password field never sent or shown, so that the preview is not a way around rule 4.

#### Acceptance Criteria

1. WHEN the focused field is secure, THE ghost-hands SHALL refuse the action before any bridge request, as it does today, and SHALL NOT send a preview.
2. WHEN a request arrives whose target is secure, THE System SHALL drop the preview whatever it contains.
3. WHEN the target is a terminal, THE policy SHALL deny as today and the preview SHALL be dropped.

### Requirement 4: Long text is truncated

**User Story:** As a user, I want a long text to stay out of the way, with a way to read all of it, so that a big paste does not bury the Approve button.

#### Acceptance Criteria

1. WHEN the preview is longer than 280 characters or 8 lines, THE card SHALL show the beginning, an ellipsis, and a "Show all" button.
2. WHEN the user presses "Show all", THE card SHALL show the whole text in a scrolling block, and the button SHALL become "Show less".
3. THE card SHALL always say the total length ("42 characters").
4. THE preview SHALL be at most 2000 characters, the same limit as `type_text`.

### Requirement 5: Validation and docs

**User Story:** As a maintainer, I want bad previews rejected and the change documented, so that the trust story stays accurate.

#### Acceptance Criteria

1. THE bridge parser SHALL reject a `preview` that is not a string, is longer than 2000 characters, or is attached to a message other than a `type` request. A rejected message is rejected whole.
2. THE preview length SHALL equal the action's `textLength`. A mismatch SHALL drop the preview.
3. THE HLD SHALL record D40 in the same change, and the README SHALL say that typed text is shown on the card and never stored.
