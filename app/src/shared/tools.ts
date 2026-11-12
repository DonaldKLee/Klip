/**
 * The tools a person can switch on for an agent, in one list. The quick bar (⌥Space) and the
 * chat's + menu both draw from it, so the names, the order and the one-line explanations are
 * the same in both. Pure, so it can be tested.
 *
 * - A setting stays on for the agent until turned off (Remote control, Guide me).
 * - A mode applies to the next message (About my screen, Break this down, Study this), except
 *   Team up, which stays on until turned off.
 */

export type ToolId = 'remote' | 'guide' | 'glance' | 'breakdown' | 'study' | 'crew'
export type ModeId = Exclude<ToolId, 'remote' | 'guide'>

export interface ToolInfo {
  id: ToolId
  name: string
  /** One line, shown on hover in the chat and under the name in the quick bar. */
  help: string
  kind: 'setting' | 'mode'
  /** Only with the Team up lab on. */
  labs?: boolean
}

export const TOOLS: readonly ToolInfo[] = [
  { id: 'remote', name: 'Remote control', kind: 'setting', help: 'Lets this agent click, type and open apps on your Mac while you watch.' },
  { id: 'guide', name: 'Guide me', kind: 'setting', help: 'Points at each control and waits for you to click it. It never clicks or types.' },
  { id: 'glance', name: 'About my screen', kind: 'mode', help: 'Takes one look at your screen and answers. It never clicks or types.' },
  { id: 'breakdown', name: 'Break this down', kind: 'mode', help: 'Looks at what is on your screen and writes a specs doc of how it is built.' },
  { id: 'study', name: 'Study this', kind: 'mode', help: 'Watches your screen for 15 to 60 seconds, then explains what it saw.' },
  { id: 'crew', name: 'Team up', kind: 'mode', labs: true, help: 'This agent leads and can hand parts of the task to your other agents.' },
]

/** The tools to show, in order. Team up only appears with its lab on. */
export function visibleTools(crewLab: boolean): ToolInfo[] {
  return TOOLS.filter((t) => !t.labs || crewLab)
}

export function toolInfo(id: ToolId): ToolInfo {
  return TOOLS.find((t) => t.id === id)!
}

/** The modes that only look at the screen, so they need macOS to allow it and take no attachments. */
export function isLookMode(id: ModeId | null): boolean {
  return id === 'glance' || id === 'study' || id === 'breakdown'
}
