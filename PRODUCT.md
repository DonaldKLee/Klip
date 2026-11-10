# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Electron renderers on macOS. Desktop only; no mobile breakpoints. The panel has a fixed minimum window size of 360 x 520 points.

## Stack
Decided in `docs/02-high-level-design.md`: Electron + React + TypeScript (electron-vite) for the UI and main process, Python 3.12 MCP server (`ghost-hands`) for screen observation and input.

## Users
Developers and technical knowledge workers on macOS who already use an agent CLI (Kiro CLI first) and lose time to repetitive work across apps that have no API. Secondary audience: Kiroween 2026 judges evaluating the app in about five minutes from the README.

## Product Purpose
A ghost on the desktop that operates other Mac apps for the user while they watch: it observes the screen, then clicks, types and files things. Success is the hero task (PDF receipt totals into a web expense form, then file the PDF) completing from a clean start in 4 of 5 runs, with zero risky actions executed without approval.

## Positioning
The agent's work is visible on the user's real desktop: a character moves to each target before acting. It reuses the agent CLI and MCP servers the user already has. A local policy engine and an instant kill switch sit outside the model.

## Operating Context
The ghost sits at a screen edge over whatever the user is doing, including full-screen apps. The panel is opened briefly to give a task, answer approval cards, and read the activity log. Approvals interrupt the user mid-task, so they must be readable at a glance.

## Capabilities and Constraints
- Observes via screenshots and the macOS accessibility (AX) tree; acts via synthesized mouse and keyboard input.
- Every action passes the policy engine: allow, ask (60-second approval card), or deny.
- Esc, the Stop button or Quit during possession aborts within one second. Moving the mouse does not (D49).
- Never reads or types into password fields.
- Costumes and hairstyles bought with the tokens ghosts use (cosmetic, local; see docs/05-ghost-identity-and-roster.md).
- Seeing and using the screen requires macOS Accessibility and Screen Recording permissions; chat works without them.

## Brand Commitments
- Name: Klip, a nod to the 1990s Office assistant brought back (formerly KiroGo). Needs a trademark search before use beyond the hackathon. The app id, data folder and `kirogo` code names keep the old name so existing data and macOS permissions carry over.
- Character: Klip, a small blob spirit with a paperclip for a tail, in the same style as the app icon: one flat color per look, a rounded body, tall rounded eyes with a square glint, rounded drips. The same character for every agent CLI; it wears the costumes and hairstyles. Playful and gender-neutral, not horror or gore. Sprites and sprite sheets are drawn by `app/scripts/klip-sprites.py`; the app (`KlipArt.tsx`) and the website draw Klip in layers from the same shapes, so it blinks, its eyes follow the pointer and its tail waves.
- Copy: plain, specific, no marketing filler. Example names use ordinary names (Gregory, Katie, David, Ashley).

## Evidence on Hand
No real testimonials, customers or benchmarks exist. The PR/FAQ's customer quote is labeled illustrative and must not appear in the product UI.

## Product Principles
1. Show the action before it happens.
2. The user can always take control back instantly.
3. Enforcement lives in code, not prompts.
4. One dependable task beats many unreliable ones.

## Accessibility & Inclusion
WCAG AA contrast minimum. Full keyboard navigation in the panel, visible focus rings, semantic controls. Respect `prefers-reduced-motion` in both the overlay and the panel. The ghost's state must also be conveyed in text in the panel, never by animation alone.
