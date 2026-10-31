# Product: KiroGo

KiroGo is a macOS desktop companion. An animated ghost lives in a transparent overlay. Clicking it opens a chat panel. The app drives an existing agent CLI (Kiro CLI first) and gives it desktop-control tools through our Python MCP server, `ghost-hands`.

Source of truth: `docs/01-project-overview.md` (PR/FAQ) and `docs/02-high-level-design.md` (HLD). If a change conflicts with them, update the doc in the same change or don't make it.

## Tenets (in priority order)
1. Visible over magical. The ghost shows every input action before it happens. Ghost animation is driven by real runtime events, never decorative choreography.
2. The user takes control back in under one second (Esc, mouse movement, Stop button, Quit).
3. The model proposes, the policy decides. Enforcement lives in code the model cannot change. Prompts are not enforcement.
4. Fail closed. If the bridge, policy engine or approval UI is unavailable, input actions are denied.
5. Local by default, honest about the cloud.
6. One great flow before many flows.

## Hackathon scope
- Category: Resurrection (the 1990s desktop assistant that finally does the work).
- Hero task: copy totals from a PDF receipt into a web expense form, then file the PDF in a folder.
- Out of scope: Windows/Linux, multiple monitors, multiple ghosts, mobile, costume store or currency, background operation while locked.

## Terminology
Use these terms consistently: agent CLI, backend, ghost-hands, bridge, action, policy engine, possession, AX tree, snapshot, Ghost Gym.
