# Product notes: ghost identity, wardrobe and roster

Status: sections 1 to 4 are implemented. Section 5 (paid roster) is a product decision written down for later; nothing of it is built. Last checked against the code on November 9, 2026.

## 1. Each ghost is its own agent

A ghost has a name, a look, an agent CLI, a personality, a costume and a hairstyle. All of it is set from the ghost's profile: click the name strip above the chat.

- **Agent per ghost.** Each ghost can run on Kiro CLI, Claude Code or Codex. "Default" follows the agent chosen in Settings. Switching starts a fresh conversation, and is locked while the ghost has a task running. Every helper is Klip, whatever its agent, so the agent is said in words: "on Claude Code" in the identity strip, and in each helper tab's tooltip. The desktop ghost carries no label. **Runs on** is a top-level profile section; the exact model stays under Advanced.
- **Rename** inline in the profile. Names stay unique across colors (existing `validateName` rules).
- **Color** from the profile: six small Klips, one per look. A color another open helper has is shown but disabled, with who has it. The helper keeps its name and outfit; whatever a closed helper left under the new color moves to the old one (`changeLook`, property-tested), so nothing remembered is lost.

## 2. Personality (`app/src/shared/traits.ts`, property-tested)

Default is **General**: no traits, the CLI's own model and effort, nothing added to the prompt.

**Brain** (one of; `pace` in the code): Fast, Smart, Smartest. Where the CLI allows it, it picks the real model:

| Brain | Claude Code | Codex | Kiro CLI |
|---|---|---|---|
| Fast | `--model haiku` | `model_reasoning_effort="low"` | prompt only |
| Smart | `--model sonnet` | `"medium"` | prompt only |
| Smartest | `--model opus` | `"high"` | prompt only |

**Traits** (up to three; a fourth replaces the oldest). Each is a friendlier take on a deadly sin, shown as a subtitle:

| Trait | Sin | Behavior |
|---|---|---|
| Thrifty | Greed | Fewest steps and words; saves tokens |
| Shortcut | Sloth | Keyboard shortcuts and the laziest working path |
| Thorough | Pride | Checks its work before saying done |
| Blunt | Wrath | No small talk; says when an idea is bad |
| Curious | Gluttony | Gathers context before acting |
| Picky | Envy | Compares options, says why it picked one |
| Creative | Lust | Original ideas; cares how results look |

Thrifty and Curious are opposites: turning one on turns the other off. Traits reach the agent as one line before each prompt. They never change the policy engine: a trait cannot make a ghost allowed to do more.

## 3. Wardrobe (`app/src/shared/achievements.ts`, property-tested)

- **No currency.** Style unlocks by milestones: things you and your agents do together. Nothing is bought, and nothing costs money or tokens. An earlier plan priced items in tokens used; that was removed (backlog section 1: costumes stay free, because selling cosmetics next to a tool that handles your email undercuts trust).
- **Catalogue:** 12 costumes and 6 hairstyles. Examples: bow tie (first task), witch hat (let an agent use your Mac once), shades (ask about your screen), cape (decline an agent once), top hat (approve 10 important steps), crown (have 5 agents). Hairstyles: middle part, quiff, curly bob, space buns, mohawk and long waves. A ghost wears one costume and one hairstyle; hats sit over hair.
- **Counters** only grow and are idempotent: tasks finished, desktop tasks, screen questions, most apps in one task, approvals, declines, and most agents at once. `newlyUnlocked(progress, owned)` returns what is newly earned. Only counts are stored, never task content.
- Everything stays on this Mac and is cosmetic. The Style view shows how far along each locked item is, and a "Next:" hint.

## 4. Desktop visibility

- **Hide all ghosts:** the eye button in the panel header, or `⌃⌥H` from anywhere (`⌃⌥⌘H` if that's taken).
- **Hide one ghost:** "Show {name}" in its profile.
- **Where they rest:** visible ghosts line up side by side along a bottom corner of one display, one slot each (`dockHome`). Dragging one to the other side docks all of them there.
- Either way, a ghost that is using the mouse and keyboard or asking for approval always shows (product principle 1: show the action before it happens).

## 5. Later: paid roster (not built)

- **Free:** up to 5 ghosts, as today (`MAX_GHOSTS` in `app/src/shared/ghosts.ts`).
- **Paid:** create as many ghosts as you like. Each keeps its own name, agent, personality, wardrobe and chat.
- **Still at most 5 on screen.** The user picks which 5 are on the desktop and in the panel's dock; the rest wait in a roster list and can be swapped in. The one-desktop lease and the crew limits are unchanged.
- Open questions: price and billing model; whether crews may draw helpers from off-screen ghosts (proposal: no, a helper must be on screen so its actions are visible); what happens to extra ghosts if a subscription lapses (proposal: they stay saved but can't be put on screen).
