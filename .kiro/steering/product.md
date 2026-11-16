# Product: Klip

Klip is a macOS desktop companion. Up to five animated ghosts live in a transparent overlay; each is its own agent CLI conversation with a Halloween name and a color. Clicking a ghost opens its chat. Only one ghost at a time holds the desktop (screen, mouse, keyboard). The app drives an existing agent CLI (Kiro CLI first) and gives it desktop-control tools through our Python MCP server, `ghost-hands`.

Source of truth: `docs/01-project-overview.md` (PR/FAQ) and `docs/02-high-level-design.md` (HLD). If a change conflicts with them, update the doc in the same change or don't make it.

## Tenets (in priority order)
1. Visible over magical. The ghost shows every input action before it happens. A working ghost's motion is driven by real runtime events, never decorative choreography. Idle ghosts may play (drift, visit each other), and stop the moment they get work.
2. The user takes control back in under one second (Esc, the Stop button, ⌥⌘., Quit). Moving the mouse does not stop an agent (D49).
3. The model proposes, the policy decides. Enforcement lives in code the model cannot change. Prompts are not enforcement.
4. Fail closed. If the bridge, policy engine or approval UI is unavailable, input actions are denied.
5. Local by default, honest about the cloud.
6. One great flow before many flows.

## Hackathon scope
- Category: Resurrection (the 1990s desktop assistant that finally does the work).
- Hero task: copy totals from a PDF receipt into a web expense form, then file the PDF in a folder.
- Out of scope: Windows/Linux, working across several monitors (the overlay has one window per display and draws a ghost on whichever it is over; ghost-hands' screen reading is one display), more than five ghosts, more than one ghost controlling the desktop at once, mobile, costume store or currency, background operation while locked.

## Terminology
Use these terms consistently: agent CLI, backend, ghost-hands, bridge, action, policy engine, possession, AX tree, snapshot, Ghost Gym.
