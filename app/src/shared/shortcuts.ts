/**
 * Klip's global shortcuts, once. The first key that registers wins, so each has a fallback.
 * The README's list is checked against this table (docs-facts.test.ts). Electron accelerators.
 */
export const DEFAULT_SHORTCUTS = {
  panel: { label: 'Open Klip', keys: ['Alt+CommandOrControl+G'] },
  quickBar: { label: 'Quick bar', keys: ['Alt+Space', 'Control+Alt+Space'] },
  dictate: { label: 'Talk to an agent', keys: ['Alt+Shift+Space', 'Control+Alt+Shift+Space'] },
  hideAll: { label: 'Hide or show agents', keys: ['Control+Alt+H', 'Control+Alt+CommandOrControl+H'] },
  stopAll: { label: 'Stop every agent', keys: ['Alt+CommandOrControl+.', 'Control+Alt+CommandOrControl+.'] },
  pauseAgents: { label: 'Pause or resume every agent', keys: ['Alt+CommandOrControl+P', 'Control+Alt+Shift+P'] },
  pause: { label: 'Pause tips', keys: ['Control+Alt+P', 'Control+Alt+CommandOrControl+P'] },
} as const satisfies Record<string, { label: string; keys: readonly string[] }>

export type ShortcutId = keyof typeof DEFAULT_SHORTCUTS
